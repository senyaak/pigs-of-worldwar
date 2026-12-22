// The line for the e2e lock (`npm run e2e:locked`), driven as the script drives
// it: real processes that wait on a folder of the spec's own, never on the game
// folder, with a stand-in for Playwright that runs until the spec ends it. What
// it holds is senyaak/pigs-of-worldwar#1542 R1 to R4 and its UNCHANGED line; the
// arguments' way to Playwright is unit/playwrightArgs.spec.ts.
//
// The journal has a line for every run that started or ended, written by the
// run itself while it has the lock, so its order is the order of the runs.

import { expect, test as base } from '@playwright/test'
import { type ChildProcess, spawn, spawnSync } from 'node:child_process'
import {
  existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, unlinkSync, utimesSync, writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const script = (name: string): string => pathToFileURL(path.resolve('scripts', name)).href

const STAND_IN = `
import { EventEmitter } from 'node:events'
import { appendFileSync } from 'node:fs'
const { POW_NAME: name, POW_JOURNAL: journal } = process.env
const run = new EventEmitter()
process.on('disconnect', () => process.exit(1))
process.on('message', ({ signal, code }) => {
  // Windows ends a process on a signal from another without telling it, so the
  // signal is raised inside, as Ctrl+C in a console does it.
  if (signal) return process.emit(signal)
  appendFileSync(journal, name + ' ended\\n')
  run.emit('exit', code)
})
export function playwright() {
  appendFileSync(journal, name + ' started\\n')
  return run
}`

const NEW = `
import { playwright } from './playwright.mjs'
import { underLock } from ${JSON.stringify(script('under-lock.mjs'))}
const { POW_NAME, POW_FOLDER, POW_POLL, POW_NOW } = process.env
if (POW_NOW) Date.now = () => Number(POW_NOW)
await underLock({ folder: POW_FOLDER, checkout: POW_NAME, start: playwright, pollMs: Number(POW_POLL) })`

/** The script as it was before #1542, looking more often. The fixture and the
 * tests on it go once no branch has that script any more. */
const OLD = readFileSync('unit/fixtures/e2e-lock-before-1542.mjs.txt', 'utf8')
  .replace('POLL_MS = 5000', 'POLL_MS = 20')

interface Options {
  /** How often it looks. A run that looks more often wins every race the line
   * does not decide. */
  poll?: number
  /** The time its clock stands at. */
  now?: number
  /** Runs the script from before #1542. */
  old?: boolean
}

class Run {
  log = ''
  readonly exit: Promise<number | null>

  constructor(readonly name: string, readonly child: ChildProcess) {
    for (const stream of [child.stdout, child.stderr]) {
      if (stream === null) throw new Error(`${name} was started without its output`)
      stream.on('data', (data) => (this.log += data))
    }
    this.exit = new Promise((resolve) => child.on('exit', resolve))
  }

  /** Throws when the process is over: what is waited for cannot come. */
  lives(): void {
    if (this.child.exitCode !== null) throw new Error(`${this.name} ended with ${this.child.exitCode}:\n${this.log}`)
  }

  /** Waits until it says that it stands at `at` of `of`. */
  async stands(at: number, of: number): Promise<void> {
    await this.says(`place ${at} of ${of} in the line`)
  }

  async says(text: string): Promise<void> {
    await expect.poll(() => {
      if (!this.log.includes(text)) this.lives()
      return this.log
    }, { intervals: [20] }).toContain(text)
  }

  async ends(code = 0): Promise<void> {
    this.child.send({ code })
    expect(await this.exit, this.log).toBe(code)
  }

  async gets(signal: 'SIGINT' | 'SIGTERM'): Promise<void> {
    this.child.send({ signal })
    expect(await this.exit, this.log).toBe(130)
  }
}

class Machine {
  readonly folder = mkdtempSync(path.join(tmpdir(), 'pow-e2e-lock-'))
  readonly lock = path.join(this.folder, '.pow-e2e.lock')
  readonly owner = path.join(this.lock, 'owner.json')
  readonly line = path.join(this.folder, '.pow-e2e.line')
  private readonly scripts = path.join(this.folder, 'slot', 'scripts')
  private readonly journal = path.join(this.folder, 'journal.txt')
  private readonly runs: Run[] = []

  constructor() {
    mkdirSync(this.scripts, { recursive: true })
    writeFileSync(this.journal, '')
    writeFileSync(path.join(this.scripts, 'playwright.mjs'), STAND_IN)
    writeFileSync(path.join(this.scripts, 'new.mjs'), NEW)
    writeFileSync(path.join(this.scripts, 'old.mjs'), OLD)
  }

  begins(name: string, { poll = 20, now, old = false }: Options = {}): Run {
    const child = spawn(process.execPath, [path.join(this.scripts, old ? 'old.mjs' : 'new.mjs')], {
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
      env: {
        ...process.env,
        POW_NAME: name,
        POW_JOURNAL: this.journal,
        POW_FOLDER: this.folder,
        POW_POLL: String(poll),
        POW_NOW: now === undefined ? '' : String(now)
      }
    })
    const run = new Run(name, child)
    this.runs.push(run)
    return run
  }

  /** Every start and end so far, in order. */
  history(): string[] {
    return readFileSync(this.journal, 'utf8').split('\n').filter(Boolean)
  }

  /** Waits for the next run after `before` lines of history, and names it. */
  async next(before: number): Promise<string> {
    await expect.poll(() => this.history().length, { intervals: [20] }).toBeGreaterThan(before)
    return this.history()[before].replace(' started', '')
  }

  async starts(run: Run): Promise<void> {
    await expect.poll(() => {
      run.lives()
      return this.history().at(-1)
    }, { intervals: [20] }).toBe(`${run.name} started`)
  }

  tickets(): string[] {
    return existsSync(this.line) ? readdirSync(this.line) : []
  }

  /** Puts a lock there, held by `pid` since `since`. */
  held(pid: number, since: number): void {
    mkdirSync(this.lock, { recursive: true })
    const signature: Signature = { pid, checkout: 'earlier', since }
    writeFileSync(this.owner, JSON.stringify(signature))
  }

  async close(): Promise<void> {
    for (const run of this.runs) run.child.kill('SIGKILL')
    await Promise.all(this.runs.map((run) => run.exit))
    rmSync(this.folder, { recursive: true, force: true, maxRetries: 3 })
  }
}

const test = base.extend<{ machine: Machine }>({
  machine: async ({}, use) => {
    const machine = new Machine()
    await use(machine)
    await machine.close()
  }
})

const MINUTE = 60_000

interface Signature {
  pid: number
  checkout: string
  since: number
}

/** What the spec uses of scripts/lock.mjs by itself. */
interface LockModule {
  lockIn(folder: string, checkout: string): {
    holder(): Signature | null
    withdraw(held: Signature | null): boolean
  }
}

/** The id of a process that has ended. */
const endedPid = (): number => spawnSync(process.execPath, ['-e', '']).pid

/** One run after another: every start is followed by its own end. */
const oneByOne = (...names: string[]): string[] => names.flatMap((name) => [`${name} started`, `${name} ended`])

test('the one that began to wait first takes the lock', { tag: '@nodata' }, async ({ machine }) => {
  const a = machine.begins('a')
  await machine.starts(a)
  // R1: `b` waits longest and looks ten times less often than the others.
  const b = machine.begins('b', { poll: 200 })
  await b.stands(1, 1)
  const c = machine.begins('c')
  await c.stands(2, 2)
  const d = machine.begins('d')
  // R3: the waiting line names the holder, as before, and the place.
  await d.says('[e2e-lock] waiting: a has held the e2e lock for 0 min; place 3 of 3 in the line')
  await a.ends()
  await machine.starts(b)
  await c.stands(1, 2)
  await d.stands(2, 2)
  // The run's own exit code is the process's.
  await b.ends(3)
  await machine.starts(c)
  await c.ends()
  await machine.starts(d)
  await d.ends()
  expect(machine.history()).toEqual(oneByOne('a', 'b', 'c', 'd'))
  expect(d.log).toContain('[e2e-lock] taken by d')
  expect(machine.tickets()).toEqual([])
  expect(existsSync(machine.lock)).toBe(false)
})

test('two that began in one millisecond stand in one order', { tag: '@nodata' }, async ({ machine }) => {
  const now = Date.now()
  const a = machine.begins('a')
  await machine.starts(a)
  const both = [machine.begins('b', { now }), machine.begins('c', { now })]
  const places = (): string[] => both.map((run) => run.log.match(/place \d of \d/g)?.at(-1) ?? '').sort()
  await expect.poll(places, { intervals: [20] }).toEqual(['place 1 of 2', 'place 2 of 2'])
  const [first, second] = both[0].log.trimEnd().endsWith('place 1 of 2 in the line') ? both : both.reverse()
  await a.ends()
  await machine.starts(first)
  await first.ends()
  await machine.starts(second)
  await second.ends()
  expect(machine.history()).toEqual(oneByOne('a', first.name, second.name))
})

test('a waiter that is gone holds nobody up', { tag: '@nodata' }, async ({ machine }) => {
  const a = machine.begins('a')
  await machine.starts(a)
  const b = machine.begins('b')
  await b.stands(1, 1)
  const c = machine.begins('c')
  await c.stands(2, 2)
  b.child.kill('SIGKILL')
  await b.exit
  await c.stands(1, 1)
  await a.ends()
  await machine.starts(c)
})

test('a gone waiter whose id another process has holds nobody up', { tag: '@nodata' }, async ({ machine }) => {
  // The spec's own process is alive and never waited: it is that other process.
  mkdirSync(machine.line)
  const since = String(Date.now() - 10 * MINUTE).padStart(15, '0')
  const ticket = path.join(machine.line, `${since}-${process.pid}-reused.json`)
  writeFileSync(ticket, '{}')
  // Renewed a minute ago is a slow machine, not a gone waiter.
  const aMinuteAgo = new Date(Date.now() - MINUTE)
  utimesSync(ticket, aMinuteAgo, aMinuteAgo)
  const b = machine.begins('b')
  await b.stands(2, 2)
  const longAgo = new Date(Date.now() - 5 * MINUTE)
  utimesSync(ticket, longAgo, longAgo)
  await machine.starts(b)
  expect(machine.tickets()).toEqual([])
})

test('a live waiter taken for gone has its place back', { tag: '@nodata' }, async ({ machine }) => {
  const a = machine.begins('a')
  await machine.starts(a)
  const b = machine.begins('b', { poll: 100 })
  await b.stands(1, 1)
  const [ticket] = machine.tickets()
  const c = machine.begins('c')
  await c.stands(2, 2)
  unlinkSync(path.join(machine.line, ticket))
  await expect.poll(() => machine.tickets(), { intervals: [20] }).toContain(ticket)
  await a.ends()
  await machine.starts(b)
})

test('a signal takes a waiter out of the line and the lock off its holder', { tag: '@nodata' }, async ({ machine }) => {
  const a = machine.begins('a')
  await machine.starts(a)
  const b = machine.begins('b')
  await b.stands(1, 1)
  await b.gets('SIGINT')
  expect(machine.tickets()).toEqual([])
  expect(existsSync(machine.owner)).toBe(true)
  await a.gets('SIGTERM')
  expect(existsSync(machine.lock)).toBe(false)
})

test('a lock whose holder is gone is cleared, for one of those who wait', { tag: '@nodata' }, async ({ machine }) => {
  const pid = endedPid()
  machine.held(pid, Date.now())
  const b = machine.begins('b')
  const c = machine.begins('c')
  const [winner, other] = (await machine.next(0)) === 'b' ? [b, c] : [c, b]
  await winner.says(`[e2e-lock] clearing a stale lock from earlier (pid ${pid})`)
  await other.says(`waiting: ${winner.name} has held the e2e lock`)
  await winner.ends()
  await machine.starts(other)
  await other.ends()
  expect(machine.history()).toEqual(oneByOne(winner.name, other.name))
})

test('a lock held too long is cleared, and its old holder leaves the new one alone', { tag: '@nodata' }, async ({ machine }) => {
  // STALE_MINUTES is 45, as before #1542.
  const a = machine.begins('a', { now: Date.now() - 46 * MINUTE })
  await machine.starts(a)
  const b = machine.begins('b')
  await machine.starts(b)
  await b.says(`[e2e-lock] clearing a stale lock from a (pid ${a.child.pid})`)
  await a.ends()
  expect(JSON.parse(readFileSync(machine.owner, 'utf8'))).toMatchObject({ checkout: 'b', pid: b.child.pid })
})

test('a lock held for less than that is not cleared', { tag: '@nodata' }, async ({ machine }) => {
  machine.held(process.pid, Date.now() - 44 * MINUTE)
  const b = machine.begins('b')
  await b.says('waiting: earlier has held the e2e lock for 44 min')
  expect(machine.history()).toEqual([])
})

test('a lock whose taker died before it signed is cleared', { tag: '@nodata' }, async ({ machine }) => {
  mkdirSync(machine.lock)
  const b = machine.begins('b')
  await b.stands(1, 1)
  const longAgo = new Date(Date.now() - 2 * MINUTE)
  utimesSync(machine.lock, longAgo, longAgo)
  await machine.starts(b)
})

test('clearing a stale lock leaves one that was taken since the look', { tag: '@nodata' }, async ({ machine }) => {
  const { lockIn }: LockModule = await import(script('lock.mjs'))
  const lock = lockIn(machine.folder, 'slow')
  machine.held(endedPid(), 1)
  const seen = lock.holder()
  rmSync(machine.lock, { recursive: true })
  machine.held(process.pid, 2)
  expect(lock.withdraw(seen)).toBe(false)
  expect(lock.holder()).toEqual({ pid: process.pid, checkout: 'earlier', since: 2 })
})

test('a run of the old script and a new one take turns', { tag: '@nodata' }, async ({ machine }) => {
  // R4. The old one holds, and the new one stands behind it.
  const old = machine.begins('old', { old: true })
  await machine.starts(old)
  const a = machine.begins('a')
  await a.stands(1, 1)
  // Then the new one holds, and the old one waits beside another new one.
  await old.ends()
  await machine.starts(a)
  const again = machine.begins('again', { old: true })
  await again.says('[e2e-lock] waiting: a has held the e2e lock for 0 min')
  const b = machine.begins('b')
  await b.stands(1, 1)
  await a.ends()
  // Either may be next: the old one keeps no order.
  const [first, second] = (await machine.next(4)) === 'b' ? [b, again] : [again, b]
  await first.ends()
  await machine.starts(second)
  await second.ends()
  expect(machine.history()).toEqual(oneByOne('old', 'a', first.name, second.name))
})
