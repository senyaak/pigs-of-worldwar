// PHASE 002 (app) — A VEHICLE IS BROKEN, AND IT IS GONE FROM THE PICTURE.
//
// `[exe]` `objects/vehicle-wreck.md` in the disasm repo: a blast counts a ground
// hull's health down through its TakeDamage (0x49A1F0, from `Vehicle::OnHit`
// 0x49C6B1) and at under a point it is a wreck (0x49A2E4); its next update bangs and
// blows (0x49ABB9) and its destructor takes it off the map, barrel and all
// (0x499F40). The rules are pinned headless (unit/hullWreck.spec.ts); this is what
// the player sees. The proving ground's AM_TANK is GENMUD's record, field 12 = 25,
// so twenty-five points (`objects/vehicle-health.py`), and a TNT charge — fifty at
// the core — breaks it; the same look is drawn before and after.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { swapMap, tap, warp } from '../controller'
import { openBattle } from '../load'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

const TNT = 37

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn (e2e/002/barrel.spec.ts). */
const SAME = 24

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface WreckDebug {
  grenades(): { x: number; z: number }[]
  propDrawn(id: number): boolean
  paintEffects(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

const debugOf = (page: Page) => ({
  lobs: () =>
    page.evaluate(() => (window as unknown as { pow: { debug: WreckDebug } }).pow.debug.grenades().length),
  drawn: (id: number) =>
    page.evaluate((id) => (window as unknown as { pow: { debug: WreckDebug } }).pow.debug.propDrawn(id), id)
})

/**
 * A grid of pixels round the middle of a look at `at` from `eye`, world space,
 * drawn with the effects taken off — a blast's smoke is not what is checked.
 */
const look = (page: Page, eye: Spot, at: Spot): Promise<Rgb[]> =>
  page.evaluate(
    ({ eye, at }) => {
      const { debug } = (window as unknown as { pow: { debug: WreckDebug } }).pow
      const { width, height } = debug.lensFrom(eye, at)
      const step = Math.max(1, Math.floor(height * 0.01))
      const spots: [number, number][] = []
      for (let across = -3; across <= 3; across++) {
        for (let down = -3; down <= 3; down++) {
          spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
        }
      }
      debug.paintEffects(false)
      const pixels = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      return pixels
    },
    { eye, at }
  )

/** The share of two frames' spots that show something else. */
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a TNT charge breaks the AM_TANK, and it is gone from the picture', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const debug = debugOf(page)
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  const tank = provingGroundObjects().find((one) => one.name === 'AM_TANK')
  if (!tank) throw new Error('the proving ground places no AM_TANK')
  const box = boxOf(tank)
  expect(await debug.drawn(tank.id), 'the AM_TANK is not on the map to begin with').toBe(true)

  // A charge on its −x side, the pig facing it: inside the 512 core of the hull's
  // middle, so its fifty come off whole (0x49C69E cuts them to points).
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), TNT)
  ).toBe(true)
  const beside = { x: box.x - box.halfX - 120, z: box.z }
  await warp(page, beside.x, beside.z, Math.PI / 2)
  // The press does nothing while the weapon is still coming out, and a second press
  // once the charge is down is refused, so this is a press until it lands
  // (e2e/002/fuse.spec.ts).
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return debug.lobs()
      },
      { timeout: 10_000, message: 'the charge to go down' }
    )
    .toBe(1)
  // Out of the charge's reach, and of the hull's own 2048, and out of the picture.
  await warp(page, beside.x - 3000, beside.z, Math.PI / 2)

  // World space, as the camera stands in it: the battle's root is a half turn
  // about x, so y and z negate (docs/facts/space-and-scale.md). From the +x side,
  // so the hull stands between the lens and the charge.
  const at = { x: box.x, y: -(box.top + box.bottom) / 2, z: -box.z }
  const eye = { x: at.x + 1200, y: at.y + 400, z: at.z }
  const before = await look(page, eye, at)

  // exe: 25 points (field 12) against TNT's 50 at the core — it goes, and the
  // record's art comes off the map with it (the destructor, 0x499F40).
  await expect
    .poll(() => debug.drawn(tank.id), { timeout: 30_000, message: 'the AM_TANK never went' })
    .toBe(false)

  // On the canvas: the same look, where the hull stood, shows something else.
  const after = await look(page, eye, at)
  expect(differing(before, after), 'the AM_TANK is still in the picture').toBeGreaterThan(0.5)

  expect(app.errors()).toEqual([])
})
