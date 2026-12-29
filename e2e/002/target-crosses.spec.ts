// PHASE 002 (app) — THE TARGETING VIEW HAS AN X FOR EACH PIG, AND NO PIG (#1381).
//
// `[exe]` `weapons/targeting.md` § The flag over each pig, in the disasm repo: while the
// camera is in mode 9 no pig is drawn and none casts a shadow; at the feet of each stands
// `cross.tim` out of `FLAGTIMS.MAD`, 22 pixels a side however high the camera, in its skin's
// colour, over whatever is there. Who has one, the colours, the size and the order are pinned
// in unit/targetCross.spec.ts.
//
// A PAINT check (docs/testing.md): the pixels about the place each pig's feet are at, read
// off the canvas with the crosses and without, over one frozen frame.

import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap, weaponOut } from '../controller'
import { fightLard } from '../lardBattle'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { FRAME_MS, advance, advanceUntil, holdClock } from '../heldClock'
import { openTargetView } from '../targetView'
import { EXE_FRAME_MS, drawnOutOf } from '../view'
import { parsePog } from '../../src/lib/formats/pog'
import { HIDDEN_CLASSES } from '../../src/lib/game/scanner'
import { CROSS_SIDE, crossColour } from '../../src/lib/game/targetCross'

type Rgb = [number, number, number]

/** A shipped map with two sides on it. */
const MAP = 'LIBERATE'

/** The patch read about a cross: its 22 pixels and three more on every side. */
const REACH = CROSS_SIDE / 2 + 3

/** The flight up is over by then (exe: weapons/fire/targeting-camera.md, § Where it
 * settles: frame 15). */
const FLIGHT_MS = 20 * EXE_FRAME_MS

/** How far a channel may move and be the same thing drawn: two draws of one frozen frame
 * differ in a few pixels of the picture, by 9 at most (measured over a hundred). */
const SAME = 16

interface CrossPatch {
  pig: number
  colour: readonly [number, number, number]
  /** The pixels the cross changed, from the pixel its middle is in. */
  mask: string[]
  /** …and what they are with it. */
  pixels: Rgb[]
}

/** Every cross that is whole in the picture, clear of any other, as painted now. */
const crossesPainted = (page: Page): Promise<CrossPatch[]> =>
  page.evaluate(({ reach, same }) => {
    const debug = window.pow!.debug!
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { view, projection, width, height } = debug.lensFrom(eye, at)
    const times = (m: number[], [x, y, z]: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * x + m[row + 4] * y + m[row + 8] * z + m[row + 12])
    const placed = debug.crosses().map((cross) => {
      const seen = times(view, [cross.x, cross.y, cross.z])
      const [x, y, , w] = times(projection, seen)
      return {
        ...cross,
        ahead: w > 0,
        across: Math.trunc(((x / w + 1) / 2) * width),
        down: Math.trunc(((1 - y / w) / 2) * height)
      }
    })
    const clear = placed.filter(
      (one) =>
        one.ahead &&
        one.across >= reach && one.across < width - reach && one.down >= reach && one.down < height - reach &&
        placed.every((other) => other === one || Math.max(Math.abs(other.across - one.across), Math.abs(other.down - one.down)) > 2 * reach)
    )
    const offsets: [number, number][] = []
    for (let down = -reach; down < reach; down++) for (let across = -reach; across < reach; across++) offsets.push([across, down])
    const spots = clear.flatMap((one) => offsets.map(([x, y]): [number, number] => [one.across + x, one.down + y]))
    const shown = debug.pixelsFrom(eye, at, spots)
    debug.paintCrosses(false)
    const without = debug.pixelsFrom(eye, at, spots)
    debug.paintCrosses(true)
    return clear.map((one, nth) => {
      const from = nth * offsets.length
      const changed = offsets
        .map((offset, k) => ({ offset, now: shown[from + k], was: without[from + k] }))
        .filter(({ now, was }) => now.some((channel, k) => Math.abs(channel - was[k]) > same))
      return { pig: one.pig, colour: one.colour, mask: changed.map(({ offset }) => offset.join()), pixels: changed.map(({ now }) => now) }
    })
  }, { reach: REACH, same: SAME })

/** The box about what a cross changed, from its middle's pixel. */
const extent = ({ mask }: CrossPatch): { left: number; right: number; top: number; bottom: number } => {
  const across = mask.map((one) => Number(one.split(',')[0]))
  const down = mask.map((one) => Number(one.split(',')[1]))
  return { left: Math.min(...across), right: Math.max(...across), top: Math.min(...down), bottom: Math.max(...down) }
}

/** An X: the middle and the arms painted, the four notches between them not. */
const holdsAnX = (patch: CrossPatch): void => {
  const { mask } = patch
  const say = `pig ${patch.pig}: ${JSON.stringify(extent(patch))}, ${mask.length} pixels`
  for (const arm of ['0,0', '-7,-7', '6,-7', '-7,6', '6,6']) expect(mask, `${say}: the arm at ${arm}`).toContain(arm)
  for (const notch of ['0,-10', '0,9', '-10,0', '9,0']) expect(mask, `${say}: the notch at ${notch}`).not.toContain(notch)
  // exe: 0x440BC8, 0x440BCE; _d3d.dll 0x1000F1DA..0x1000F218 — 22 pixels, 11 to either side.
  const { left, right, top, bottom } = extent(patch)
  expect(Math.min(left, top), say).toBeGreaterThanOrEqual(-CROSS_SIDE / 2)
  expect(Math.max(right, bottom), say).toBeLessThan(CROSS_SIDE / 2)
  expect(Math.min(right - left, bottom - top) + 1, say).toBeGreaterThanOrEqual(CROSS_SIDE - 4)
}

/** The painted pixels are greys of the picture times `colour`, from near black to nearly the
 * whole of it. All but the rim: the picture is smoothed as it is shrunk, and its outermost
 * pixels let the ground through. */
const wears = ({ pig, pixels }: CrossPatch, colour: readonly [number, number, number]): void => {
  const most = Math.max(...colour)
  const greyOf = (pixel: Rgb): number => pixel[colour.indexOf(most)] / most
  const solid = pixels.filter((pixel) => pixel.every((channel, at) => Math.abs(channel - colour[at] * greyOf(pixel)) <= 2))
  expect(solid.length / pixels.length, `pig ${pig}: ${solid.length} of ${pixels.length} in ${colour}`).toBeGreaterThan(0.5)
  const greys = solid.map(greyOf)
  // exe: MODULATE — the white takes the colour, the edge stays black.
  expect(Math.max(...greys), `pig ${pig}: its lightest`).toBeGreaterThan(0.85)
  expect(Math.min(...greys), `pig ${pig}: its edge`).toBeLessThan(0.15)
}

/** How many pixels of the whole picture change as every pig is put on it, or taken off. */
const pigsPaint = (page: Page, on: boolean): Promise<number> =>
  page.evaluate(
    ({ on, same }) => {
      const debug = window.pow!.debug!
      const eye = debug.camera()
      const facing = debug.facing()
      const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) spots.push([x, y])
      debug.paintCrosses(false)
      const before = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(on)
      const after = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(false)
      debug.paintCrosses(true)
      return after.filter((one, k) => one.some((channel, at) => Math.abs(channel - before[k][at]) > same)).length
    },
    { on, same: SAME }
  )

/** Stand up to two of the other side's pigs on the field by the pig on turn, where the view
 * will have them, and say who: its scouts, snipers and spies have no cross. */
const enemiesNear = (page: Page): Promise<number[]> =>
  page.evaluate((classes) => {
    const debug = window.pow!.debug!
    const { x, z } = debug.currentPig()
    // Toward the middle of the map, so on it.
    const far = Math.hypot(x, z)
    const [ahead, aside] = [{ x: -x / far, z: -z / far }, { x: -z / far, z: x / far }]
    const drawn = new Set(debug.faces().map((one) => one.id))
    const pigs = debug.squads()[1].pigs.filter((pig) => drawn.has(pig.id) && !classes.includes(pig.pigClass)).slice(0, 2)
    pigs.forEach((pig, k) => debug.standPig(pig.id, x + 2500 * ahead.x + (k * 2 - 1) * 1200 * aside.x, z + 2500 * ahead.z + (k * 2 - 1) * 1200 * aside.z))
    return pigs.map((pig) => pig.id)
  }, [...HIDDEN_CLASSES])

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('every pig is an X in its skin\'s colour, as big at any height, over whatever stands there', async ({ app }) => {
  const { page } = app
  await openBattle(page, MAP)
  await holdClock(page)
  const nations = await page.evaluate(
    () => window.pow!.debug!.squads().flatMap((side) => side.pigs.map((pig) => [pig.id, pig.wears ?? side.nation] as const))
  )
  const nationOf = new Map(nations)
  // Before the view there is none.
  expect(await page.evaluate(() => window.pow!.debug!.crosses())).toEqual([])

  const enemies = await enemiesNear(page)
  expect(enemies.length, 'enemies stood by').toBeGreaterThanOrEqual(1)
  await openTargetView(page)
  // exe: 0x440B2B, 0x493C6C — on the flight up already: the first frame with one clear of
  // the picture's edge and of the others.
  let low = await crossesPainted(page)
  for (let frame = 0; low.length === 0 && frame * FRAME_MS < FLIGHT_MS; frame++) {
    await advance(page, FRAME_MS)
    low = await crossesPainted(page)
  }
  expect(low.length, 'crosses painted on the flight up').toBeGreaterThanOrEqual(1)
  for (const patch of low) holdsAnX(patch)
  const lowAt = await page.evaluate(() => window.pow!.debug!.camera().y)
  await advance(page, FLIGHT_MS)
  const highAt = await page.evaluate(() => window.pow!.debug!.camera().y)
  expect(highAt, 'the camera is up').toBeGreaterThan(lowAt + 3000)

  // THE CROSSES, of two skins, each a 22-pixel X in its own colour, once the blinking one of
  // the pig on turn is up.
  let painted = await crossesPainted(page)
  await advanceUntil(page, 'crosses of two skins', async () => {
    painted = await crossesPainted(page)
    return new Set(painted.map((one) => one.colour.join())).size >= 2
  })
  // The last reading left them off the canvas until the next frame.
  await advance(page, FRAME_MS)
  await page.screenshot({ path: test.info().outputPath('views-target-crosses.png') })
  for (const patch of painted) {
    const nation = nationOf.get(patch.pig)
    if (nation === undefined) throw new Error(`pig ${patch.pig} is of no side`)
    holdsAnX(patch)
    wears(patch, crossColour(nation))
  }
  // …the same size at both heights: a pig in both is the same X.
  const again = painted.filter((one) => low.some((other) => other.pig === one.pig))
  expect(again.length).toBeGreaterThanOrEqual(1)
  // The rim is told from the ground by its colour, so a pixel of it may be missed on either.
  for (const one of again) {
    const [then, now] = [extent(low.find((other) => other.pig === one.pig)!), extent(one)]
    for (const edge of ['left', 'right', 'top', 'bottom'] as const) {
      expect(Math.abs(then[edge] - now[edge]), `pig ${one.pig}, ${edge}: ${then[edge]}, ${now[edge]}`).toBeLessThanOrEqual(1)
    }
  }

  // NO PIG and no shadow of one (exe: 0x440C23, 0x440E23, before the shadow's 0x440D42).
  expect(await pigsPaint(page, false), 'nothing of a pig on the canvas').toBe(0)
  expect(await pigsPaint(page, true), 'a pig put back does show').toBeGreaterThan(20)
  const casting = (): Promise<string[]> =>
    page.evaluate(() => window.pow!.debug!.shadows().map((one) => one.of).filter((of) => of.startsWith('pig:')))
  expect(await casting()).toEqual([])

  // NOTHING HIDES ONE (_d3d.dll 0x1000F3C7..0x1000F401): a building hung between a pig and
  // the lens covers the pig's place, whatever tree it stood under, and its X is over it.
  const first = painted.find((one) => enemies.includes(one.pig))
  if (first === undefined) throw new Error('no cross of the pigs stood by, which do not blink')
  const shelter = parsePog(readFileSync(join(GAME_DIR, 'Maps', `${MAP}.POG`))).find((one) => one.name.toUpperCase() === 'SHELTER')
  if (shelter === undefined) throw new Error(`no shelter on ${MAP}`)
  const covered = await page.evaluate(({ id, house, reach, same }) => {
    const debug = window.pow!.debug!
    const cross = debug.crosses().find((one) => one.pig === id)!
    const eye = debug.camera()
    const facing = debug.facing()
    const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
    const { view, projection, width, height } = debug.lensFrom(eye, at)
    const times = (m: number[], [x, y, z]: number[]): number[] =>
      [0, 1, 2, 3].map((row) => m[row] * x + m[row + 4] * y + m[row + 8] * z + m[row + 12])
    const [x, y, , w] = times(projection, times(view, [cross.x, cross.y, cross.z]))
    const [left, top] = [Math.trunc(((x / w + 1) / 2) * width) - reach, Math.trunc(((1 - y / w) / 2) * height) - reach]
    const patch = Array.from({ length: (2 * reach) ** 2 }, (_, k): [number, number] => [left + (k % (2 * reach)), top + Math.floor(k / (2 * reach))])
    const read = (): number[][] => {
      debug.paintCrosses(false)
      const pixels = debug.pixelsFrom(eye, at, patch)
      debug.paintCrosses(true)
      return pixels
    }
    const bare = read()
    // Game space.
    debug.placeProp(house, { x: (cross.x + eye.x) / 2, y: -(cross.y + eye.y) / 2, z: -(cross.z + eye.z) / 2 })
    const roofed = read()
    return roofed.filter((pixel, k) => pixel.some((channel, n) => Math.abs(channel - bare[k][n]) > same)).length / patch.length
  }, { id: first.pig, house: shelter.id, reach: REACH, same: SAME })
  expect(covered, 'the building is over the pig').toBeGreaterThan(0.6)
  const over = (await crossesPainted(page)).find((one) => one.pig === first.pig)
  if (over === undefined) throw new Error('the cross under the building is gone')
  holdsAnX(over)
  wears(over, first.colour)

  expect(app.errors()).toEqual([])
})

test('the pig on turn\'s X is up for 0.64 s and down for 0.64 s, and the pigs come back with the camera', async ({ app }) => {
  const { page } = app
  await openBattle(page, MAP)
  await holdClock(page)
  await openTargetView(page)
  await advance(page, FLIGHT_MS)
  // Every frame of three cycles: whether the acting pig's X is on the canvas.
  const acting = await page.evaluate(() => {
    const debug = window.pow!.debug!
    const at = debug.currentPig()
    const pigs = debug.squads().flatMap((side) => side.pigs)
    return pigs.find((pig) => Math.hypot(pig.x - at.x, pig.z - at.z) < 1)?.id ?? null
  })
  expect(acting, 'the pig on turn').not.toBeNull()
  const ups: boolean[] = []
  for (let frame = 0; frame * FRAME_MS < 3 * 1280; frame++) {
    const patch = (await crossesPainted(page)).find((one) => one.pig === acting)
    ups.push(patch !== undefined && patch.mask.length > 100)
    await advance(page, FRAME_MS)
  }
  // exe: 0x440B40 — runs of 64 hundredths, 38.4 frames.
  const runs = ups.map(Number).join('').match(/0+|1+/g)!.slice(1, -1)
  expect(runs.length, ups.map(Number).join('')).toBeGreaterThanOrEqual(4)
  for (const run of runs) expect(Math.abs(run.length * FRAME_MS - 640), run).toBeLessThanOrEqual(FRAME_MS)

  // FIRE places the target and closes the view (0x4938C0..0x493A47): the mode has changed.
  await weaponOut(page)
  await tap(page, 'fire')
  await drawnOutOf(page, 'target')
  expect(await page.evaluate(() => window.pow!.debug!.crosses())).toEqual([])
  expect(await pigsPaint(page, false), 'the pigs are on the canvas again').toBeGreaterThan(100)
  expect(app.errors()).toEqual([])
})

test('Team Lard\'s X is blue, read past the table\'s end', async ({ app }) => {
  test.setTimeout(150_000)
  const { page } = app
  await fightLard(page)
  const skin = await page.evaluate(() => {
    const side = window.pow!.debug!.squads()[1]
    return side.skin
  })
  expect(skin).toBe(6)
  await holdClock(page)
  const ids = await enemiesNear(page)
  await openTargetView(page)
  await advance(page, FLIGHT_MS)
  await page.screenshot({ path: test.info().outputPath('views-target-crosses-lard.png') })
  const lard = (await crossesPainted(page)).filter((one) => ids.includes(one.pig))
  expect(lard.length, 'Lard crosses on the canvas').toBe(2)
  for (const patch of lard) {
    holdsAnX(patch)
    // exe: 0x4C2E9C..0x4C2EA0.
    wears(patch, [0, 39, 211])
  }
  expect(app.errors()).toEqual([])
})
