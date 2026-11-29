// PHASE 002 (app) — TNT GOES OFF AS ROW 15: A WARM RING OVER THE CHARGE, AND NO RED.
//
// TNT's destructor arm spawns effect 0x59, which reads parameter row 15: a dim
// (5,2,0) cloud, grey smoke shot straight up, and three warm (15,13,7) rings stacked
// 100, 300 and 600 over the charge, four frames apart (exe: weapons/mines.md,
// 0x4340c6; effects/rows.md, § Row 15). A grenade's 0x54 is row 0, a red fireball
// with no ring in it at all. The row is pinned in unit/tntBurst.spec.ts; a debug read
// says what the view thinks and the canvas says what was laid down (docs/testing.md),
// so here a charge is planted on the proving ground, the battle is frozen on its
// first ring, and the canvas is read.
//
// Frozen, nothing else moves, and the same look drawn with the effects and without
// them differs by the effects and nothing else (e2e/002/landing-dust.spec.ts).

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { debugState, swapMap, tap, warp } from '../controller'
import { openBattle } from '../load'
import { TNT_EFFECT } from '../../src/lib/game/effects'
import { MODEL_SCALE } from '../../src/lib/game/scale'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface BurstLook {
  eye: Spot
  at: Spot
  /** Pixels in the middle of the first ring's band, one per step round it. */
  band: Pixel[]
  /** Pixels under every fireball sprite in the picture. */
  fire: Pixel[]
  /** The ring's own colour, as the engine has it. */
  colour: Rgb
  /** Fireball sprites the view reports in row 0's red (16,0,0). */
  redSprites: number
}

const TNT = 37

/** Far enough along x that the layer's own body stands out of the picture and out
 * of the charge's 2048 reach (e2e/000/proving-bench-mines.spec.ts, `CLEAR_OF_TNT`). */
const CLEAR_OF_TNT = 3000

/** The ring is LIGHT, added to whatever is under it (three/effects.ts), so a few
 * levels on every channel is the band (e2e/002/landing-dust.spec.ts). */
const MEANS_LIT = 5

/** Spots of the 64 that must show the band. The charge's own model and the smoke
 * rising out of its middle hide part of a ring this new. */
const BAND_FLOOR = 8

/** A spot that turned red: it gained this much red, and its red stands this much
 * over its green and its blue. Row 0's red cloud adds `cloudChannel(16)` = 100 of
 * red alone; row 15's (5,2,0) is laid over and stands under it
 * (e2e/002/bazooka-jets.spec.ts). */
const RED_GAIN = 20

const lobs = (page: Page): Promise<{ x: number; z: number }[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades()
  })

/** Wait in the page for the first of row 15's rings, and freeze the battle on that
 * frame. Polling from the test would miss a thing that lives ten frames. */
const freezeOnTheRing = (page: Page, colour: Rgb): Promise<void> =>
  page.evaluate(
    (colour) =>
      new Promise<void>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 20_000
        const sample = (): void => {
          const ours = debug.ringsAt().filter((one) => one.colour.every((c, i) => c === colour[i]))
          if (ours.length > 0) {
            battle.pause(true)
            resolve()
          } else if (performance.now() >= deadline) {
            reject(new Error('the charge went off and threw no ring of its row'))
          } else {
            requestAnimationFrame(sample)
          }
        }
        requestAnimationFrame(sample)
      }),
    colour
  )

/** Where the frozen ring and the fireball are on the canvas, from above and to one
 * side of the ring. */
const lookAtTheBurst = (page: Page, scale: number, colour: Rgb): Promise<BurstLook> =>
  page.evaluate(
    ({ scale, colour }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const rings = debug.ringsAt().filter((one) => one.colour.every((c, i) => c === colour[i]))
      if (rings.length !== 1) throw new Error(`frozen on row 15's first ring, and ${rings.length} are up`)
      const [ring] = rings
      // World space, as the camera stands in it: the battle's root is a half turn
      // about x, so y and z negate (docs/facts/space-and-scale.md).
      const at = { x: ring.x, y: -ring.y, z: -ring.z }
      const eye = { x: at.x - 400, y: at.y + 400, z: at.z }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const pixelOf = (point: number[]): Pixel | null => {
        const clip = through(projection, through(view, point))
        if (clip[3] <= 0) return null
        const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
        const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        if (x < 0 || y < 0 || x >= width || y >= height) return null
        return [x, y]
      }
      // The band's vertices, three/effects.ts `shape`: game space, in the XZ plane
      // at the ring's own (lifted) y.
      const middle = (ring.radius - ring.width / 2) * scale
      const band = Array.from({ length: 64 }, (_, step) => {
        const angle = (step / 64) * 2 * Math.PI
        return pixelOf([ring.x + Math.cos(angle) * middle, -ring.y, -(ring.z + Math.sin(angle) * middle), 1])
      }).filter((one): one is Pixel => one !== null)
      const sprites = debug.fireball()
      const fire = sprites
        .map((one) => pixelOf([one.x, one.y, one.z, 1]))
        .filter((one): one is Pixel => one !== null)
      return {
        eye,
        at,
        band,
        fire,
        colour: ring.colour,
        // exe: effects/rows.md, row 0 — the grenade's red cloud is (16,0,0).
        redSprites: sprites.filter((one) => one.colour[0] === 16 && one.colour[1] === 0).length
      }
    },
    { scale, colour }
  )

/** The same look over the same frozen world, drawn with the effects and without,
 * with no frame between the two. */
const withAndWithout = (page: Page, look: BurstLook, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      debug.paintEffects(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      return { lit, bare }
    },
    { eye: look.eye, at: look.at, spots }
  )

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('TNT goes off with a warm ring over the charge, and no red fireball', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  expect(
    await page.evaluate((skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill), TNT)
  ).toBe(true)
  // The press does nothing while the weapon is still coming out, and a second press
  // once the charge is down is refused, so this is a press until it lands
  // (e2e/002/fuse.spec.ts).
  await expect
    .poll(
      async () => {
        await tap(page, 'fire')
        return (await lobs(page)).length
      },
      { timeout: 10_000, message: 'the charge to go down' }
    )
    .toBe(1)
  const { x, z, heading } = await debugState(page)
  await warp(page, x - CLEAR_OF_TNT, z, heading)

  // exe: effects/rows.md, § Row 15 — F, G and H are all (15,13,7).
  const colour: Rgb = [15, 13, 7]
  expect(TNT_EFFECT.rings.map((one) => one.colour)).toEqual([colour, colour, colour])
  await freezeOnTheRing(page, colour)
  const look = await lookAtTheBurst(page, MODEL_SCALE, colour)
  expect(look.colour).toEqual(colour)

  // The ring is on the canvas: a grenade's row 0 has none to draw.
  const band = await withAndWithout(page, look, look.band)
  const gains = band.lit.map((pixel, index) => pixel.map((c, k) => c - band.bare[index][k]))
  const lit = gains.filter((one) => one.every((channel) => channel >= MEANS_LIT))
  expect(lit.length, `the ring's band is not on the canvas: ${JSON.stringify(gains)}`).toBeGreaterThanOrEqual(BAND_FLOOR)

  // …and its fireball is not the grenade's red, in the view or in the picture.
  expect(look.fire.length, 'the cloud is in the picture').toBeGreaterThan(0)
  expect(look.redSprites, 'a red fireball sprite went up').toBe(0)
  const fire = await withAndWithout(page, look, look.fire)
  const red = fire.lit.filter(([r, g, b], index) => {
    return r - fire.bare[index][0] >= RED_GAIN && r >= g + RED_GAIN && r >= b + RED_GAIN
  })
  expect(red.length, `spots under the cloud gained red: ${JSON.stringify(red)}`).toBe(0)
  await pause(page, false)

  expect(app.errors()).toEqual([])
})
