// PHASE 002 (app) — the chase camera, where it is hard to see and easy to
// break: going into the water; and the BARREL CAM a pillbox's guns are aimed
// from.
//
// A swimming pig hangs SWIM_SINK below the surface, and the frame the water
// mask concedes it is swimming, it drops that whole distance at once — on
// this shore the bed sits exactly AT the water level, so nothing about the
// ground eases it in. The camera used to follow, which read as a lurch. It
// frames the pig less that sink now, so the two moves cancel: the pig sinks,
// the view does not move.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { chooseSkill, hold, press, release, swapMap, tap, warp } from '../controller'
import { TILE_STEP, parsePmg } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import { buildWaterMask } from '../../src/lib/game/watermask'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { parsePog } from '../../src/lib/formats/pog'
import { ObstacleField } from '../../src/lib/game/obstacles'
import { SWIM_SINK, WALL_CLIMB } from '../../src/lib/game/locomotion'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { barrelHinge, barrelOfRecord, carrierHeading } from '../../src/lib/game/barrel'
import { BARREL_CAM_AHEAD } from '../../src/lib/game/barrelCam'
import { levelLean } from '../../src/lib/game/hullLean'
import { boxOf } from '../../src/lib/game/obstacles'
import { provingGroundObjects } from '../../src/lib/game/provingGround'

/**
 * How far the camera holds itself ABOVE the acting pig, once it has stopped
 * gliding. Game space is Y-down, so the pig's world height is `-nodeY` and
 * the gap is `camY + nodeY`.
 *
 * A single frame proves nothing here: the camera eases toward where it wants
 * to be, so a 280-unit lurch in its target arrives as a dozen units a frame
 * and only shows up as the height it SETTLES at. Hence the second it is given.
 */
const settledGap = async (page: import('@playwright/test').Page): Promise<number> => {
  await advance(page, 1000)
  return page.evaluate(() => {
    const pow = (
      window as unknown as {
        pow: { debug: { currentNodeY(): number; camera(): { y: number } } }
      }
    ).pow
    return pow.debug.camera().y + pow.debug.currentNodeY()
  })
}

/** The lowest the camera gets over `ms`, sampled every animation frame. */
const lowestCamera = (page: import('@playwright/test').Page, ms: number): Promise<number> =>
  page.evaluate((limit) => {
    const pow = (window as unknown as { pow: { debug: { camera(): { y: number } } } }).pow
    return new Promise<number>((resolve) => {
      let low = Infinity
      const start = performance.now()
      const sample = (): void => {
        low = Math.min(low, pow.debug.camera().y)
        if (performance.now() - start >= limit) resolve(low)
        else requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
  }, ms)

/**
 * Dry, walkable ground on CAMP with SWIMMABLE water straight north of it —
 * and nothing in the way of walking there.
 *
 * The mask matters here: half the map's water-flagged tiles are the frozen
 * channel, walked on rather than swum in (lib/game/watermask), so a shore
 * picked off the flag alone can march a pig clean across the ice without
 * ever floating.
 *
 * So do the map's OBJECTS. The first shore this used to find sits under the
 * training ground's bridge, whose deck hangs 416 units over ground a pig is
 * 640 tall on: the pig walked north, met the underside and stopped one step
 * short of the water. That is the collision working, not failing — this
 * spec is about the camera, so it picks a shore with an open walk.
 */
function shoreOnCamp(): { x: number; z: number; query: TerrainQuery } {
  const blocks = parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG')))
  const textures = parsePtg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PTG')))
  const query = new TerrainQuery(blocks, buildWaterMask(blocks, textures))
  const objects = new ObstacleField(parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG'))))
  /** Every step of the walk in, with room for the pig's own width. */
  const openNorth = (x: number, z: number): boolean => {
    for (let step = 0; step <= 6; step++) {
      const at = z + step * TILE_STEP
      const footY = query.height(x, at)
      if (objects.blocks(x, at, footY, WALL_CLIMB)) return false
    }
    return true
  }
  for (let x = -14000; x < 14000; x += TILE_STEP) {
    for (let z = -14000; z < 14000; z += TILE_STEP) {
      if (query.isWater(x, z) || !query.walkable(x, z)) continue
      if (!query.isWater(x, z + 3 * TILE_STEP) || !query.isWater(x, z + 5 * TILE_STEP)) continue
      if (!openNorth(x, z)) continue
      return { x, z, query }
    }
  }
  throw new Error('no unobstructed shore with swimmable water north of it on CAMP')
}

test('the camera holds a swimming pig up by its whole sink', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  await expect(page.locator('#battle')).toBeVisible()

  const shore = shoreOnCamp()

  // On dry land first: the gap the camera keeps when nothing is sunk.
  await holdClock(page)
  await warp(page, shore.x, shore.z, 0) // heading 0 is +z, straight at the water
  const onLand = await settledGap(page)

  // Then swim out. Held down long enough to cross the shelf, land, and get
  // onto art the mask calls water.
  await press(page, 'walkForward')
  const [lowest] = await Promise.all([lowestCamera(page, 2500), advance(page, 2500)])
  await release(page, 'walkForward')
  const afloat = await settledGap(page)

  const swimming = await page.evaluate(() => {
    const pow = (window as unknown as { pow: { debug: { currentNodeY(): number } } }).pow
    return pow.debug.currentNodeY()
  })
  expect(swimming, 'the pig ended up in the water').toBeLessThan(0)

  // The whole rule, in one number: afloat, the camera stands a swim sink
  // FURTHER above the pig than it does on land — which is what makes the
  // drop invisible, since the pig went down by exactly that.
  expect(afloat - onLand, 'the camera rose by the sink the pig fell').toBeGreaterThan(SWIM_SINK * 0.8)

  // And the view never went under the sheet it looks over: the water is
  // opaque, and from below it is the whole picture.
  const waterline = -shore.query.surface(shore.x, shore.z + 5 * TILE_STEP)
  expect(lowest, 'camera stayed above the waterline').toBeGreaterThan(waterline)
})

/** What the barrel cam test asks of the debug surface: the app's own `pow.debug`. */
interface ViewDebug {
  view(): string
  camera(): { x: number; y: number; z: number }
  facing(): { x: number; y: number; z: number }
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
}

type Page = import('@playwright/test').Page
const viewOf = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { pow: { debug: ViewDebug } }).pow.debug.view())
const cameraOf = (page: Page): Promise<{ x: number; y: number; z: number }> =>
  page.evaluate(() => (window as unknown as { pow: { debug: ViewDebug } }).pow.debug.camera())
const facingOf = (page: Page): Promise<{ x: number; y: number; z: number }> =>
  page.evaluate(() => (window as unknown as { pow: { debug: ViewDebug } }).pow.debug.facing())
const shelterOf = (page: Page): Promise<{ inside: number | null; doorway: number | null }> =>
  page.evaluate(() => (window as unknown as { pow: { debug: ViewDebug } }).pow.debug.shelter())

test('down the sights in a pillbox the view is the barrel cam, mode 0x11', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  // In through its door, the way e2e/002/barrel.spec.ts gets in: up against
  // its face, facing in (objects/door-scan.md, 0x46CB09).
  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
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

  // exe: weapons/fire/barrel-cam.md — the aim view held with 45 is mode 0x11
  // (0x492E46), never the rifle cam the hand guns take.
  await holdClock(page)
  await press(page, 'aimMode')
  try {
    await advanceUntil(page, 'the barrel cam', async () => (await viewOf(page)) === 'barrel')

    // exe: barrel-cam.md — it glides a third of the gap a frame onto 0xA0 in
    // front of the barrel's hinge (0x4405D0, the barrel body's own position)
    // along the pig's facing, which in a building is the building's
    // (0x4401AB), at the hinge's height (0x4A4181..0x4A4227); objects/barrels.md
    // row 2 at 0x4C2D60 hangs the hinge 320 forward and 96 up.
    const row = barrelOfRecord('PILLBOX')
    if (!row) throw new Error('a pillbox carries a barrel')
    const hinge = barrelHinge({ x: box.x, y: (box.top + box.bottom) / 2, z: box.z }, box.turn, row, levelLean())
    const heading = carrierHeading(box)
    const spot = {
      x: hinge.x + Math.sin(heading) * BARREL_CAM_AHEAD,
      // The scene is Y-up and its z is the game's negated (three/chase.ts).
      y: -hinge.y,
      z: -(hinge.z + Math.cos(heading) * BARREL_CAM_AHEAD)
    }
    await advance(page, 1500)
    const camera = await cameraOf(page)
    expect(Math.abs(camera.x - spot.x), 'camera x').toBeLessThan(4)
    expect(Math.abs(camera.y - spot.y), 'camera height').toBeLessThan(4)
    expect(Math.abs(camera.z - spot.z), 'camera z').toBeLessThan(4)
    // …looking the way the pillbox points, level: 45 comes up level
    // (objects/barrels.md, 0x46927C), and the pitch follows the aim (0x4A42BE).
    const level = await facingOf(page)
    expect(level.x, 'facing x').toBeCloseTo(Math.sin(heading), 2)
    expect(level.z, 'facing z').toBeCloseTo(-Math.cos(heading), 2)
    expect(Math.abs(level.y), 'facing level').toBeLessThan(0.02)

    // Aiming up tilts the look, a sixth of the way a frame, and the camera
    // itself does not rise with the barrel (0x4A41F5, 0x4A42A7..0x4A42FE). BACK
    // is what aims up here (weapons/fire/aim-view-input.md, 0x495C3E..0x495C4E);
    // the ANGLE keys, which the arm never tests, do nothing.
    await hold(page, 'aimUp', 1500)
    expect(Math.abs((await facingOf(page)).y), 'ANGLE UP tilted the look').toBeLessThan(0.02)
    await hold(page, 'walkBack', 1500)
    expect((await facingOf(page)).y, 'the look tilted up').toBeGreaterThan(0.2)
    const raised = await cameraOf(page)
    expect(Math.abs(raised.y - spot.y), 'the camera rose with the barrel').toBeLessThan(4)
  } finally {
    await release(page, 'aimMode')
  }
  await letClockGo(page)
  await expect.poll(() => viewOf(page)).not.toBe('barrel')

  expect(app.errors()).toEqual([])
})
