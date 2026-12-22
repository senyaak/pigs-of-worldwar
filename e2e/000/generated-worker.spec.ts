// Standalone spec (no phase): THE LEVEL GENERATE OPENS IS MADE ON THE WORKER'S
// THREAD (src/main/worker/, #1523), in the built app and on the installed game's
// own six sets. The level is the exe's and is pinned to it in
// unit/generatedGround.spec.ts and unit/generatedObjects.spec.ts; the thread is
// the remake's own, and these are what it may not change: the level's bytes, a
// failure that is said and leaves the player at the menu, and an app that quits.

import type { ElectronApplication, Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { GROUND_SET_MAPS, GroundSet, levelFromCode } from '../../src/lib/game/generated/levelCode'
import { loadGeneratedLevel } from '../../src/main/generatedLevel'
import type { GeneratedLevelRequest, LoadedGeneratedLevel } from '../../src/main/generatedLevel'
import { ActionOutcome } from '../../src/renderer/src/actions/actions'
import type { ActionEnd } from '../../src/renderer/src/actions/actions'
import { GAME_DIR, TMP, launchApp } from '../launch'
import { openGenerated } from '../load'
import { lightBar } from '../menu'

const ROOT = path.join(TMP, 'e2e-generated-worker')
const ENV_FILE = path.join(ROOT, '.env')

test.beforeAll(() => {
  rmSync(ROOT, { recursive: true, force: true })
  mkdirSync(ROOT, { recursive: true })
  writeFileSync(ENV_FILE, `GAME_DIR=${GAME_DIR}\n`)
})
test.afterAll(() => rmSync(ROOT, { recursive: true, force: true }))

/** The menu with its words up: its art is in, and none of the start-up's
 * loading is left. Playwright's `app.evaluate` is not kept through a garbage
 * collection of the main process, and the start-up has them. */
const atTheMenu = (page: Page): Promise<void> => lightBar(page, 'ONE PLAYER')

/** One code a set (the ones unit/generatedGround.spec.ts holds to the exe), two
 * players of four pigs as `terrain/gen-level.py` runs every level. */
const requestOf = (code: string): GeneratedLevelRequest => ({ ...levelFromCode(code), pigsOnField: 8 })

/** A level written out, every array as its kind and its bytes, and what stands
 * in it twice (the props' one list of pictures) as the place it first stood. It
 * runs in the page and here alike, so it names nothing from outside itself. */
const spell = (level: LoadedGeneratedLevel): string => {
  const seen = new Map<unknown, number>()
  return JSON.stringify([level.terrain, level.objects, level.generator], (_key, value: unknown) => {
    if (typeof value !== 'object' || value === null) return value
    const first = seen.get(value)
    if (first !== undefined) return `again ${first}`
    seen.set(value, seen.size)
    if (!ArrayBuffer.isView(value)) return value
    return `${value.constructor.name} ${Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength)).join()}`
  })
}

test('each ground set\'s level reaches the page byte for byte as the generator makes it', async () => {
  const { app, page } = await launchApp({ envFile: ENV_FILE })
  try {
    // The first code again at the end: the thread is kept, and the level is not
    // changed by the ones made before it.
    for (const [code, set] of [
      ['ABCDEFGHIJK', GroundSet.Snow],
      ['ZZZZZZZZZZZ', GroundSet.Desert],
      ['GGGGGGGGGGG', GroundSet.Brack],
      ['CCCCCCCCCCC', GroundSet.Mud],
      ['PIGSOFWARXX', GroundSet.Chalk],
      ['TTTTTTTTTTT', GroundSet.Lava],
      ['ABCDEFGHIJK', GroundSet.Snow]
    ] as const) {
      const request = requestOf(code)
      expect(request.parameters.groundSet).toBe(set)
      // An expression, not a function: `spell` goes into it as it is written.
      const crossed = await page.evaluate<string>(
        `window.api.loadGeneratedLevel(${JSON.stringify(request)}).then((level) => level.ok ? (${spell.toString()})(level) : level.error)`
      )
      const direct = spell(await loadGeneratedLevel(path.join(GAME_DIR, 'Maps'), request))
      expect(direct.length).toBeGreaterThan(1_000_000)
      expect(crossed === direct, `${code}, ${GROUND_SET_MAPS[set]}: ${crossed.slice(0, 200)}`).toBe(true)
    }
  } finally {
    await app.close()
  }
})

/** `pow.openGenerated`, and how it ended. */
const openAction = (page: Page, code: string): Promise<ActionEnd> =>
  page.evaluate((wanted) => {
    const pow = (window as unknown as { pow?: { openGenerated?(code: string): Promise<ActionEnd> } }).pow
    if (!pow?.openGenerated) throw new Error('pow.openGenerated is missing — is the app up?')
    return pow.openGenerated(wanted)
  }, code)

/** The next worker the main process starts runs `code` instead of its own. */
const spoilNextWorker = (app: ElectronApplication, code: string): Promise<void> =>
  app.evaluate((_electron, wanted) => {
    const threads = process.getBuiltinModule('node:worker_threads')
    const { Worker } = threads
    threads.Worker = class extends Worker {
      constructor() {
        super(wanted, { eval: true })
        threads.Worker = Worker
      }
    }
  }, code)

test('a worker that dies fails the load, which is said and leaves the menu up; the next load is made', async () => {
  test.setTimeout(60_000)
  const died = /^\[failure\] opening GENSNOW: generated level: the worker stopped \(3\) before it answered$/
  const never = /^\[failure\] opening GENSNOW: generated level: no thread today$/
  const launched = await launchApp({ envFile: ENV_FILE, expected: [died, never] })
  try {
    const { app, page } = launched
    await atTheMenu(page)
    for (const [code, expected, reason] of [
      [`require('node:worker_threads').parentPort.on('message', () => process.exit(3))`, died, 'the worker stopped (3) before it answered'],
      [`throw new Error('no thread today')`, never, 'no thread today']
    ] as const) {
      await spoilNextWorker(app, code)
      const end = await openAction(page, 'ABCDEFGHIJK')
      expect(end).toMatchObject({ outcome: ActionOutcome.Failed, reason: `generated level: ${reason}` })
      await expect(page.locator('#failures .failure-line').filter({ hasText: reason })).toBeVisible()
      await expect.poll(() => launched.errors.filter((one) => expected.test(one)).length).toBe(1)
      await expect(page.locator('#menu')).toBeVisible()
      await expect(page.locator('#battle')).toBeHidden()
    }
    await page.screenshot({ path: 'test-results/generated-worker-failed.png' })
    await openGenerated(page, 'ABCDEFGHIJK')
    await page.screenshot({ path: 'test-results/generated-worker-next.png' })
    expect(launched.errors).toHaveLength(2)
  } finally {
    await launched.app.close()
  }
})

/** The app's window closed the way the person does, and the process gone by
 * itself: its exit code. */
async function quit(app: ElectronApplication, closing: Promise<unknown>): Promise<number | null> {
  const child = app.process()
  const gone = new Promise<number | null>((resolve) => child.once('exit', resolve))
  await closing
  return gone
}

test('the app quits with the worker idle, and in the middle of a job, and says nothing failed', async () => {
  test.setTimeout(60_000)
  const idle = await launchApp({ envFile: ENV_FILE })
  await atTheMenu(idle.page)
  await openGenerated(idle.page, 'ABCDEFGHIJK')
  const closeWindow = idle.app.evaluate(({ BrowserWindow }) => {
    setImmediate(() => BrowserWindow.getAllWindows()[0].close())
  })
  expect(await quit(idle.app, closeWindow)).toBe(0)
  expect(idle.log.filter((one) => one.startsWith('[failure]'))).toEqual([])

  // The window closes as the job is handed to the thread. A level that comes
  // with no job asked closes it too, so that the quit is not waited for in vain.
  const busy = await launchApp({ envFile: ENV_FILE })
  await atTheMenu(busy.page)
  const asked = busy.app.evaluate(({ BrowserWindow }, request) => {
    const { Worker } = process.getBuiltinModule('node:worker_threads')
    const { postMessage } = Worker.prototype
    Worker.prototype.postMessage = function (...message) {
      postMessage.apply(this, message)
      console.log('the job is asked')
      setImmediate(() => BrowserWindow.getAllWindows()[0].close())
    }
    void BrowserWindow.getAllWindows()[0].webContents.executeJavaScript(`void window.api.loadGeneratedLevel(${JSON.stringify(request)}).then(() => window.close())`)
  }, requestOf('ABCDEFGHIJK'))
  expect(await quit(busy.app, asked)).toBe(0)
  expect(busy.log).toContain('the job is asked')
  expect(busy.log.filter((one) => one.startsWith('[failure]'))).toEqual([])
})
