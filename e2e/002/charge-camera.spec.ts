// PHASE 002 (app) — THE CAMERA ON A TNT THE TURN'S CLOCK RAN OUT OVER, on the
// canvas.
//
// `[exe]` `turns/run-out-camera.md` (the disasm repo): with a laid charge still
// lying as the time runs out, the camera leaves the pig for it in the press
// view (0x490055..0x49009D), frames it as it frames a pig, and stays until it
// goes off, when mode 2 takes over from where it stands (0x4357F9..0x435886).
// Which turn's end does it, and the numbers of the glide, are pinned headless
// (unit/runOutCamera.spec.ts, unit/handLook.spec.ts); this is what the player
// sees, on the held clock.
//
// A PAINT check (docs/testing.md): the charge is in the middle of the picture:
// the pixels there differ with the lobs drawn and with them taken off.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { debugState, tap, warp } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface ChargeDebug {
  view(): string
  camera(): Spot
  facing(): Spot
  lobMeshes(): Spot[]
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintLobs(live: boolean): void
  hurryTurn(seconds: number): void
}

interface Seen {
  view: string
  /** World space, as the lens stands in it. */
  eye: Spot
  charges: Spot[]
}

const see = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: ChargeDebug } }).pow
    return {
      view: debug.view(),
      eye: debug.camera(),
      charges: debug.lobMeshes().map((one) => ({ x: one.x, y: one.y, z: one.z }))
    }
  })

/** The middle of the picture as the lens points now, with the charge and without. */
const middle = (page: Page): Promise<{ shown: Rgb[]; hidden: Rgb[] }> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: ChargeDebug } }).pow
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.max(1, Math.floor(height * 0.005))
    const spots: [number, number][] = []
    for (let across = -2; across <= 2; across++) {
      for (let down = -2; down <= 2; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintLobs(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintLobs(true)
    return { shown, hidden }
  })

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

/** Out of the charge's reach, so its blast throws nobody and mode 2 has no pig to
 * go after (e2e/002/tnt-burst.spec.ts). */
const CLEAR_OF_TNT = 3000

/** The charge itself is laid this far back from the pig's marker: the crate row is a
 * stride in front of that, and in the charge's reach it goes up crate after crate
 * (exe: objects/pickup-damage.md, 0x464801), so the turn's end waits seconds more
 * for the pieces of the signs beside it (0x415428). */
const CLEAR_OF_THE_ROW = 3000

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the clock running out over a laid TNT puts the camera on it until it goes off', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await holdClock(page)
  const marker = await debugState(page)
  await warp(page, marker.x - CLEAR_OF_THE_ROW, marker.z, marker.heading)
  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), SKILL.TNT)
  ).toBe(true)
  // The press does nothing while the charge is still coming out of the pocket.
  await advanceUntil(page, 'the press view', async () => {
    await tap(page, 'fire')
    return (await see(page)).view === 'press'
  })
  await advanceUntil(page, 'the pig handed back with the charge laid', async () => {
    const seen = await see(page)
    return seen.charges.length === 1 && seen.view !== 'press'
  })

  // The pig away from it, as a pig would run…
  const { x, z, heading } = await debugState(page)
  await warp(page, x - CLEAR_OF_TNT, z, heading)
  await advance(page, STEP_SECONDS * 1000)
  // …and the four seconds cut short: the charge burns on (its fuse is its own).
  await page.evaluate(() => (window as unknown as { pow: { debug: ChargeDebug } }).pow.debug.hurryTurn(0.1))
  let before = await see(page)
  await advanceUntil(page, 'the camera on the charge', async () => {
    const seen = await see(page)
    if (seen.view === 'press') return true
    before = seen
    return false
  })
  // exe: 0x49009D asks with no cut, and 0x4A0CFD..0x4A0D67 closes a sixth of the
  // way a frame on the flat: it glides from where it stood.
  const first = await see(page)
  const whole = apart(before.eye, first.charges[0]) + 1700
  expect(apart(first.eye, before.eye), 'a glide, not a cut').toBeLessThan(whole / 5)

  // A second and a half: long enough for a sixth a frame to come to rest, and
  // short of the fuse.
  await advance(page, 1500)
  const settled = await see(page)
  expect(settled.view).toBe('press')
  // A picture for `## Play` to be looked at by hand; nothing reads it.
  await page.screenshot({ path: test.info().outputPath('charge-camera.png') })
  const [charge] = settled.charges
  const to = { x: charge.x - settled.eye.x, z: charge.z - settled.eye.z }
  // exe: weapons/fire/press-camera.md § Where it settles — 1472 out on the flat
  // round a pig's middle 160 up; the charge's is lower, so the view stands a
  // little nearer than that, under the 1500 of row 16, and the glide stops within
  // 20 (0x4A0C68).
  expect(Math.hypot(to.x, to.z), 'out on the flat').toBeGreaterThan(1300)
  expect(Math.hypot(to.x, to.z), 'out on the flat').toBeLessThan(1520)
  // exe: 0x4A3965..0x4A3976, 0x437FBD — looking along a landed charge's own yaw,
  // none, less 0x300: 67.5° from the map's +x toward the scene's +z, whichever way
  // the pig faced.
  expect((Math.atan2(to.z, to.x) * 180) / Math.PI).toBeGreaterThan(67.5 - 5)
  expect((Math.atan2(to.z, to.x) * 180) / Math.PI).toBeLessThan(67.5 + 5)
  const { shown, hidden } = await middle(page)
  expect(differing(shown, hidden), 'the charge is not in the middle of the canvas').toBeGreaterThan(0.5)

  // exe: 0x436DD0 — the turn's end waits for the charge, and 0x4357F9..0x435886
  // hands its view to mode 2 from where it stands, and with no pig thrown there it
  // stays.
  let last = settled
  await advanceUntil(page, 'the charge gone off', async () => {
    const seen = await see(page)
    if (seen.charges.length === 0) return true
    last = seen
    return false
  })
  expect((await see(page)).view).toBe('blast')
  await page.screenshot({ path: test.info().outputPath('charge-blast.png') })
  // The burst shakes the lens evenly about where the view stands, by less than a
  // hundred each way and dying out (three/chase.ts, `rattle`), so it is the middle
  // of the frames until the turn moves on that is held against where it stood.
  const shaken: Spot[] = []
  await advanceUntil(page, 'the turn moved on', async () => {
    const seen = await see(page)
    if (seen.view !== 'blast') return true
    shaken.push(seen.eye)
    return false
  })
  // exe: turns/aftermath.md — fifteen quiet frames at the least, 0.6 s.
  expect(shaken.length).toBeGreaterThan(0.6 / STEP_SECONDS)
  const mean = (of: (one: Spot) => number): number => shaken.reduce((sum, one) => sum + of(one), 0) / shaken.length
  const held: Spot = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
  expect(apart(held, last.eye), 'mode 2 holds where the view stood').toBeLessThan(25)
})
