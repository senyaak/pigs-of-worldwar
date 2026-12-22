// PHASE 002 (app) — THE BARREL CAM'S OWN BARREL IS NOT IN ITS PICTURE.
//
// `[exe]` `objects/barrel-hidden.md`: the pillbox's barrel is off the screen
// from the barrel cam's coming up (0x492E5D) to the first of the aim key let go
// (0x49290C), the shot (0x493B8C), the pause opening (0x492018) and the turn
// handed on (0x48F597); the pillbox stays, and so does every other barrel. When
// each of them comes is pinned headless (unit/hiddenBarrel.spec.ts); this is the
// picture, read off the canvas with the barrels as they are, with them all and
// with none (docs/testing.md § A debug read is not a paint check).

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { chooseSkill, press, release, swapMap, tap, warp } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS, drawnIn, drawnOutOf } from '../view'
import type { MapObject } from '../../src/lib/formats/pog'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'

interface Spot {
  x: number
  y: number
  z: number
}

type Rgb = [number, number, number]

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface HiddenDebug {
  barrel(id: number): { tipWorld: Spot; hingeWorld: Spot } | null
  paintBarrels(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[], without?: readonly number[]): Rgb[]
  shelter(): { inside: number | null; doorway: number | null }
  firing(): string | null
}

const record = (name: string): MapObject => {
  const found = provingGroundObjects().find((one) => one.name === name)
  if (!found) throw new Error(`the proving ground places no ${name}`)
  return found
}

const shelterOf = (page: Page): Promise<{ inside: number | null; doorway: number | null }> =>
  page.evaluate(() => (window as unknown as { pow: { debug: HiddenDebug } }).pow.debug.shelter())

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

/** The share of two frames' spots that show something else. */
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

/**
 * What a lens 700 out in front of one carrier's muzzle and 250 over it sees,
 * looking back at the end of the barrel: a grid round the middle of the frame,
 * as the scene stands NOW, with every barrel, with none, and as it stands but
 * without the carrier. The next frame draws the barrels as the battle has them
 * again.
 */
const muzzle = (page: Page, id: number): Promise<{ now: Rgb[]; all: Rgb[]; none: Rgb[]; gone: Rgb[] }> =>
  page.evaluate((id) => {
    const { debug } = (window as unknown as { pow: { debug: HiddenDebug } }).pow
    const barrel = debug.barrel(id)
    if (!barrel) throw new Error(`carrier ${id} has no barrel`)
    const { tipWorld: tip, hingeWorld: hinge } = barrel
    const along = { x: tip.x - hinge.x, y: tip.y - hinge.y, z: tip.z - hinge.z }
    const length = Math.hypot(along.x, along.y, along.z)
    const unit = { x: along.x / length, y: along.y / length, z: along.z / length }
    // A little short of the tip, so the grid lands on the barrel.
    const at = { x: tip.x - unit.x * 20, y: tip.y - unit.y * 20, z: tip.z - unit.z * 20 }
    const eye = { x: tip.x + unit.x * 700, y: tip.y + unit.y * 700 + 250, z: tip.z + unit.z * 700 }
    const { width, height } = debug.lensFrom(eye, at)
    const step = Math.max(1, Math.floor(height * 0.006))
    const spots: [number, number][] = []
    for (let across = -3; across <= 3; across++) {
      for (let down = -3; down <= 3; down++) {
        spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      }
    }
    const now = debug.pixelsFrom(eye, at, spots)
    const gone = debug.pixelsFrom(eye, at, spots, [id])
    debug.paintBarrels(true)
    const all = debug.pixelsFrom(eye, at, spots)
    debug.paintBarrels(false)
    const none = debug.pixelsFrom(eye, at, spots)
    debug.paintBarrels(true)
    return { now, all, none, gone }
  }, id)

const expectHidden = async (page: Page, id: number, what: string): Promise<void> => {
  const seen = await muzzle(page, id)
  expect(differing(seen.all, seen.none), `${what}: the lens does not look at the barrel`).toBeGreaterThan(0.5)
  expect(differing(seen.now, seen.none), `${what}: the barrel is on the canvas`).toBe(0)
  // …and what stands where it was is the carrier's own wall, still drawn.
  expect(differing(seen.now, seen.gone), `${what}: the carrier went with its barrel`).toBeGreaterThan(0.5)
}

const expectDrawn = async (page: Page, id: number, what: string): Promise<void> => {
  const seen = await muzzle(page, id)
  expect(differing(seen.all, seen.none), `${what}: the lens does not look at the barrel`).toBeGreaterThan(0.5)
  expect(differing(seen.now, seen.all), `${what}: the barrel is not on the canvas`).toBe(0)
}

/** Count the shader programs the page links from here on. */
const countPrograms = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const gl = WebGL2RenderingContext.prototype
    const { linkProgram } = gl
    const count = { linked: 0, stop: () => void Object.assign(gl, { linkProgram }) }
    gl.linkProgram = function (program) {
      count.linked += 1
      linkProgram.call(this, program)
    }
    Object.assign(window, { linkCount: count })
  })

/** …and how many it has been, the counting over. */
const programsLinked = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { linkCount } = window as unknown as { linkCount: { linked: number; stop(): void } }
    linkCount.stop()
    return linkCount.linked
  })

test('the pillbox’s barrel is out of the picture while the barrel cam is up, and no other is', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  const pillbox = record('PILLBOX')
  const tank = record('TANK')
  const bigGun = record('BIG_GUN')

  // In through its door, the way e2e/002/camera.spec.ts gets in.
  const box = boxOf(pillbox)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(() => shelterOf(page).then((one) => one.doorway), { timeout: 4000 }).toBe(pillbox.id)
  await tap(page, 'action')
  await expect
    .poll(() => shelterOf(page).then((one) => one.inside), { timeout: 6000, message: 'he never got in' })
    .toBe(pillbox.id)
  expect(await chooseSkill(page, 45), 'the HMG is not in the pillbox menu').toBe(true)

  await holdClock(page)
  await expectDrawn(page, pillbox.id, 'before the aim key')

  // R1. exe: objects/barrel-hidden.md, 0x492E5D..0x492E5F — hidden on the pass
  // the view switches, the barrel alone (0x4989B2..0x4989C5).
  await countPrograms(page)
  await press(page, 'aimMode')
  await drawnIn(page, 'barrel')
  await advance(page, 1000)
  // A mesh left out needs no program the loading page did not compile.
  expect(await programsLinked(page), 'the first hide compiled a shader').toBe(0)
  await page.screenshot({ path: test.info().outputPath('views-barrel-hidden.png') })
  await expectHidden(page, pillbox.id, 'the aim key held')
  // R4. exe: § The five callers — one call writes 0, on the acting pig's own
  // carrier; the others' barrels stand.
  await advance(page, EXE_FRAME_MS)
  await expectDrawn(page, tank.id, "the tank's, the aim key held")
  await expectDrawn(page, bigGun.id, "the big gun's, the aim key held")

  // R2, the key let go. exe: 0x49290C..0x492910.
  await release(page, 'aimMode')
  await drawnOutOf(page, 'barrel')
  await expectDrawn(page, pillbox.id, 'the aim key let go')
  await advance(page, 1000)
  await page.screenshot({ path: test.info().outputPath('views-barrel-shown.png') })

  // R2, the pause. exe: 0x49200D..0x492018, the pause opening with the view up.
  await press(page, 'aimMode')
  await drawnIn(page, 'barrel')
  await expectHidden(page, pillbox.id, 'the aim key held again')
  await tap(page, 'pause')
  await drawnIn(page, 'map')
  await expectDrawn(page, pillbox.id, 'under the pause')
  // R3. The key never came up, so the pause closed takes the view back and the
  // barrel with it (exe: § What the player sees 3; 0x492E34..0x492E5F).
  await tap(page, 'pause')
  await drawnIn(page, 'barrel')
  await expectHidden(page, pillbox.id, 'the pause closed, the key still held')

  // R2, the shot. exe: 0x493B7A..0x493B8C — 45 has no gauge, so the press of
  // FIRE is the shot, and the barrel is back with the key still down.
  await tap(page, 'fire')
  expect(
    await page.evaluate(() => (window as unknown as { pow: { debug: HiddenDebug } }).pow.debug.firing()),
    'the press was no shot'
  ).not.toBeNull()
  await advance(page, EXE_FRAME_MS)
  await expectDrawn(page, pillbox.id, 'the shot, the aim key still held')
  await release(page, 'aimMode')

  expect(app.errors()).toEqual([])
})
