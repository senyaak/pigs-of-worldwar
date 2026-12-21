// PHASE 002 (app) — THE PRESS VIEW, on the canvas.
//
// `[exe]` `weapons/fire/press-camera.md` (the disasm repo, read for
// senyaak/pigs-disasm#145): pressing fire with 37 TNT asks for camera mode
// 0x10 (`Pig::Fire`, 0x469501), and the camera slides round to a low
// three-quarter view of the pig — about 1470 out on the flat, 768 above the
// ground, 113° round from the way it faces, behind it and off to its left
// (`library/handedness.md`) — looking at the middle of the pig
// (§ The press's branch, 0x4A3895..0x4A3A10). The settle point, the glide,
// the climb and the doubled distance are pinned headless
// (unit/pressCamera.spec.ts); this is what the player sees.
//
// A PAINT check (docs/testing.md): the pig is in the middle of the picture —
// the pixels at the centre of the canvas differ with the acting pig's model
// drawn and with it taken off, through the very lens the camera stands at —
// and the lens stands where the mode puts it. On the proving ground's flat
// field, so the ground under the camera is the ground under the pig.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { tap } from '../controller'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { aboutY, turn } from '../../src/lib/game/quaternion'
import { PIG_HEADING_OFFSET } from '../../src/lib/game/skeleton'
import { TerrainQuery } from '../../src/lib/game/terrain'

const TNT = 37

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface PressDebug {
  view(): string
  camera(): Spot
  facing(): Spot
  currentPig(): { x: number; z: number }
  currentHeading(): number
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  paintActing(live: boolean): void
}

/** One look, taken in a single go so the view cannot change under it: where
 * the lens stands against the pig, and the centre of the picture with the
 * pig drawn and without. Null while the press view does not have the camera. */
interface Look {
  /** Where the lens stands, world space. */
  eye: Spot
  /** Out from the pig on the flat. */
  flat: number
  /** Degrees round from the way the pig faces. */
  round: number
  /** From the pig to the lens on the game's ground plane, and the pig's
   * heading. */
  dx: number
  dz: number
  heading: number
  shown: Rgb[]
  hidden: Rgb[]
}

const look = (page: Page): Promise<Look | null> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: PressDebug } }).pow
    if (debug.view() !== 'press') return null
    // World space is the game's with y and z negated (the root's half turn).
    const eye = debug.camera()
    const pig = debug.currentPig()
    const flat = Math.hypot(eye.x - pig.x, -eye.z - pig.z)
    const bearing = Math.atan2(eye.x - pig.x, -eye.z - pig.z) - debug.currentHeading()
    // A heading is not held to one turn, so the wrap is taken both ways.
    const round = Math.abs((((((bearing * 180) / Math.PI + 180) % 360) + 360) % 360) - 180)
    // The lens as it points now, and a grid round the middle of its picture.
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.max(1, Math.floor(height * 0.01))
    const spots: [number, number][] = []
    for (let across = -2; across <= 2; across++) {
      for (let down = -2; down <= 2; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintActing(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintActing(true)
    return { eye, flat, round, dx: eye.x - pig.x, dz: -eye.z - pig.z, heading: debug.currentHeading(), shown, hidden }
  })

/** How far apart two pixels may be, over the three channels, and still be
 * the same thing drawn. */
const SAME = 24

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

test('pressing fire with TNT puts the camera low round the pig, looking straight at it', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(
    await page.evaluate(
      (skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill),
      TNT
    )
  ).toBe(true)

  // The press does nothing while the charge is still coming out of the
  // pocket, so it is a press until the press view has the camera.
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return page.evaluate(() => (window as unknown as { pow: { debug: PressDebug } }).pow.debug.view())
      },
      { timeout: 10_000, message: 'the press view to take the camera' }
    )
    .toBe('press')

  // It glides in a sixth of the way a frame and stops within 20 of its spot,
  // and the hold is the fuse and the laying clip, under two seconds
  // (lib/game/pressView.ts) — so the look is taken the first time the lens
  // has stopped moving while the press view still has it.
  let seen: Look | null = null
  let before: Spot | null = null
  await expect
    .poll(
      async () => {
        seen = await look(page)
        const last = before
        before = seen === null ? null : seen.eye
        if (seen === null || last === null) return false
        return Math.hypot(seen.eye.x - last.x, seen.eye.y - last.y, seen.eye.z - last.z) < 2
      },
      { timeout: 3000, intervals: [50], message: 'the lens to come to rest in the press view' }
    )
    .toBe(true)
  if (seen === null) throw new Error('no look was taken')
  const taken: Look = seen
  // A picture for `## Play` to be looked at by hand; nothing reads it.
  await page.screenshot({ path: test.info().outputPath('press-view-tnt.png') })
  // exe: weapons/fire/press-camera.md § Where it settles — 1472..1473 out on
  // the flat with the view on the middle of the pig, and held at 0x300 = 768
  // over the ground under it (0x4A0BDD..0x4A0C1B), give or take the glide's
  // 20 (0x4A0C68).
  const ground = new TerrainQuery(provingGroundBlocks())
  const up = taken.eye.y + ground.surface(taken.eye.x, -taken.eye.z)
  expect(taken.flat, 'out on the flat').toBeGreaterThan(1472 - 30)
  expect(taken.flat, 'out on the flat').toBeLessThan(1473 + 30)
  expect(up, 'up from the ground under the lens').toBeGreaterThan(768 - 25)
  expect(up, 'up from the ground under the lens').toBeLessThan(768 + 25)
  // exe: weapons/fire/press-camera.md § Where it settles — 113° round from the
  // pig's facing (the heading less 0x300, 0x4A3968..0x4A3976).
  expect(taken.round, 'round from the pig’s facing').toBeGreaterThan(104)
  expect(taken.round, 'round from the pig’s facing').toBeLessThan(122)
  // exe: § The press's branch step 4 with library/handedness.md — behind the
  // pig and off to its LEFT, the side of its model's +z, turned the way the
  // scene turns the art (`heading + PIG_HEADING_OFFSET`, lib/game/skeleton.ts).
  const facing = aboutY(taken.heading + PIG_HEADING_OFFSET)
  const left = turn(facing, { x: 0, y: 0, z: 1 })
  const nose = turn(facing, { x: 1, y: 0, z: 0 })
  expect(taken.dx * left.x + taken.dz * left.z, 'out along the pig’s left').toBeGreaterThan(0.8 * taken.flat)
  expect(taken.dx * nose.x + taken.dz * nose.z, 'behind the pig').toBeLessThan(0)
  // …and looking straight at the pig: it fills the middle of the picture.
  expect(differing(taken.shown, taken.hidden), 'the pig is not in the middle of the canvas').toBeGreaterThan(0.5)
})
