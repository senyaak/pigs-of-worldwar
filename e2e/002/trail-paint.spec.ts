// PHASE 002 (app) — A TRAIL IS ON THE CANVAS (#807).
//
// The puffs behind a projectile are entries of the battle's list
// (unit/projectileEffects.spec.ts, unit/projectileEffectsBattle.spec.ts hold
// their numbers); this holds that they are laid down on the picture
// (docs/testing.md § A debug read is not a paint check).
//
// The debug surface lets a round go from no hand, over the pig's head. The
// battle is frozen with its trail up, and one look is drawn with the trails and
// without: what differs is the trail. Then the battle goes on until the trail
// has faded, and the same look shows none.
//
// The flame throwers' trail wears `ptp0`, added to the picture (#910; exe:
// weapons/fire/flame-trail.md § The two particle types, 0x489D9D): its frozen puffs are
// held to the sprite itself (e2e/puffLight.ts).

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, noWeather, puffArt, shareOffTheArt } from '../puffLight'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface Puff extends Spot {
  effect: number
  age: number
  width: number
  colour: Rgb
}

interface Debug {
  currentPig(): { x: number; z: number }
  looseRound(skill: number, at: Spot, aim: number): boolean
  trails(): Puff[]
  paintTrails(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly Pixel[]): Rgb[]
}

interface Pow {
  debug: Debug
  battle: { pause(wanted?: boolean): boolean }
}

/** A gun for each trail one carries, and the effect the exe hangs on its round:
 * exe: weapons/fire/constructor-other-switch.md § The update's once-only effect
 * map, 0x436D68 — kinds 46, 13, 18 and 23. No gun's round carries 0x17, the
 * airburst children's; one drawer lays out all five (three/trailArt.ts). */
const ROUNDS = [
  { name: '15 ROCKET', skill: 15, effect: 0x14 },
  { name: '7 RIFLE', skill: 7, effect: 0x15 },
  { name: '12 SHOTGUN', skill: 12, effect: 0x16 },
  { name: '14 FLAME THROWER', skill: 14, effect: 0x1b }
] as const

/** How high over the pig a round is let go, clear of the ground and of anything
 * standing on it. The engine's y is down. */
const HEIGHT = 4000
/** Puffs up when the battle is frozen: 0x16, which lays the fewest of these, two
 * or three a frame, has as many after two frames (exe: weapons/fire/round-trails.md). */
const FROZEN_COUNT = 4
/** How far a pixel must move for the trail to count as on it, summed over the
 * channels. The two draws are otherwise the same to the last bit. */
const MOVED = 15
/** Each puff is read on a grid this many a side, over its middle half. */
const GRID = 5
/** Pixels of the grids that must move. */
const SHOWN_FLOOR = 5

/** Of the held clock: a rocket crosses the whole map, 32768 at 300 a frame
 * (lib/game/projectile.ts), and its last puffs outlive it. */
const FADED_WITHIN = 10_000

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: Pow }).pow.battle.pause(wanted)
  }, wanted)

const trails = (page: Page): Promise<Puff[]> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.trails())

/** One look at the frozen puffs from the side, and the pixels over their
 * middles. */
const lookAt = (page: Page, puffs: Puff[]): Promise<{ eye: Spot; at: Spot; spots: Pixel[] }> =>
  page.evaluate(
    ({ puffs, grid }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const mean = (of: (one: Spot) => number): number => puffs.reduce((sum, one) => sum + of(one), 0) / puffs.length
      const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
      const reach = Math.max(...puffs.map((one) => Math.hypot(one.x - at.x, one.y - at.y, one.z - at.z)))
      const eye = { x: at.x + 2 * reach + 600, y: at.y + 200, z: at.z }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const toPixel = (point: number[]): Pixel => {
        const clip = through(projection, through(view, [...point, 1]))
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const spots = new Map<string, Pixel>()
      for (const one of puffs) {
        const centre = toPixel([one.x, one.y, one.z])
        const quarter = Math.abs(centre[1] - toPixel([one.x, one.y + one.width / 2, one.z])[1]) / 2
        for (let row = 0; row < grid; row++) {
          for (let col = 0; col < grid; col++) {
            const x = Math.round(centre[0] + ((col / (grid - 1)) * 2 - 1) * quarter)
            const y = Math.round(centre[1] + ((row / (grid - 1)) * 2 - 1) * quarter)
            if (x >= 0 && y >= 0 && x < width && y < height) spots.set(`${x},${y}`, [x, y])
          }
        }
      }
      return { eye, at, spots: [...spots.values()] }
    },
    { puffs, grid: GRID }
  )

/** How many of these pixels the trails light, with no frame between the two draws: a puff
 * adds light and takes none (exe: effects/particle-sprite.md, 0x489D9D). */
const changed = async (page: Page, { eye, at, spots }: { eye: Spot; at: Spot; spots: Pixel[] }): Promise<number> => {
  const { lit, bare } = await page.evaluate(
    ({ eye, at, spots }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      debug.paintTrails(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintTrails(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintTrails(true)
      return { lit, bare }
    },
    { eye, at, spots }
  )
  return lit.filter(
    (pixel, i) =>
      pixel.every((channel, c) => channel >= bare[i][c]) &&
      pixel.reduce((sum, channel, c) => sum + channel - bare[i][c], 0) >= MOVED
  ).length
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** Let the round go over the pig, with the clock held. */
const loose = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate(
    ({ skill, height }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const { x, z } = debug.currentPig()
      return debug.looseRound(skill, { x, y: -height, z }, 0)
    },
    { skill, height: HEIGHT }
  )

for (const { name, skill, effect } of ROUNDS) {
  test(`#807: the trail of ${name} is on the canvas, and goes when it has faded`, async ({ app }) => {
    test.setTimeout(90_000)
    const { page } = app
    await openBattle(page, 'CAMP')
    await noWeather(page)
    expect(await trails(page), 'no trail before a round').toEqual([])

    await holdClock(page)
    expect(await loose(page, skill)).toBe(true)
    await advanceUntil(page, `${FROZEN_COUNT} puffs of the trail up`, async () => (await trails(page)).filter((one) => one.width > 0).length >= FROZEN_COUNT)
    await pause(page, true)

    const up = await trails(page)
    expect([...new Set(up.map((one) => one.effect))]).toEqual([effect])
    const look = await lookAt(page, up.filter((one) => one.width > 0))
    const shown = await changed(page, look)
    console.log(`${name}: ${up.length} puffs, ${shown} of ${look.spots.length} pixels show them`)
    expect(shown, 'the trail is not on the canvas').toBeGreaterThanOrEqual(SHOWN_FLOOR)

    // The round goes on and out, and its last puffs after it.
    await pause(page, false)
    await advanceUntil(page, 'the trail faded', async () => (await trails(page)).length === 0, FADED_WITHIN)
    await pause(page, true)
    expect(await changed(page, look), 'a trail still on the canvas').toBe(0)
    await pause(page, false)
    await letClockGo(page)
    expect(app.errors()).toEqual([])
  })
}

/** exe: weapons/fire/flame-trail.md § The two particle types — brightness 0x16 of type
 * 0x1A and 0x20 of 0x1B (0x486FA2, 0x486FB5), both the grey 0x4210. */
const FIRE_BRIGHTNESS = [0x16, 0x20]
const GREY: Rgb = [16, 16, 16]
/** The trail is looked at once its oldest puffs have this age, half their life: 162
 * across (exe: § What the pass and the draw make of them). */
const GROWN = 45
/** Every pixel is read where the puffs should add this much to a channel. */
const LEAST = 12
/** A channel may be off by this many of 255, each puff rounded to a byte by the card,
 * and this share of them by more: where the flame itself hides a puff. */
const WITHIN = 6
const SHARE = 0.05

test('#910: the flame throwers\' trail wears ptp0, added to the picture', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'CAMP')
  await noWeather(page)
  await holdClock(page)
  expect(await loose(page, 14)).toBe(true)
  await advanceUntil(page, 'the trail half grown', async () => (await trails(page)).some((one) => one.age >= GROWN))
  await pause(page, true)

  const up = (await trails(page)).filter((one) => one.width > 0)
  expect([...new Set(up.map((one) => one.effect))]).toEqual([0x1b])
  // exe: 0x489CD7..0x489D90 — the fade is on the colour.
  for (const one of up) {
    expect(FIRE_BRIGHTNESS.map((brightness) => drawnColour(GREY, brightness, one.age))).toContainEqual(one.colour)
  }
  const mean = (of: (one: Spot) => number): number => up.reduce((sum, one) => sum + of(one), 0) / up.length
  const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
  // From over it: the ground is far behind and darker than the sky.
  const eye = { x: at.x, y: at.y + 900, z: at.z + 300 }
  await picture(page, eye, at, 'flame-trail.png')
  const art = puffArt(0)
  const worn = await shareOffTheArt(page, 'paintTrails', up.map((one) => ({ ...one, art })), { eye, at }, { step: 1, least: LEAST, within: WITHIN })
  console.log(`the flame throwers' trail: ${worn.said}`)
  expect(worn.share, `the trail is not ptp0: ${worn.said}`).toBeLessThanOrEqual(SHARE)

  await pause(page, false)
  await letClockGo(page)
  expect(app.errors()).toEqual([])
})
