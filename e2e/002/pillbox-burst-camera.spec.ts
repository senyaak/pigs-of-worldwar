// PHASE 002 (app) — #1597: THE CAMERA ON A PILLBOX'S BURST, the aim key held
// through it, on the canvas.
//
// `[exe]` `weapons/fire/sights-after-shot.md` (the disasm repo): the press takes
// the barrel cam down, key or no key, and the view goes behind the pig, twice the
// thrown row's 3500 out round a pillbox (0x4A09B3..0x4A09C9); it stays there for
// the whole burst and turns to the last round at its end (0x479E82..0x479E91).
// Every gun is pinned headless (unit/keyHeldThroughShot.spec.ts).

import type { Page } from '@playwright/test'

import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { expect, test } from '../app'
import { beginTurn, chooseSkill, press, release, tap, warp } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS, drawnIn, viewOf } from '../view'

interface Spot {
  x: number
  y: number
  z: number
}
interface BurstWindow {
  pow: { debug: { camera(): Spot; nodeAt(id: number): Spot | null; shelter(): { inside: number | null; doorway: number | null } } }
}

/** The pillbox's own machine gun. */
const HEAVY_M_GUN = 45
/** The one pig of ours. */
const PIG = 0

const shelterOf = (page: Page): Promise<{ inside: number | null; doorway: number | null }> =>
  page.evaluate(() => (window as unknown as BurstWindow).pow.debug.shelter())

/** How far the lens stands from the pig. */
const off = (page: Page): Promise<number> =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as BurstWindow).pow
    const at = debug.nodeAt(id)
    if (at === null) throw new Error('the pig has no node')
    const eye = debug.camera()
    // World space is the game's with y and z negated.
    return Math.hypot(eye.x - at.x, -eye.y - at.y, -eye.z - at.z)
  }, PIG)

test('the aim key held through 45: behind the pillbox to the end of the burst, then on its last round', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await beginTurn(page)
  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
  // In through its door, the way e2e/002/camera.spec.ts gets in.
  const box = boxOf(pillbox)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(() => shelterOf(page).then((one) => one.doorway)).toBe(pillbox.id)
  await tap(page, 'action')
  await expect.poll(() => shelterOf(page).then((one) => one.inside), { message: 'he never got in' }).toBe(pillbox.id)
  expect(await chooseSkill(page, HEAVY_M_GUN), 'the HMG is not in the pillbox menu').toBe(true)

  await holdClock(page)
  await press(page, 'aimMode')
  await drawnIn(page, 'barrel')
  // Up, so that the last round is in the air when the count is over.
  await press(page, 'aimUp')
  await advance(page, 1000)
  await release(page, 'aimUp')
  expect(await viewOf(page)).toBe('barrel')
  await tap(page, 'fire')

  // The fuse's ten frames, and the count's sixty-one but the last few.
  for (let frame = 0; frame < 65; frame++) {
    await advance(page, EXE_FRAME_MS)
    expect(await viewOf(page), `frame ${frame}`).toBe('lob')
  }
  expect(Math.abs((await off(page)) - 7000), 'twice the row off the pig').toBeLessThan(60)
  await page.screenshot({ path: test.info().outputPath('burst-behind-the-pillbox.png') })

  await drawnIn(page, 'watch')
  await page.screenshot({ path: test.info().outputPath('burst-over.png') })
  await release(page, 'aimMode')
  expect(app.errors()).toEqual([])
})
