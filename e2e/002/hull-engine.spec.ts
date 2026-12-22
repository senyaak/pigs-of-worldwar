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
import type { Action } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { bankArrived } from '../sound'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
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

/** One frame of the exe's, 40 ms: what every count below is of
 * (scale/frame-rate.md, 0x48F02B). */
const EXE_FRAME = FRAME_SECONDS * 1000

/** Run this many frames of the exe's on the held clock. */
const frames = (page: Page, count: number): Promise<void> => advance(page, count * EXE_FRAME)

/** exe: anim/engine-sound.md § The ramp, 0x49DC72..0x49DCCF — the count is 0 on
 * a hold's first frame and the pitch the last to be full, at 25: the 26th. */
const REVVED = 26
/** exe: anim/engine-sound.md § The ramp, 0x49D80F..0x49D86D — after a long hold
 * the loop is stopped on the 26th frame from the release. */
const WOUND_DOWN = 26

/** Start the engine with this key, which it does on the hold's first frame
 * (0x49D9B7): as the `count`th loop of the battle. */
const starts = async (page: Page, key: Action, count: number, what: string): Promise<void> => {
  await press(page, key)
  await advanceUntil(page, what, async () => (await engineStarts(page)) === count, 2 * EXE_FRAME)
}

/** How near a heading counts as facing it, radians: about two frames' turn. */
const FACING = 0.05

/** Turn the hull until it faces `heading` (forward is `(sin h, cos h)`), the
 * key let go on the step it does. The left key lowers the heading
 * (exe: 0x492C46, lib/game/locomotion.ts). */
const face = async (page: Page, heading: number): Promise<void> => {
  const off = async (): Promise<number> => across((await debugState(page)).heading, heading)
  const key = (await off()) < 0 ? 'turnLeft' : 'turnRight'
  await press(page, key)
  await advanceUntil(page, `the hull facing ${heading}`, async () => Math.abs(await off()) < FACING, 10_000)
  const reached = await off()
  await release(page, key)
  expect(await off(), 'it turned no further than the step it came round on').toBeCloseTo(reached, 6)
}

test('a driven AM_TANK revs, winds down, starts again, and splashes at the pond', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  // An engine started on a silent bank is not heard: the bank first, and from
  // there on every length is the battle's own.
  await expect.poll(() => bankArrived(page)).toBe(true)
  await holdClock(page)

  // In through its door, the way the barrel spec reaches the pillbox's: up
  // against its side, facing in (objects/door-scan.md, 0x46CB09).
  const record = provingGroundObjects().find((one) => one.name === 'AM_TANK')
  if (record === undefined) throw new Error('the proving ground places no AM_TANK')
  const box = boxOf(record)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await advanceUntil(page, 'he stands at its door', async () => (await shelter(page)).doorway === record.id)
  await tap(page, 'action')
  await advanceUntil(page, 'he is in', async () => (await shelter(page)).inside === record.id)
  // The keys down as the climb ends go up with it, on the frame after
  // (input/battleInput.ts, `liveMode`): the first of the drive comes behind that.
  await frames(page, 1)
  expect(await engineStarts(page), 'silent before a key').toBe(0)

  // A turn key: the engine starts, riding the hull (exe: 0x49D9B7, argument 7).
  await starts(page, 'turnLeft', 1, 'the engine starts')
  await frames(page, REVVED)
  const first = (await heard(page)).find((one) => one.sound === 'EN_TANK')
  await release(page, 'turnLeft')
  expect(first?.riding, 'it rides the hull').toBe(true)
  // exe: anim/engine-sound.md § The ramp, 0x49DC72..0x49DCCF — held past 25
  // frames, full: volume 100, pitch 150 (the entry carries the level last set).
  expect([first?.asked, first?.pitch], 'revved up to full').toEqual([100, 150])

  // Let go a while, then a key again: the loop was stopped (0x49D86D), so a
  // new one starts (0x49D9B7).
  await frames(page, WOUND_DOWN)
  await starts(page, 'turnLeft', 2, 'the loop was stopped, and a new one starts')
  await frames(page, 15)
  // …but let go for a moment only, it is the same loop going on (0x49DA0D):
  // ten frames or more are left of the fade (0x49D80F..0x49D841).
  await release(page, 'turnLeft')
  await frames(page, 3)
  await press(page, 'turnLeft')
  await frames(page, 15)
  await release(page, 'turnLeft')
  expect(await engineStarts(page), 'pressed again during the fade: no new start').toBe(2)

  // Down the side of the strip clear of the dummies, then across into the pond.
  await face(page, Math.PI)
  // …and the turn's loop let die away first (0x49D86D), so the drive starts its own.
  await frames(page, WOUND_DOWN)
  const before = await engineStarts(page)
  await press(page, 'walkForward')
  const level = (POND.z0 + POND.z1) / 2
  await advanceUntil(page, 'level with the pond', async () => (await debugState(page)).z < level, 30_000)
  await release(page, 'walkForward')
  expect(await engineStarts(page), 'one hold, one loop').toBe(before + 1)
  await face(page, -Math.PI / 2)
  await frames(page, WOUND_DOWN)
  const dry = await engineStarts(page)
  expect(await hullSplashes(page), 'no splash on dry ground').toEqual([])
  await press(page, 'walkForward')
  await advanceUntil(page, 'a splash at the water', async () => (await hullSplashes(page)).length > 0, 20_000)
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
