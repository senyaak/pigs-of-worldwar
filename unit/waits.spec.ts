// The guard over the timed waits (`npm run waits`), run as CI runs it, against
// a checkout of fixtures. What it holds is senyaak/pigs-of-worldwar#1483 R1: a
// new timed wait fails, a file on the list may still hold one, and a file on
// the list that holds none any more fails until its line goes.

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

/** The guard over a checkout holding `files`, with `listed` on its list. */
function guard(files: [file: string, source: string][], listed: string[] = []): Run {
  const checkout = mkdtempSync(path.join(tmpdir(), 'pow-waits-'))
  try {
    for (const folder of ['e2e', 'unit', 'scripts']) mkdirSync(path.join(checkout, folder))
    for (const [file, source] of files) writeFileSync(path.join(checkout, file), source)
    writeFileSync(path.join(checkout, 'scripts', 'waits.txt'), listed.map((file) => `${file}\n`).join(''))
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

test('a file on the list may hold one, and only that file', { tag: '@nodata' }, () => {
  const files: [string, string][] = [
    ['e2e/new.spec.ts', SLEEP],
    ['e2e/old.spec.ts', SLEEP]
  ]
  const both = guard(files, ['e2e/new.spec.ts', 'e2e/old.spec.ts'])
  expect(both.err).toBe('')
  expect(both.status).toBe(0)
  expect(both.out).toContain('waits: 2 timed waits in the 2 files')

  const one = guard(files, ['e2e/old.spec.ts'])
  expect(one.status).toBe(1)
  expect(one.err).toContain('e2e/new.spec.ts:1')
  expect(one.err).not.toContain('e2e/old.spec.ts')
})

test('a file on the list that holds none any more has to come off it', { tag: '@nodata' }, () => {
  const run = guard([['e2e/clean.spec.ts', 'await battle.over\n']], ['e2e/clean.spec.ts', 'e2e/gone.spec.ts'])
  expect(run.status).toBe(1)
  expect(run.err).toContain('e2e/clean.spec.ts holds no timed wait any more: take its line off scripts/waits.txt')
  expect(run.err).toContain('e2e/gone.spec.ts holds no timed wait any more')
})

test('the list is sorted, each file once', { tag: '@nodata' }, () => {
  const files: [string, string][] = [
    ['e2e/a.spec.ts', SLEEP],
    ['e2e/b.spec.ts', SLEEP]
  ]
  for (const listed of [
    ['e2e/b.spec.ts', 'e2e/a.spec.ts'],
    ['e2e/a.spec.ts', 'e2e/a.spec.ts', 'e2e/b.spec.ts']
  ]) {
    const run = guard(files, listed)
    expect(run.status).toBe(1)
    expect(run.err).toContain('sorted, each once')
  }
})
