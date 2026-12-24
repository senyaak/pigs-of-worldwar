// PHASE 002 (app) — THE MEDICINE BALL BURSTS AS ROW 4: A SLOW BLUE-VIOLET RING, AND NO CLOUD.
//
// The ball's destructor spawns effect 0x60, which reads parameter row 4: one ring
// in (4,2,10), born 100 over the burst and growing 75 a frame for a hundred frames,
// and twenty blue motes — no cloud and no fireball (exe: effects/rows.md, § Row 4,
// the row at 0x4D6424; weapons/medic.md, 0x4331D1). The row is pinned in
// unit/healBurst.spec.ts; a debug read says what the view thinks and the canvas says
// what was laid down (docs/testing.md), so here a ball is thrown on the proving
// ground, the battle is frozen once its ring is a few hundred units out, and the
// canvas is read — from under the ring with the map out of the picture, the one side
// of it that is drawn, and from over it, where it shows nothing (exe: effects/ring.md
// § Only one side of it is drawn, _d3d.dll 0x10006404).
//
// Frozen, nothing else moves. The row's motes are light as the ring is, and by then lie
// over the whole band and saturate most of it, so they are out of both looks: the same
// look drawn with the ring alone and with no effect differs by the ring and nothing else.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { debugState, holding, press, release, swapMap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { HEAL_EFFECT } from '../../src/lib/game/effects'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface RingLook {
  eye: Spot
  at: Spot
  /** Pixels in the middle of the ring's band, one per step round it. */
  band: Pixel[]
  /** The ring's own colour and radius, as the engine has them. */
  colour: Rgb
  radius: number
  /** Cloud sprites up anywhere in the battle. */
  sprites: number
}

const MEDICINE_BALL = 33

/** Far enough along x that the thrower's own body stands out of the picture. */
const CLEAR_OF_BALL = 3000

/** The radius to freeze on: seven of the ring's frames past its first, 20 + 75 × 7
 * (exe: effects/rows.md, § Row 4). By then its fade, `c × 400 / (age + 1)`, still
 * lights every channel of (4,2,10): at an age of 7 it asks for (200,100,500) and is
 * drawn (200,101,244), the green one up from what the blue spills into it
 * (lib/game/effects.ts, `ringColour`). And the band is wide enough to sample round. */
const FREEZE_RADIUS = 20 + 75 * 7

/** The ring is LIGHT, added to whatever is under it (three/ringMesh.ts), so a few
 * levels on every channel is the band (e2e/002/landing-dust.spec.ts). */
const MEANS_LIT = 5

/** Spots of the 64 that must show the band. The ball's own model hides part of it. The
 * motes are light and hide nothing; they are out of the look. */
const BAND_FLOOR = 8

/** How full the gauge is, 0 when nothing is charging (lib/game/gauge.ts). */
const charging = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const charge = pow.debug.charging()
    return charge === null ? 0 : charge
  })

const lobs = (page: Page): Promise<{ x: number; z: number }[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades()
  })

/** Wait in the page for row 4's ring to grow to the radius, and freeze the battle
 * on that frame. Polling from the test would miss the step. */
const freezeOnTheRing = (page: Page, colour: Rgb, radius: number): Promise<void> =>
  page.evaluate(
    ({ colour, radius }) =>
      new Promise<void>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 20_000
        const sample = (): void => {
          const ours = debug
            .ringsAt()
            .filter((one) => one.colour.every((c, i) => c === colour[i]) && one.radius >= radius)
          if (ours.length > 0) {
            battle.pause(true)
            resolve()
          } else if (performance.now() >= deadline) {
            reject(new Error('the ball burst and threw no ring of its row'))
          } else {
            requestAnimationFrame(sample)
          }
        }
        requestAnimationFrame(sample)
      }),
    { colour, radius }
  )

/** How far off the ring's plane the eye stands, +y up. */
enum Height {
  Over = 1200,
  Under = -1200
}

/** Where the frozen ring is on the canvas, from over it or under it and to one side. */
const lookAtTheRing = (page: Page, colour: Rgb, up: Height): Promise<RingLook> =>
  page.evaluate(
    ({ colour, up }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const rings = debug.ringsAt().filter((one) => one.colour.every((c, i) => c === colour[i]))
      if (rings.length !== 1) throw new Error(`frozen on row 4's ring, and ${rings.length} are up`)
      const [ring] = rings
      // World space, as the camera stands in it: the battle's root is a half turn
      // about x, so y and z negate (docs/facts/space-and-scale.md).
      const at = { x: ring.x, y: -ring.y, z: -ring.z }
      const eye = { x: at.x - 1200, y: at.y + up, z: at.z }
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
      return { eye, at, band, colour: ring.colour, radius: ring.radius, sprites: debug.fireball().length }
    },
    { colour, up }
  )

/** The same look over the same frozen world, drawn with the ring alone and with no
 * effect at all, with no frame between the two, and with the map — ground, water and
 * sky — out of both. */
const withAndWithout = (page: Page, look: RingLook, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      debug.paintMap(false)
      // The ball's trail, its count and a hurt pig's smoke out of every draw: a square in front of one of them cuts it (exe:
      // effects/particle-sprite.md § What a square hides).
      debug.paintTrails(false)
      debug.paintMarks(false)
      debug.paintHurtSmoke(false)
      debug.paintRings()
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintEffects(true)
      debug.paintHurtSmoke(true)
      debug.paintMarks(true)
      debug.paintTrails(true)
      debug.paintMap(true)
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

test('R1: a medicine ball bursts as a blue-violet ring on the canvas, and no cloud', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  expect(
    await page.evaluate(
      (skill) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(skill),
      MEDICINE_BALL
    )
  ).toBe(true)
  await expect.poll(() => holding(page)).toBe(MEDICINE_BALL)
  await weaponOut(page)
  // A third of the gauge: out of the thrower's reach (e2e/002/grenade-model.spec.ts).
  await press(page, 'fire')
  try {
    await expect.poll(() => charging(page), { timeout: 4000 }).toBeGreaterThan(0.3)
  } finally {
    await release(page, 'fire')
  }
  await expect.poll(async () => (await lobs(page)).length, { message: 'the ball to leave the hand' }).toBe(1)
  const { x, z, heading } = await debugState(page)
  await warp(page, x - CLEAR_OF_BALL, z, heading)

  // exe: effects/rows.md, § Row 4 — F's colour (4,2,10), the only ring of the row.
  const colour: Rgb = [4, 2, 10]
  expect(HEAL_EFFECT.rings.map((one) => one.colour)).toEqual([colour])
  await freezeOnTheRing(page, colour, FREEZE_RADIUS)
  try {
    const look = await lookAtTheRing(page, colour, Height.Under)
    expect(look.colour).toEqual(colour)
    expect(look.radius).toBeGreaterThanOrEqual(FREEZE_RADIUS)

    // The ring is on the canvas.
    const band = await withAndWithout(page, look, look.band)
    const gains = band.lit.map((pixel, index) => pixel.map((c, k) => c - band.bare[index][k]))
    const lit = gains.filter((one) => one.every((channel) => channel >= MEANS_LIT))
    expect(lit.length, `the ring's band is not on the canvas: ${JSON.stringify(gains)}`).toBeGreaterThanOrEqual(
      BAND_FLOOR
    )

    // exe: effects/ring.md § Only one side of it is drawn — from over it there is none.
    const over = await lookAtTheRing(page, colour, Height.Over)
    const above = await withAndWithout(page, over, over.band)
    const seen = above.lit.filter((pixel, index) => pixel.every((c, k) => c - above.bare[index][k] >= MEANS_LIT))
    expect(seen.length, 'the ring from above').toBe(0)

    // exe: effects/rows.md, § Row 4 — no clouds: not one cloud sprite is up.
    expect(look.sprites, 'a cloud went up with the heal').toBe(0)
  } finally {
    await pause(page, false)
  }

  expect(app.errors()).toEqual([])
})
