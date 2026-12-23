// PHASE 002 (app) — A TNT LAID BESIDE A TANK, IN AND OUT AGAIN: the pig is given
// back inside with the time left, and once out nobody drives: the charge goes off
// and the turn ends.
//
// exe: 0x494584 (in), 0x47CA95..0x47CAA0 and 0x494641 (out), read in
// `turns/run-away-modes.md` of the disasm repo; docs/facts/turns.md. The rules are
// pinned in unit/plantedChargeModes.spec.ts; this is the player's side of them,
// with his own controls and the clock on the dashboard.

import { expect, test } from '../app'
import { debugState, hud, press, release, swapMap, tap, warp, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { INOUT_CLIP } from '../../src/lib/game/buildings'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page

interface ChargeDebug {
  grenades(): unknown[]
  shelter(): { inside: number | null; doorway: number | null }
  clock(): { timeLeft: number }
  pose(): { clip: number | null }
}

const ask = (page: Page): Promise<{ charges: number; left: number; clip: number | null; inside: number | null; doorway: number | null }> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: ChargeDebug } }).pow
    return { charges: debug.grenades().length, left: debug.clock().timeLeft, clip: debug.pose().clip, ...debug.shelter() }
  })

const TNT = 37

test('WHEN a pig lays TNT, gets into a TANK and out again THEN the turn ends after the blast, nobody driving', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  await holdClock(page)

  const tank = provingGroundObjects().find((one) => one.name === 'TANK')
  if (tank === undefined) throw new Error('the proving ground places no TANK')
  const box = boxOf(tank)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await advanceUntil(page, 'he stands at its door', async () => (await ask(page)).doorway === tank.id)
  await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), TNT)
  await weaponOut(page)
  const { turn } = await hud(page)
  await tap(page, 'fire')
  await advanceUntil(page, 'the charge is down', async () => (await ask(page)).charges === 1)
  // exe: 0x494598..0x494607 — four seconds, once the laying is over.
  await advanceUntil(page, 'its four seconds run', async () => (await ask(page)).left < 4)

  // The way in, and the time left at its end.
  await tap(page, 'action')
  await advanceUntil(page, 'he is in', async () => (await ask(page)).inside === tank.id)
  const { left } = await ask(page)
  expect(left, 'time left inside').toBeGreaterThan(0)
  // …his to drive: the hull turns under the key. The keys down as the climb ends go
  // up with it, on the frame after (input/battleInput.ts, `liveMode`).
  await advance(page, EXE_FRAME_MS)
  const facing = (await debugState(page)).heading
  await press(page, 'turnLeft')
  await advance(page, 4 * EXE_FRAME_MS)
  await release(page, 'turnLeft')
  expect((await debugState(page)).heading, 'the tank answers the key').not.toBe(facing)

  // The way out, and the wait.
  await tap(page, 'action')
  await advanceUntil(page, 'he is out', async () => (await ask(page)).inside === null)
  // His climb over, time is left, and a walk key pressed from here on is what would
  // walk him away: one held through the climb goes up with it (`liveMode`).
  await advanceUntil(page, 'the climb out is over', async () => (await ask(page)).clip !== INOUT_CLIP)
  await advance(page, EXE_FRAME_MS)
  const down = await debugState(page)
  await press(page, 'walkForward')
  expect((await ask(page)).left, 'time left outside').toBeGreaterThan(0)
  await advanceUntil(page, 'the clock runs out', async () => (await ask(page)).left <= 0)
  const { x, z } = await debugState(page)
  expect({ x, z }, 'he stood under the held key').toEqual({ x: down.x, z: down.z })
  expect((await ask(page)).charges, 'the charge still lies').toBe(1)
  await advanceUntil(page, 'the charge has gone off', async () => {
    const { charges } = await ask(page)
    if (charges === 1) expect((await hud(page)).turn, 'the turn waits for the blast').toBe(turn)
    return charges === 0
  })
  await release(page, 'walkForward')

  await advanceUntil(page, 'the turn is passed', async () => (await hud(page)).turn !== turn, 20_000)
  expect(app.errors()).toEqual([])
})
