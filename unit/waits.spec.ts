// The guard over the timed waits (`npm run waits`), run as CI runs it, against
// a checkout of fixtures. What it holds is senyaak/pigs-of-worldwar#1483 R1: a
// new timed wait fails, a file on the list may still hold one, and a file on
// the list that holds none any more fails until its line goes. The loops that a
// clock or a count of frames ends are senyaak/pigs-of-worldwar#1595 R1 and R2,
// and which of them only fails the test is #1521 R2.

import { expect, test } from '@playwright/test'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

interface Run {
  status: number | null
  out: string
  err: string
}

/** The guard over a checkout holding `files`, with `listed` as the lines of its
 * list: a file and how many waits it may hold. */
function guard(files: [file: string, source: string][], listed: string[] = []): Run {
  const checkout = mkdtempSync(path.join(tmpdir(), 'pow-waits-'))
  try {
    for (const folder of ['e2e', 'unit', 'scripts']) mkdirSync(path.join(checkout, folder))
    for (const [file, source] of files) writeFileSync(path.join(checkout, file), source)
    writeFileSync(path.join(checkout, 'scripts', 'waits.txt'), listed.map((line) => `${line}\n`).join(''))
    const run = spawnSync(process.execPath, ['scripts/waits.mjs', checkout], { encoding: 'utf8' })
    return { status: run.status, out: run.stdout, err: run.stderr }
  } finally {
    rmSync(checkout, { recursive: true, force: true })
  }
}

const SLEEP = 'await page.waitForTimeout(300)\n'

const passes = (name: string, source: string): void => {
  test(`passes ${name}`, { tag: '@nodata' }, () => {
    const run = guard([['e2e/one.spec.ts', source]])
    expect(run.err).toBe('')
    expect(run.status).toBe(0)
  })
}

const fails = (name: string, source: string, line = 1): void => {
  test(`fails ${name}`, { tag: '@nodata' }, () => {
    const run = guard([['unit/one.spec.ts', source]])
    expect(run.err).toContain(`unit/one.spec.ts:${line}  a timed wait`)
    expect(run.status).toBe(1)
  })
}

fails("Playwright's sleep", `\n\n${SLEEP}`, 3)
fails('a timer that is given the resolver', 'await new Promise((resolve) => setTimeout(resolve, 0))')
fails('a timer that calls the resolver', 'await new Promise((done) => setTimeout(() => done(), 50))')
fails('a timer that reads and then resolves', 'await new Promise((r) => setTimeout(() => { seen = read(); r() }, 50))')
fails('a timer through frames', 'new Promise((done) => setTimeout(() => requestAnimationFrame(() => done()), 120))')
fails('a frame through a timer', 'new Promise((done) => requestAnimationFrame(() => setTimeout(done, 120)))')
fails('a promise with a type', 'await new Promise<() => void>((resolve: Go) => setTimeout(resolve, 0))')
fails('an executor with braces over lines', 'await new Promise(function (resolve) {\n  setTimeout(\n    resolve,\n    5\n  )\n})', 2)
fails('a sleep inside the page', 'await page.evaluate(async () => {\n  await new Promise((r) => setTimeout(r, 9))\n})', 2)
fails('a sleep of its own name', 'const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms))')
fails('setImmediate', 'await new Promise((done) => setImmediate(done))')
fails('a promisified timer', 'const sleep = promisify(setTimeout)')
fails("node's timers as promises", "import { setTimeout as sleep } from 'node:timers/promises'")
fails("node's timers imported on the way", "const { setTimeout: sleep } = await import('timers/promises')")

// The runner's own limit, and a timer that is the thing under test: it throws
// what the harness is to catch (e2e/failures.spec.ts, e2e/planted/planted.ts).
passes("the runner's limit", 'test.setTimeout(90_000)')
passes('a timer that throws', "await page.evaluate(() => {\n  setTimeout(() => {\n    throw new Error('planted')\n  })\n})")
passes('a promise with no timer', 'await new Promise((resolve) => bus.on(resolve))')
passes('a timer that does something else', 'new Promise((resolve) => {\n  bus.on(resolve)\n  setTimeout(() => bus.emit(1))\n})')

// What must not be taken for a wait at all.
passes('the words in a comment', '// page.waitForTimeout(300) is a sleep\n')
passes('the words in a string', 'const s = "await page.waitForTimeout(300)"')
passes("the module's name in a string", "const s = `import { setTimeout } from 'node:timers/promises'`")

// #1595 R1: a loop that a comparison with the clock ends, in each way one is
// written. `frame` is the spec's own helper, as most of them have it.
const FRAME = 'const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()))\n'
const END = 'const end = performance.now() + 900\n'
const SAMPLER = 'new Promise<number>((done, fail) => {\n  const tick = (): void => {\n    look()\n'

fails('a while up to a deadline', `${FRAME}${END}while (performance.now() < end) await frame()`, 3)
fails('a while on what has gone by', 'const start = Date.now()\nwhile (Date.now() - start < 500) await look()', 2)
fails('a while that only burns the time', `${END}while (performance.now() < end);`, 2)
fails('a do over the clock', `${FRAME}${END}do {\n  await frame()\n} while (performance.now() < end)`, 5)
fails('a for over the clock', 'for (const from = Date.now(); Date.now() - from < 500; ) await look()')
fails('an endless for that breaks at a time', `${END}for (;;) {\n  if (performance.now() > end) break\n  await look()\n}`, 3)
fails('an endless while that goes on until a time', `${END}while (true) {\n  if (performance.now() < end) {\n    await look()\n    continue\n  }\n  break\n}`, 3)
fails('the clock read into a variable first', `${END}for (;;) {\n  await look()\n  const now = performance.now()\n  if (now >= end) return\n}`, 5)
fails('the clock read into a variable of the loop above', `${END}let now = 0\ndo {\n  await look()\n  now = performance.now()\n} while (now < end)`, 6)
fails('the comparison held in a variable', `${END}let late = false\nwhile (!late) {\n  await look()\n  late = performance.now() > end\n}`, 3)
fails('the comparison in a function', `${END}const late = (): boolean => performance.now() > end\nwhile (!late()) await look()`, 3)
fails('the clock in a function', 'const ran = (): number => performance.now() - start\nwhile (ran() < 500) await look()', 2)
fails('a frame that asks for the next until a time', `${END}${SAMPLER}    if (performance.now() >= end) done(low)\n    else requestAnimationFrame(tick)\n  }\n  tick()\n})`, 5)
fails('a frame that asks for the next while there is time', `${END}${SAMPLER}    if (performance.now() < end) requestAnimationFrame(tick)\n    else done(low)\n  }\n  tick()\n})`, 5)
fails('a frame that ends on its own time', 'let start = 0\nconst tick = (time: number): void => {\n  if (start === 0) start = time\n  if (time - start < 500) requestAnimationFrame(tick)\n}\nrequestAnimationFrame(tick)', 4)
fails('a timer that is set again until a time', `${END}const poll = (): void => {\n  if (performance.now() > end) return\n  setTimeout(poll, 50)\n}`, 3)
fails('a function that awaits itself until a time', `${END}async function watch(): Promise<void> {\n  await look()\n  if (performance.now() < end) return watch()\n}`, 4)

// #1521 R2: a limit that lets the test go on is a wait, though the loop also
// ends on the thing it waits for.
fails('a thing or a time, whichever is first', `${FRAME}${END}while (!ready() && performance.now() < end) await frame()`, 3)
fails('a deadline that gives back what was seen', `${END}${SAMPLER}    if (ready()) done(1)\n    else if (performance.now() >= end) done(0)\n    else requestAnimationFrame(tick)\n  }\n  tick()\n})`, 6)
fails('a deadline that falls out with nothing', `${FRAME}${END}while (performance.now() < end) {\n  await frame()\n  if (ready()) return one\n}\nreturn null`, 3)
fails('a deadline that throws only sometimes', `${END}for (;;) {\n  if (performance.now() > end) {\n    if (!seen) throw new Error('never')\n    return low\n  }\n  await look()\n}`, 3)
fails('a throw for what was seen, after the time was sat out', `${END}while (performance.now() < end) await look()\nif (low > 5) throw new Error('too high')`, 2)

passes('a deadline that throws', `${FRAME}${END}while (!ready()) {\n  if (performance.now() >= end) throw new Error('it never came')\n  await frame()\n}`)
passes('a deadline that rejects', `${END}${SAMPLER}    if (ready()) done(1)\n    else if (performance.now() >= end) {\n      put()\n      fail(new Error(seen ? 'it never went' : 'it never came'))\n    } else requestAnimationFrame(tick)\n  }\n  tick()\n})`)
passes('a deadline that returns its reject', `${END}${SAMPLER}    if (performance.now() > end) return fail(new Error('it never came'))\n    if (ready()) return done(1)\n    requestAnimationFrame(tick)\n  }\n  tick()\n})`)
passes('a deadline whose reject stands after a type of its own', `${END}new Promise((done: (low: number) => void, no) => {\n  const tick = (): void => {\n    if (performance.now() > end) no(new Error('it never came'))\n    else requestAnimationFrame(tick)\n  }\n  tick()\n})`)
passes('a throw below a line that ends in a string', `${END}for (;;) {\n  if (ready()) return\n  if (performance.now() > end) {\n    why = 'it never came'\n    throw new Error(why)\n  }\n  await look()\n}`)
passes('a throw right after the loop', `${FRAME}${END}do {\n  await frame()\n  if (ready()) return\n} while (performance.now() < end)\nthrow new Error('it never came')`)
passes('a break to a throw right after the loop', `${END}for (;;) {\n  if (ready()) return\n  if (performance.now() > end) break\n  await look()\n}\nthrow new Error('it never came')`)
passes('a throw for the thing still missing after the loop', `${FRAME}${END}while (!ready() && performance.now() < end) await frame()\nif (!ready()) throw new Error('it never came')`)

// #1595 R2: so many frames of the page.
fails('a count of frames', `${FRAME}for (let i = 0; i < 10; i++) await frame()`, 2)
fails('a count of frames by a helper with a body', 'async function frame(): Promise<void> {\n  await new Promise((done) => requestAnimationFrame(done))\n}\nfor (let i = 0; i < 10; i++) await frame()', 4)
fails('a count of frames written out', 'for (let n = 0; n < count; n++) await new Promise((done) => requestAnimationFrame(done))')
fails('a count of frames asked of the page', 'for (let n = 0; n < 5; n += 1) {\n  await page.evaluate(() => new Promise((done) => requestAnimationFrame(done)))\n}')
fails('a count of frames down to nought', `${FRAME}let left = 30\nwhile (left > 0) {\n  await frame()\n  left--\n}`, 3)
fails('a count of samples, one a frame', `${FRAME}while (seen.length < 60) {\n  await frame()\n  seen.push(look())\n}`, 2)
fails('a frame that asks for the next so many times', 'const tick = (): void => {\n  if (++drawn === 60) resolve()\n  else requestAnimationFrame(tick)\n}', 2)
fails('a thing or so many frames, whichever is first', `${FRAME}for (let i = 0; i < 300; i++) {\n  if (ready()) return true\n  await frame()\n}\nreturn false`, 2)

passes('so many frames for the thing, and a throw after them', `${FRAME}for (let i = 0; i < 300; i++) {\n  if (ready()) return\n  await frame()\n}\nthrow new Error('it never came')`)
passes('one frame and two, for a paint', `${FRAME}await frame()\nawait new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))`)
passes('frames of the held clock', 'for (let i = 0; i < 10; i++) await heldClock.frame()')
passes('a frame a turn until the thing is there', `${FRAME}while (lobs().length === 0) await frame()`)
passes('a count of what was found, frame by frame', `${FRAME}while (seen.length < 3) {\n  await frame()\n  if (!up()) continue\n  seen.push(look())\n}`)
passes('a count that waits for no frame', 'for (let step = 0; step < 12; step++) await tap(page, turn)')

// A loop that measures, and one that only reads the clock on its way.
passes('a loop that measures', "const from = performance.now()\nwhile (left() > 2) {\n  seen.push(performance.now() - from)\n  await look()\n}\nexpect(performance.now() - from).toBeLessThan(100)")
passes('a loop over samples of a time', 'const from = performance.now()\nfor (const one of samples) {\n  if (one.at < from) continue\n  return one\n}')
passes('a loop that says how long it has taken', "for (;;) {\n  if (performance.now() - said > 1000) {\n    console.log('still there')\n    said = performance.now()\n  }\n  if (await look()) break\n}")
passes('a loop that keeps its slowest turn', `while (more()) {\n  const from = performance.now()\n  await turn()\n  const took = performance.now() - from\n  if (took > worst) worst = took\n}`)
passes('a loop that asks whether this is its first turn', `${FRAME}for (let i = 0; i < 300; i++) {\n  if (i > 0 && ready()) return\n  await frame()\n}\nthrow new Error('it never came')`)
passes('a frame that looks at most so often', 'const tick = (): void => {\n  if (ready()) return\n  if (performance.now() - last < 16) {\n    requestAnimationFrame(tick)\n    return\n  }\n  look()\n  requestAnimationFrame(tick)\n}')
passes('a comparison of times with no loop', 'const late = performance.now() > end\nif (late) return')
passes('such a loop in a comment', '// while (performance.now() < end) await frame()\n/* for (let i = 0; i < 9; i++) await new Promise((r) => requestAnimationFrame(r)) */')
passes('such a loop in a string', "const a = 'while (performance.now() < end) await frame()'\nconst b = `for (;;) { if (Date.now() > end) break }`")
passes('such a loop in a regular expression', 'const a = /while (performance.now() < end) x/\nwhile (/Date.now() < 5/.test(next())) await look()')

test('every wait is named, in both folders', { tag: '@nodata' }, () => {
  const run = guard([
    ['e2e/one.spec.ts', SLEEP + SLEEP],
    ['unit/two.spec.ts', SLEEP]
  ])
  expect(run.status).toBe(1)
  expect(run.err).toContain('e2e/one.spec.ts:1')
  expect(run.err).toContain('e2e/one.spec.ts:2')
  expect(run.err).toContain('unit/two.spec.ts:1')
})

test('a sleep and a loop of one file are both named', { tag: '@nodata' }, () => {
  const run = guard([['e2e/one.spec.ts', `${END}while (performance.now() < end) await look()\n${SLEEP}`]])
  expect(run.status).toBe(1)
  expect(run.err).toContain('e2e/one.spec.ts:2')
  expect(run.err).toContain('e2e/one.spec.ts:3')
})

test('a file on the list may hold one, and only that file', { tag: '@nodata' }, () => {
  const files: [string, string][] = [
    ['e2e/new.spec.ts', SLEEP],
    ['e2e/old.spec.ts', SLEEP]
  ]
  const both = guard(files, ['e2e/new.spec.ts 1', 'e2e/old.spec.ts 1'])
  expect(both.err).toBe('')
  expect(both.status).toBe(0)
  expect(both.out).toContain('waits: 2 timed waits in the 2 files')

  const one = guard(files, ['e2e/old.spec.ts 1'])
  expect(one.status).toBe(1)
  expect(one.err).toContain('e2e/new.spec.ts:1')
  expect(one.err).not.toContain('e2e/old.spec.ts')
})

test('a file on the list that holds none any more has to come off it', { tag: '@nodata' }, () => {
  const run = guard([['e2e/clean.spec.ts', 'await battle.over\n']], ['e2e/clean.spec.ts 1', 'e2e/gone.spec.ts 2'])
  expect(run.status).toBe(1)
  expect(run.err).toContain('e2e/clean.spec.ts holds no timed wait any more: take its line off scripts/waits.txt')
  expect(run.err).toContain('e2e/gone.spec.ts holds no timed wait any more')
})

test('a file on the list holds as many as its line says, no more and no fewer', { tag: '@nodata' }, () => {
  const more = guard([['e2e/old.spec.ts', SLEEP + SLEEP]], ['e2e/old.spec.ts 1'])
  expect(more.status).toBe(1)
  expect(more.err).toContain('e2e/old.spec.ts holds 2 timed waits, more than the 1 of its line in scripts/waits.txt')
  expect(more.err).toContain('e2e/old.spec.ts:1')
  expect(more.err).toContain('e2e/old.spec.ts:2')

  const fewer = guard([['e2e/old.spec.ts', SLEEP]], ['e2e/old.spec.ts 2'])
  expect(fewer.status).toBe(1)
  expect(fewer.err).toContain('e2e/old.spec.ts holds 1 of the 2 timed waits on its line: lower the count in scripts/waits.txt')
})

test('the list is sorted, each file once and with its count', { tag: '@nodata' }, () => {
  const files: [string, string][] = [
    ['e2e/a.spec.ts', SLEEP],
    ['e2e/b.spec.ts', SLEEP]
  ]
  for (const listed of [
    ['e2e/b.spec.ts 1', 'e2e/a.spec.ts 1'],
    ['e2e/a.spec.ts 1', 'e2e/a.spec.ts 1', 'e2e/b.spec.ts 1'],
    ['e2e/a.spec.ts', 'e2e/b.spec.ts 1'],
    ['e2e/a.spec.ts 0', 'e2e/b.spec.ts 1']
  ]) {
    const run = guard(files, listed)
    expect(run.status).toBe(1)
    expect(run.err).toContain('one file and its count a line, sorted, each once')
  }
})
