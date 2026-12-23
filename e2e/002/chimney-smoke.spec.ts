// PHASE 002 (app) — THE CHIMNEY OF ROAD'S WINDMILL SMOKES, ON THE CANVAS (#928).
//
// `[exe]` `effects/chimney-smoke.md` in the disasm repo. Every number is
// unit/chimneySmoke.spec.ts's and unit/chimneys.spec.ts's. Here is what only the whole
// battle can show, on the shipped map: the puffs are over its chimney and go up and along
// from there, the picture has them, added to what is behind, and a paused battle holds them
// still.

import path from 'node:path'
import { existsSync } from 'node:fs'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { tap } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { picture } from '../picture'
import { loadMapObjects } from '../../src/main/assets'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface Puff extends Spot {
  age: number
  width: number
  colour: Rgb
}

interface SmokeDebug {
  chimneySmoke(): Puff[]
  paintChimneySmoke(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}
type Pow = { pow: { debug: SmokeDebug; battle: { paused(): boolean } } }

/** Two seconds: the oldest puffs of it have gone out by then, thirty-three frames of
 * 40 ms after they were laid (0x487189, `scale/frame-rate.md`). */
const TWO_SECONDS_MS = 2000

/** How far a pixel must move, summed over the channels, for a puff to count as on it. The
 * two draws are otherwise the same to the last bit. */
const MOVED = 15
/** How far the channels of the light added may differ, for the rounding of each blend. */
const OFF_GREY = 3
/** A channel at this or past it may have been cut short. */
const WHITE = 250

test.beforeAll(() => {
  expect(existsSync(PHASE_ENV), 'run e2e/000/foundation.spec.ts first').toBe(true)
})

const smoke = (page: Page): Promise<Puff[]> =>
  page.evaluate(() => (window as unknown as Pow).pow.debug.chimneySmoke())

/** The middle of each puff on the canvas from `eye`, drawn with the smoke and without it, no
 * frame between the two. */
const withAndWithout = (page: Page, eye: Spot, at: Spot, puffs: Puff[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, puffs }) => {
      const { debug } = (window as unknown as Pow).pow
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots = puffs.map(({ x, y, z }): [number, number] => {
        const clip = through(projection, through(view, [x, y, z, 1]))
        return [
          Math.round(((clip[0] / clip[3] + 1) / 2) * width),
          Math.round(((1 - clip[1] / clip[3]) / 2) * height)
        ]
      })
      debug.paintChimneySmoke(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintChimneySmoke(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintChimneySmoke(true)
      return { lit, bare }
    },
    { eye, at, puffs }
  )

test('ROAD: the windmill\'s chimney smokes, and stands still in a pause', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const { objects } = await loadMapObjects(path.join(GAME_DIR, 'Maps', 'ROAD.POG'))
  const chimney = objects.find(({ name }) => name === 'CHIM')
  if (chimney === undefined) throw new Error('ROAD places no chimney')
  // Half its box over its middle (exe: 0x48E0D7..0x48E175), world space, which is game
  // space half a turn about x away (docs/facts/space-and-scale.md).
  const mouth: Spot = { x: chimney.x, y: chimney.y + chimney.box.y / 2, z: -chimney.z }

  await openBattle(page, 'ROAD')
  await holdClock(page)
  await advance(page, TWO_SECONDS_MS)

  const puffs = await smoke(page)
  // exe: 0x48BB14 — with fewer than three up one is laid; laid every other frame and up for
  // thirty-three there are some sixteen.
  expect(puffs.length).toBeGreaterThan(6)
  // Every one is over the mouth and down the wind of it, at most 383 up and 785 along +z of
  // the game's ([measured] effects/chimney-smoke.py), and the shake's walk off that.
  const shaken = 60
  for (const one of puffs) {
    expect(Math.abs(one.x - mouth.x)).toBeLessThan(shaken)
    expect(one.y - mouth.y).toBeGreaterThan(0)
    expect(one.y - mouth.y).toBeLessThan(383 + shaken)
    expect(mouth.z - one.z).toBeGreaterThan(-shaken)
    expect(mouth.z - one.z).toBeLessThan(785 + shaken)
  }

  const at: Spot = { x: mouth.x, y: mouth.y + 200, z: mouth.z - 300 }
  // From well over it, with the ground behind and not the bright sky, and from so far that
  // the map's fog lies on what does take it (lib/game/sky.ts, mood 6).
  const eye: Spot = { x: at.x + 7000, y: at.y + 8000, z: at.z }
  await picture(page, eye, at, 'road-smoke.png')
  // The bright half of a puff's life: its light goes as its age comes.
  const fresh = puffs.filter(({ age }) => age < 50)
  const { lit, bare } = await withAndWithout(page, eye, at, fresh)
  const added = lit.map((pixel, i) => pixel.map((channel, c) => channel - bare[i][c]))
  // exe: flags 0x5A (0x489D9D) — added, so nothing under it goes darker.
  expect(Math.min(...added.flat()), 'the smoke darkened the picture').toBeGreaterThanOrEqual(0)
  for (const one of added) expect(one[0] + one[1] + one[2], 'a puff is not in the picture').toBeGreaterThanOrEqual(MOVED)
  // …and neutral grey: the tint has one value (0x294A), `ptp1`'s texels are neutral
  // ([measured] effects/particle-sprite.md § The puff textures) and no fog colours it
  // (§ No fog on it), where no channel has run into white.
  const whole = added.filter((_, i) => Math.max(...lit[i]) < WHITE)
  console.log(`${fresh.length} puffs, ${whole.length} short of white, added ${JSON.stringify(added)}`)
  expect(whole.length, 'the puffs are lost in white').toBeGreaterThan(2)
  for (const one of whole) expect(Math.max(...one) - Math.min(...one), 'the smoke is coloured').toBeLessThanOrEqual(OFF_GREY)

  // exe: 0x47FBB2..0x47FBD4 — a paused battle runs no world step.
  await tap(page, 'pause')
  expect(await page.evaluate(() => (window as unknown as Pow).pow.battle.paused())).toBe(true)
  const held = await smoke(page)
  await advance(page, 1000)
  expect(await smoke(page)).toEqual(held)
  await tap(page, 'pause')
  await advance(page, 200)
  expect(await smoke(page)).not.toEqual(held)
})
