// Standalone spec (no phase): the first unexpected report ends the test at once,
// with that report as the reason (.claude/rules/testing.md, "A failure fails the
// test at once"; the watch is e2e/reports.ts) — and a wait that never ends
// fails at its own bound, naming what it waited for (`nudge`, e2e/menu.ts).
//
// A test that is supposed to FAIL cannot prove it from inside itself, so the
// tests in ./planted/planted.ts run in a Playwright run of their own, and this
// spec reads how each one ended: failed, not timed out, and with which reason.

import { expect, test } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createWriteStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR, REPO_ROOT } from './launch'
import { ENV_FILE, OUTPUT, PLANTED_TIMEOUT, REPORT, ROOT } from './planted/paths'

/** The parts of Playwright's JSON report read here. */
interface Result {
  status: 'passed' | 'failed' | 'timedOut' | 'skipped' | 'interrupted'
  duration: number
  errors: { message?: string }[]
}
interface Suite {
  specs?: { title: string; tests: { results: Result[] }[] }[]
  suites?: Suite[]
}

const CLI = path.join(REPO_ROOT, 'node_modules', 'playwright', 'cli.js')
const CONFIG = path.join(REPO_ROOT, 'e2e', 'planted', 'playwright.config.ts')

/** Each planted test by title, with how it ended. */
const ended = new Map<string, Result[]>()

function collect(suite: Suite): void {
  for (const spec of suite.specs ?? []) ended.set(spec.title, spec.tests.flatMap((t) => t.results))
  for (const inner of suite.suites ?? []) collect(inner)
}

/** The run is one Playwright run inside another: this worker's own variables
 * would make the inner one think it is a worker too. */
const innerEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('TEST_')))

/** Run the planted tests and read how each ended. */
async function plant(): Promise<void> {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(ROOT, { recursive: true })
  writeFileSync(ENV_FILE, `GAME_DIR=${GAME_DIR}
`)

  const output = createWriteStream(OUTPUT)
  const run = spawn(process.execPath, [CLI, 'test', '--config', CONFIG], { cwd: REPO_ROOT, env: innerEnv() })
  run.stdout.pipe(output)
  run.stderr.pipe(output)
  await new Promise<void>((done, failed) => {
    run.on('error', failed)
    run.on('exit', () => done())
  })
  output.end()
  collect(JSON.parse(readFileSync(REPORT, 'utf8')) as Suite)
}

test.afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
})

/** The one way the planted test ended. */
function result(title: string): Result {
  const results = ended.get(title)
  expect(results, `the planted run has no "${title}" — see ${OUTPUT}`).toBeDefined()
  expect(results).toHaveLength(1)
  return (results as Result[])[0]
}

/** It ended as failed, before its timeout, with `reason` first. */
function endedBy(title: string, reason: string): void {
  const { status, duration, errors } = result(title)
  expect.soft(status, 'failed, not timed out: the harness ended it').toBe('failed')
  expect.soft(duration).toBeLessThan(PLANTED_TIMEOUT)
  expect.soft(errors[0].message).toContain(reason)
}

// ONE test, its cases as steps with soft checks: a failed test replaces the
// worker, and every test after it would plant the whole run again.
test('a planted failure ends its test at once, with its own reason', async () => {
  // Six launches of the app; when the harness is broken, five of them wait out
  // PLANTED_TIMEOUT.
  test.setTimeout(210_000)
  await test.step('plant', plant)

  await test.step('a renderer console.error nobody named', () =>
    endedBy('a console.error nobody named', 'the renderer reported what no spec expects: planted: said in the console')
  )
  await test.step('a renderer throw nobody caught or named', () =>
    endedBy('an uncaught throw nobody named', 'the renderer reported what no spec expects: planted: thrown, uncaught')
  )
  await test.step('a main-process failure nobody named', () =>
    endedBy(
      'a main-process failure nobody named',
      'the main process reported what no spec expects: [failure] planted: said by the main process'
    )
  )
  await test.step('a report the spec named at launch does not end it', () => {
    const { status, errors } = result('a report the spec named')
    expect.soft(errors.map((error) => error.message)).toEqual([])
    expect.soft(status).toBe('passed')
  })
  await test.step('naming one report lets no other through', () =>
    endedBy('a report beside the one named', 'the renderer reported what no spec expects: planted: not the one named')
  )
  // Not a report but a wait (issue #146): a nudge on a bar that never moves
  // fails at its own bound, the assertion timeout, and names the bar it
  // expected — up from the top of three is the third.
  await test.step('a nudge on a bar that never moves fails at its own bound', () =>
    endedBy('a nudge on a bar that never moves', 'menuUp on menu never moved the lit bar off 0 (ONE): it expected 2 (THREE)')
  )
})
