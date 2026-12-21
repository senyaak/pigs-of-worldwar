// PHASE 002 (app) — A DRIVEN VEHICLE IS HEARD: its engine starts with the keys,
// stops once they have been let go long enough, and splashes at the water.
//
// `[exe]` `anim/engine-sound.md` in the disasm repo: the drive wrapper 0x49D4C0
// starts `EN_TANK` looping on the first frame a drive or turn key is held
// (0x49D9B7), stops it 25 frames after the last (0x49D86D), goes on with the
// same loop when a key comes back before that (0x49DA0D), and at the water's
// edge starts it again and plays `I_SPLASH` at 60 (0x49DB50, 0x49DC6D). The
// numbers are pinned headless (unit/hullEngine.spec.ts); this is the whole
// battle's audio layer saying what it played, on the proving ground's AM_TANK,
// which is amphibious and has a pond to drive into
// (docs/facts/proving-ground.md).

import { expect, test } from '../app'
import { debugState, press, release, swapMap, tap, warp } from '../controller'
import { openBattle } from '../load'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'
import { POND } from '../../src/lib/game/provingTerrain'
import type { HeardSound } from '../../src/renderer/src/contracts/sound'

type Page = import('@playwright/test').Page

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface EngineDebug {
  heard(): HeardSound[]
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
}

const shelter = (page: Page): Promise<{ inside: number | null; doorway: number | null }> =>
  page.evaluate(() => (window as unknown as { pow: { debug: EngineDebug } }).pow.debug.shelter())

const heard = (page: Page): Promise<HeardSound[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: EngineDebug } }).pow.debug.heard())

/** The hull's splash: I_SPLASH asked at 60 (0x49DC6D) — a pig's own splash is
 * another call at 100 (audio/battle.ts, `splash`). */
const hullSplashes = async (page: Page): Promise<HeardSound[]> =>
  (await heard(page)).filter((one) => one.sound === 'I_SPLASH' && one.asked === 60)

const engineStarts = async (page: Page): Promise<number> =>
  (await heard(page)).filter((one) => one.sound === 'EN_TANK').length

/** The shortest way round from `from` to `to`, radians. */
const across = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from))

/** Turn the hull until it faces `heading` (forward is `(sin h, cos h)`). */
const face = async (page: Page, heading: number): Promise<void> => {
  // Which key turns which way, measured.
  const start = (await debugState(page)).heading
  await press(page, 'turnLeft')
  await page.waitForTimeout(300)
  await release(page, 'turnLeft')
  const leftward = Math.sign(across(start, (await debugState(page)).heading))
  for (let tries = 0; tries < 400; tries++) {
    const off = across((await debugState(page)).heading, heading)
    if (Math.abs(off) < 0.05) return
    const key = Math.sign(off) === leftward ? 'turnLeft' : 'turnRight'
    await press(page, key)
    await page.waitForTimeout(Math.min(400, Math.abs(off) * 1000))
    await release(page, key)
  }
  throw new Error(`the hull never came round to ${heading}`)
}

test('a driven AM_TANK revs, winds down, starts again, and splashes at the pond', async ({ app }) => {
  test.setTimeout(150_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  // In through its door, the way the barrel spec reaches the pillbox's: up
  // against its side, facing in (objects/door-scan.md, 0x46CB09).
  const record = provingGroundObjects().find((one) => one.name === 'AM_TANK')
  if (record === undefined) throw new Error('the proving ground places no AM_TANK')
  const box = boxOf(record)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(async () => (await shelter(page)).doorway, { timeout: 4000 }).toBe(record.id)
  await tap(page, 'action')
  await expect.poll(async () => (await shelter(page)).inside, { timeout: 6000, message: 'he never got in' }).toBe(record.id)
  expect(await engineStarts(page), 'silent before a key').toBe(0)

  // A turn key: the engine starts, riding the hull (exe: 0x49D9B7, argument 7).
  await press(page, 'turnLeft')
  await expect.poll(() => engineStarts(page), { timeout: 3000, message: 'no engine' }).toBe(1)
  await page.waitForTimeout(1500)
  await release(page, 'turnLeft')
  const first = (await heard(page)).find((one) => one.sound === 'EN_TANK')
  expect(first?.riding, 'it rides the hull').toBe(true)
  // exe: 0x49DC72..0x49DCCF — held past 25 frames, full: volume 100, pitch 150
  // (the entry carries the level last set).
  expect([first?.asked, first?.pitch], 'revved up to full').toEqual([100, 150])

  // Let go a while, then a key again: the loop was stopped (0x49D86D), so a
  // new one starts (0x49D9B7).
  await page.waitForTimeout(2000)
  await press(page, 'turnLeft')
  await expect.poll(() => engineStarts(page), { timeout: 3000, message: 'the loop was never stopped' }).toBe(2)
  await page.waitForTimeout(600)
  // …but let go for a moment only, it is the same loop going on (0x49DA0D).
  await release(page, 'turnLeft')
  await page.waitForTimeout(120)
  await press(page, 'turnLeft')
  await page.waitForTimeout(600)
  await release(page, 'turnLeft')
  expect(await engineStarts(page), 'pressed again during the fade: no new start').toBe(2)

  // Down the side of the strip clear of the dummies, then across into the pond.
  await face(page, Math.PI)
  // …and the turn's loop let die away first (0x49D86D), so the drive starts its own.
  await page.waitForTimeout(1500)
  const before = await engineStarts(page)
  await press(page, 'walkForward')
  await expect.poll(async () => (await debugState(page)).z, { timeout: 30_000, message: 'it never got level with the pond' }).toBeLessThan((POND.z0 + POND.z1) / 2)
  await release(page, 'walkForward')
  expect(await engineStarts(page), 'one hold, one loop').toBe(before + 1)
  await face(page, -Math.PI / 2)
  await page.waitForTimeout(1500)
  const dry = await engineStarts(page)
  expect(await hullSplashes(page), 'no splash on dry ground').toEqual([])
  await press(page, 'walkForward')
  await expect
    .poll(async () => (await hullSplashes(page)).length, { timeout: 20_000, message: 'no splash at the water' })
    .toBe(1)
  await release(page, 'walkForward')
  const splashes = await hullSplashes(page)
  // exe: 0x49DC6D — I_SPLASH at 60/100, once, not riding.
  expect(splashes.map((one) => [one.pitch, one.riding])).toEqual([[100, false]])
  // exe: 0x49DB28..0x49DB50 — the engine's loop started again at the edge: the
  // hold's own start, and the restart.
  expect(await engineStarts(page)).toBe(dry + 2)
  await page.screenshot({ path: 'test-results/hull-engine-splash.png' })

  expect(app.errors()).toEqual([])
})
