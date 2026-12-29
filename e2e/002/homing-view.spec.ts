// PHASE 002 (app) — 34 HOMING MISSILE's TARGETING VIEW, on the canvas.
//
// `[exe]` `weapons/targeting.md` and `weapons/fire/targeting-camera.md` (the
// disasm repo): taking 34 in hand sends the camera up over the pig (camera
// mode 9, 0x493C6C); it comes to rest about 15000 from the pig, nearly
// straight above it and about 1650 back on the side the old camera stood,
// looking down at 83–84° (0x4A2B73, 0x4A2BF3); from then on the walk keys
// move its cursor and the camera slides flat after it (0x49620A, 0x4A2D79);
// and the first FIRE press places the target where the view looks, turns the
// pig to face it and closes the view (0x4938C0..0x493A47). The arithmetic is
// pinned headless (unit/targetView.spec.ts, unit/homingAim.spec.ts); this is
// what the player sees.
//
// A PAINT check (docs/testing.md): from the lens the view rests at, the pig
// is in the middle of the picture, and what is drawn of it there is its X
// (`weapons/targeting.md` § The flag over each pig, 0x440BA7..0x440C13): the
// pixels at the centre of the canvas differ with the crosses drawn and with
// them taken off. On the proving ground's flat field, so the ground under the
// pig is the ground under the lens.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, hold, holding, tap } from '../controller'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { TerrainQuery } from '../../src/lib/game/terrain'

const HOMING_MISSILE = 34

type Rgb = [number, number, number]
interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface TargetDebug {
  view(): string
  camera(): Spot
  facing(): Spot
  currentPig(): { x: number; z: number }
  currentHeading(): number
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
  crosses(): Spot[]
  paintCrosses(live: boolean): void
}

/** One look, taken in a single go so the view cannot change under it: where
 * the lens stands against the pig, and the centre of the picture with the
 * pig's cross drawn and without. Null while the targeting view does not have
 * the camera. */
interface Look {
  /** Where the lens stands, world space. */
  eye: Spot
  /** Out from the pig on the flat. */
  flat: number
  /** Degrees round from the way the pig faces. */
  round: number
  /** Degrees the lens looks down. */
  down: number
  /** Whether the pig on turn's cross is up: it blinks (0x440B40). */
  crossed: boolean
  shown: Rgb[]
  hidden: Rgb[]
}

const look = (page: Page): Promise<Look | null> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: TargetDebug } }).pow
    if (debug.view() !== 'target') return null
    // World space is the game's with y and z negated (the root's half turn).
    const eye = debug.camera()
    const pig = debug.currentPig()
    const flat = Math.hypot(eye.x - pig.x, -eye.z - pig.z)
    const bearing = Math.atan2(eye.x - pig.x, -eye.z - pig.z) - debug.currentHeading()
    const round = Math.abs((((bearing * 180) / Math.PI + 540) % 360) - 180)
    const facing = debug.facing()
    const down = (-Math.asin(facing.y) * 180) / Math.PI
    // The lens as it points now, and a tight grid round the middle of its
    // picture: the X is 22 pixels a side.
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { width, height } = debug.lensFrom(eye, at)
    const spots: [number, number][] = []
    for (let across = -2; across <= 2; across++) {
      for (let downward = -2; downward <= 2; downward++) {
        spots.push([Math.floor(width / 2) + across * 2, Math.floor(height / 2) + downward * 2])
      }
    }
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintCrosses(false)
    const hidden = debug.pixelsFrom(eye, at, spots)
    debug.paintCrosses(true)
    const crossed = debug.crosses().some((one) => Math.hypot(one.x - pig.x, -one.z - pig.z) < 2)
    return { eye, flat, round, down, crossed, shown, hidden }
  })

/** How far apart two pixels may be, over the three channels, and still be
 * the same thing drawn. */
const SAME = 24

const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length / a.length

const debugView = (page: Page): Promise<string> =>
  page.evaluate(() => (window as unknown as { pow: { debug: TargetDebug } }).pow.debug.view())

/** The look the first time the lens has stopped moving while the view has
 * it, and stands high: the approach moves it every frame until it arrives. */
const rest = async (page: Page, message: string): Promise<Look> => {
  let seen: Look | null = null
  let before: Spot | null = null
  await expect
    .poll(
      async () => {
        seen = await look(page)
        const last = before
        before = seen === null ? null : seen.eye
        if (seen === null || last === null) return false
        return Math.hypot(seen.eye.x - last.x, seen.eye.y - last.y, seen.eye.z - last.z) < 1 && seen.eye.y > 10000
      },
      { timeout: 5000, intervals: [200], message }
    )
    .toBe(true)
  if (seen === null) throw new Error('no look was taken')
  return seen
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('34 in hand sends the camera up over the pig, and FIRE places the target and brings it back', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  // A crate's worth of 34 in the pockets — the console's `give`, which also
  // puts it in the hand by re-seating the battle on the pig, not by taking
  // it in hand…
  expect(
    await page.evaluate(
      (skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill),
      HOMING_MISSILE
    )
  ).toBe(true)
  // …so the hand is emptied with ACTION (exe: 0x4936D1..0x49372B) and 34 taken
  // out of the menu the way a player takes it. Taking it in hand is the whole
  // of what opens the view: no key pressed after.
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, HOMING_MISSILE), '34 is not in the menu').toBe(true)
  await expect.poll(() => debugView(page), { timeout: 5000, message: 'the targeting view to take the camera' }).toBe('target')

  const ground = new TerrainQuery(provingGroundBlocks())
  const taken = await rest(page, 'the lens to come to rest over the pig')
  const pig = await page.evaluate(() => (window as unknown as { pow: { debug: TargetDebug } }).pow.debug.currentPig())
  const up = taken.eye.y + ground.surface(pig.x, pig.z)
  // exe: weapons/fire/targeting-camera.md § Where it settles — 14903–14904
  // over the pig's body origin (which stands a little over its soles) and
  // 1645–1650 back, on the old camera's side: behind the pig, where mode 4
  // stood on the blade row the put-away left (0x493D0F,
  // weapons/fire/empty-hand-camera.md).
  expect(up, 'up from the ground under the pig').toBeGreaterThan(14800)
  expect(up, 'up from the ground under the pig').toBeLessThan(15400)
  expect(taken.flat, 'back from the pig on the flat').toBeGreaterThan(1550)
  expect(taken.flat, 'back from the pig on the flat').toBeLessThan(1750)
  expect(taken.round, 'round from the pig’s facing').toBeGreaterThan(170)
  // exe: 0x4A2BF3 — looking down at 83–84°.
  expect(taken.down, 'degrees down').toBeGreaterThan(83)
  expect(taken.down, 'degrees down').toBeLessThan(84.5)
  // …and the pig is what it looks at: its X is in the middle of the picture.
  await expect
    .poll(
      async () => {
        const seen = await look(page)
        return seen !== null && seen.crossed ? differing(seen.shown, seen.hidden) : 0
      },
      { timeout: 3000, intervals: [100], message: 'the pig\'s X is not in the middle of the canvas' }
    )
    .toBeGreaterThan(0.2)

  // The walk keys are the view's pad now: the cursor moves across and the
  // camera slides flat after it, height and angle kept (0x49620A, 0x4A2D79).
  const heading = await page.evaluate(
    () => (window as unknown as { pow: { debug: TargetDebug } }).pow.debug.currentHeading()
  )
  await hold(page, 'turnRight', 600)
  const slid = await rest(page, 'the lens to come to rest after the cursor')
  expect(Math.hypot(slid.eye.x - taken.eye.x, slid.eye.z - taken.eye.z), 'slid across').toBeGreaterThan(500)
  expect(Math.abs(slid.eye.y - taken.eye.y), 'its height kept').toBeLessThan(1)
  // The pig did not walk or turn under the same keys.
  const after = await page.evaluate(() => (window as unknown as { pow: { debug: TargetDebug } }).pow.debug.currentPig())
  expect(Math.hypot(after.x - pig.x, after.z - pig.z), 'the pig stayed put').toBeLessThan(1)

  // FIRE places: the view closes and the camera is put back by the pig, and
  // the pig turns to face the target off to its side (0x493987, 0x493A47).
  await tap(page, 'fire')
  await expect.poll(() => debugView(page), { timeout: 3000, message: 'the targeting view to close' }).not.toBe('target')
  const back = await page.evaluate(() => (window as unknown as { pow: { debug: TargetDebug } }).pow.debug.camera())
  expect(back.y + ground.surface(pig.x, pig.z), 'the lens back down by the pig').toBeLessThan(5000)
  const turned = await page.evaluate(
    () => (window as unknown as { pow: { debug: TargetDebug } }).pow.debug.currentHeading()
  )
  const swung = Math.abs(((((turned - heading) * 180) / Math.PI + 540) % 360) - 180)
  expect(swung, 'degrees the pig turned to face the target').toBeGreaterThan(20)
})
