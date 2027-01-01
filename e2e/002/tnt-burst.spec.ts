// PHASE 002 (app) — TNT GOES OFF AS ROW 15: A WARM RING OVER THE CHARGE, AND NO ORANGE.
//
// TNT's destructor arm spawns effect 0x59, which reads parameter row 15: a dim
// (5,2,0) cloud, grey smoke shot straight up, and three warm (15,13,7) rings stacked
// 100, 300 and 600 over the charge, four frames apart (exe: weapons/mines.md,
// 0x4340c6; effects/rows.md, § Row 15). A grenade's 0x54 is row 0, an orange
// fireball with no ring in it at all. The row is pinned in unit/tntBurst.spec.ts; a debug read
// says what the view thinks and the canvas says what was laid down (docs/testing.md),
// so here a charge is planted on the proving ground, the battle is frozen on its
// first ring, and the canvas is read.
//
// Frozen, nothing else moves, and the same look drawn with the effects and without
// them differs by the effects and nothing else (e2e/002/landing-dust.spec.ts). The
// ring is read from under it, the one side of it that is drawn (exe: effects/ring.md
// § Only one side of it is drawn, _d3d.dll 0x10006404), with the map out of the
// picture, and from over it, where it shows nothing; the fireball from over it. The
// ring is read against the burst's own SMOKE instead, drawn alone: that smoke stands
// in the ring's middle, and the remake lays it over the map where the exe adds it
// (effects/particle-sprite.md, § What it adds to the screen; #803), so against a bare
// map the two together are darker than snow, and the ring's light is in the sum.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { notOf, readable } from '../cloudLight'
import type { CloudRead } from '../cloudLight'
import { debugState, swapMap, tap, warp } from '../controller'
import { openBattle } from '../load'
import { TNT_EFFECT } from '../../src/lib/game/effects'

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
  /** Each fireball sprite's colour, as the view has it. */
  worn: Rgb[]
}

const TNT = 37

/** Far enough along x that the layer's own body stands out of the picture and out
 * of the charge's 2048 reach (e2e/000/proving-bench-mines.spec.ts, `CLEAR_OF_TNT`). */
const CLEAR_OF_TNT = 3000

/** The charge is laid this far back from the player's marker, whose crates stand inside a
 * TNT's reach: each that breaks throws row 0's orange cloud (docs/facts/proving-ground.md). */
const CLEAR_OF_THE_ROW = 3000

/** The ring is LIGHT, added to whatever is under it (three/ringMesh.ts), so a few
 * levels on every channel is the band (e2e/002/landing-dust.spec.ts). */
const MEANS_LIT = 5

/** Spots of the 64 that must show the band. The charge's own model and the smoke
 * rising out of its middle hide part of a ring this new. */
const BAND_FLOOR = 8

/** exe: effects/rows.md, § Row 15, A — the cloud's own colour. */
const DIM: Rgb = [5, 2, 0]

const lobs = (page: Page): Promise<{ x: number; z: number }[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades()
  })

/** Wait in the page for the first of row 15's rings to have a BAND, and freeze the
 * battle on that frame. Polling from the test would miss a thing that lives ten
 * frames. The row has it born with a radius and a width of 0 and growing 140 and 55
 * a frame (exe: effects/rows.md, § Row 15, 0x4D6A5E), and the frame it is born on
 * may be drawn before it has grown (effects/child-first-update.md): a point over the
 * charge, with nothing of it on the canvas yet. */
const freezeOnTheRing = (page: Page, colour: Rgb): Promise<void> =>
  page.evaluate(
    (colour) =>
      new Promise<void>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 20_000
        const sample = (): void => {
          const ours = debug.ringsAt().filter(
            (one) => one.width > 0 && one.colour.every((c, i) => c === colour[i])
          )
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

/** How far off the ring's plane the eye stands, +y up. */
enum Height {
  Over = 400,
  Under = -400
}

/** Where the frozen ring and the fireball are on the canvas, from over the ring or
 * under it and to one side. */
const lookAtTheBurst = (page: Page, colour: Rgb, up: Height): Promise<BurstLook> =>
  page.evaluate(
    ({ colour, up }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const rings = debug.ringsAt().filter((one) => one.colour.every((c, i) => c === colour[i]))
      if (rings.length !== 1) throw new Error(`frozen on row 15's first ring, and ${rings.length} are up`)
      const [ring] = rings
      // World space, as the camera stands in it: the battle's root is a half turn
      // about x, so y and z negate (docs/facts/space-and-scale.md).
      const at = { x: ring.x, y: -ring.y, z: -ring.z }
      const eye = { x: at.x - 400, y: at.y + up, z: at.z }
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
      // The band's vertices, three/ringMesh.ts `shapeRing`: game space, in the XZ plane
      // at the ring's own (lifted) y, the radius in world units as the exe has it.
      const middle = ring.radius - ring.width / 2
      const band = Array.from({ length: 64 }, (_, step) => {
        const angle = (step / 64) * 2 * Math.PI
        return pixelOf([ring.x + Math.cos(angle) * middle, -ring.y, -(ring.z + Math.sin(angle) * middle), 1])
      }).filter((one): one is Pixel => one !== null)
      const sprites = debug.fireball()
      const fire = sprites
        .map((one) => pixelOf([one.x, one.y, one.z, 1]))
        .filter((one): one is Pixel => one !== null)
      return { eye, at, band, fire, colour: ring.colour, worn: sprites.map((one) => one.colour) }
    },
    { colour, up }
  )

/** The same look over the same frozen world, drawn with the fireball alone of all the
 * effects and with none of them, with no frame between the two: a record in front of a
 * puff cuts it (exe: effects/particle-sprite.md § What a square hides). */
const withAndWithoutFire = (page: Page, look: BurstLook): Promise<CloudRead[]> =>
  page.evaluate(({ eye, at, fire }) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const { debug } = pow
    debug.paintPuffs([])
    debug.paintFireball(true)
    const lit = debug.pixelsFrom(eye, at, fire)
    debug.paintFireball(false)
    const bare = debug.pixelsFrom(eye, at, fire)
    debug.paintEffects(true)
    return lit.map((one, i) => ({ lit: one, bare: bare[i] }))
  }, look)

/** …and with all of them and with the burst puffs of these colours alone, the map —
 * ground, water and sky — out of both. */
const withAllAndSmoke = (
  page: Page,
  look: BurstLook,
  spots: Pixel[],
  smoke: Rgb[]
): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots, smoke }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      debug.paintMap(false)
      debug.paintEffects(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintPuffs(smoke)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      debug.paintMap(true)
      return { lit, bare }
    },
    { eye: look.eye, at: look.at, spots, smoke }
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

test('TNT goes off with a warm ring over the charge, and no orange fireball', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)
  const marker = await debugState(page)
  await warp(page, marker.x - CLEAR_OF_THE_ROW, marker.z, marker.heading)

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
  const look = await lookAtTheBurst(page, colour, Height.Over)
  const under = await lookAtTheBurst(page, colour, Height.Under)
  expect(under.colour).toEqual(colour)

  // The ring is on the canvas: a grenade's row 0 has none to draw.
  const { bursts } = TNT_EFFECT
  if (bursts === undefined) throw new Error('row 15 throws no smoke')
  const smoke = bursts.map((one) => one.colour)
  const band = await withAllAndSmoke(page, under, under.band, smoke)
  const gains = band.lit.map((pixel, index) => pixel.map((c, k) => c - band.bare[index][k]))
  const lit = gains.filter((one) => one.every((channel) => channel >= MEANS_LIT))
  expect(lit.length, `the ring's band is not on the canvas: ${JSON.stringify(gains)}`).toBeGreaterThanOrEqual(BAND_FLOOR)

  // exe: effects/ring.md § Only one side of it is drawn — from over it there is none.
  // The cloud's red and green are there, and it has no blue to add.
  const above = await withAllAndSmoke(page, look, look.band, smoke)
  const seen = above.lit.filter((pixel, index) => pixel.every((c, k) => c - above.bare[index][k] >= MEANS_LIT))
  expect(seen.length, 'the ring from above').toBe(0)

  // …and its fireball is not the grenade's orange, in the view or in the picture.
  expect(look.fire.length, 'the cloud is in the picture').toBeGreaterThan(0)
  expect(look.worn.filter((one) => one.some((c, k) => c !== DIM[k])), 'sprites of another colour').toEqual([])
  const fire = await withAndWithoutFire(page, look)
  const told = readable(fire).length
  console.log(`${told} spots of ${fire.length} under the cloud can be told, ${notOf(DIM, fire).length} are not its own colour`)
  expect(told, 'spots under the cloud that can be told').toBeGreaterThan(0)
  expect(notOf(DIM, fire), "spots under the cloud lit by another's colour").toEqual([])
  await pause(page, false)

  expect(app.errors()).toEqual([])
})
