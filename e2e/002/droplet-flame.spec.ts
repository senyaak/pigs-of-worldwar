// PHASE 002 (app) — A FIRE-RAIN DROPLET BURNS, AND THE FLAME IS ON THE CANVAS
// (#503).
//
// The droplet itself is drawn as nothing (exe: effects/fire-rain-flame.md,
// 0x4324F2); what is seen is effect 0x23, its flame: one puff of fire at birth,
// then two a frame at the droplet's centre, each swelling from nothing and
// fading over 3..12 frames, ADDED to the picture (exe: 0x48B0CF, 0x486FDC,
// flags 0x5A at 0x489D9D). The numbers are pinned in unit/dropletFlame.spec.ts;
// a debug read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so here a droplet is sown beside the pig and the canvas is
// read.
//
// The debug surface lets one go from no hand beside the pig, as a destructor
// does (lib/game/lobs.ts, `Lobs.drop`): 59 F-RAIN AIRSTRIKE sows them high over
// its target (e2e/002/air-strike.spec.ts) and 42 FIRE RAIN SHELL where it
// bursts (e2e/002/fire-rain-shell.spec.ts).
//
// The battle is frozen with the flame up. Frozen, nothing else moves, and the
// same look drawn with the flame and without it differs by the flame and by
// nothing else. Added, the flame can only brighten what is behind it.
//
// What each puff adds is `ptp0`, its texel times the puff's grey (#910; exe:
// effects/fire-rain-flame.md § Particle type 0x1C, 0x486FFD): the same frozen
// flame, looked at from over it, is held to the sprite itself (e2e/puffLight.ts).
//
// Then the fuse runs out (100..122 frames, exe: § Its end), the puffs live out,
// and the picture is the bare one again.

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { holdClock, letClockGo } from '../heldClock'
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

interface Particle extends Spot {
  age: number
  width: number
  colour: Rgb
}

interface Debug {
  currentPig(): { x: number; z: number }
  grenades(): { x: number; y: number; z: number; fuse: number }[]
  sowDroplet(x: number, z: number): number | null
  dropletFlame(): Particle[]
  paintDropletFlame(live: boolean): void
  paintPigs(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

interface Pow {
  debug: Debug
  battle: { pause(wanted?: boolean): boolean }
}

/** How far from the pig the droplet is sown, along x: clear of its body, so it
 * does not touch the pig (exe: 0x477DAD would throw it). */
const BESIDE = 450

/** The looks at the frozen flame, world space (Y up): from each side and from
 * over it, far enough out to take in puffs over a thousand across. */
const SIDES: [number, number, number][] = [
  [1500, 600, 0],
  [-1500, 600, 0],
  [0, 600, 1500],
  [0, 600, -1500],
  [200, 2000, 0]
]

/** Sown this little over the ground (three/battle/debugSurface.ts, 200), the
 * droplet is down well within this; the look is taken after it. */
const LANDED_MS = 1000
/** The flame is frozen once this many puffs are up: about a dozen are alive at
 * once while it burns (exe: effects/fire-rain-flame.md § Particle type 0x1C). */
const FROZEN_COUNT = 8
/** How far a pixel must move for the flame to count as on it, summed over the
 * channels. The two draws are otherwise the same to the last bit. */
const MOVED = 15
/** Each particle's square is read on a grid this many a side, over its middle
 * half, where `ptp0`'s strongest channel is 123 of 255 or more. */
const GRID = 5
/** Pixels of the grid that must move from the best side. */
const SHOWN_FLOOR = 8
/** How far the flame's middle may stand off the droplet, along the ground: its
 * puffs are laid on the droplet's centre and shaken up to 30 a frame for at most
 * twelve frames (exe: 0x48A6D6..0x48A735). */
const NEAR = 250

/** exe: 0x486FDC, 0x486FDE — type 0x1C's brightness, and its five-bit grey 0x4210. */
const BRIGHTNESS = 22
const GREY: Rgb = [16, 16, 16]
/** The eye over the flame, world space, for the sprite: so nearly straight down that
 * the ground is behind the whole of every puff. */
const OVER: Spot = { x: 0, y: 2200, z: 60 }
/** Every this many pixels is read where the puffs should add this much to a channel. */
const STEP = 4
const LEAST = 12
/** A channel may be off by this many of 255, a dozen puffs each rounded to a byte by
 * the card, and this share of them by more: an edge the canvas smooths. */
const WITHIN = 4
const SHARE = 0.02

/** Sow a droplet beside the pig, step the held clock while it comes down, and
 * freeze the battle on the frame its flame is up. */
const sowAndFreeze = (page: Page): Promise<void> =>
  page.evaluate(
    async ({ frozenCount, beside, landed }) => {
      const { debug, battle } = (window as unknown as { pow: Pow }).pow
      const { heldClock } = window
      if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
      const me = debug.currentPig()
      if (debug.sowDroplet(me.x + beside, me.z) === null) throw new Error('the droplet has no row')
      const burning = (): boolean => {
        const up = debug.dropletFlame().length
        if (debug.grenades().length === 0) throw new Error(`the droplet ended before the look, with ${up} puffs up`)
        return up >= frozenCount
      }
      await heldClock.advance(landed)
      await heldClock.until(`${frozenCount} puffs of the flame up`, burning, 15_000)
      battle.pause(true)
    },
    { frozenCount: FROZEN_COUNT, beside: BESIDE, landed: LANDED_MS }
  )

/** Where the frozen flame's particles are on the canvas, from one side: a grid
 * over the middle of each one's square, and the droplet's own centre last. */
const lookAtTheFlame = (
  page: Page,
  droplet: Spot,
  side: [number, number, number]
): Promise<{ eye: Spot; at: Spot; spots: Pixel[]; centre: number }> =>
  page.evaluate(
    ({ droplet, side, grid }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const shown = debug.dropletFlame().filter((one) => one.width > 0)
      if (shown.length === 0) throw new Error('the frozen flame has gone')
      const at = droplet
      const eye = { x: at.x + side[0], y: at.y + side[1], z: at.z + side[2] }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const toPixel = (point: number[]): [number, number] | null => {
        const clip = through(projection, through(view, [...point, 1]))
        if (clip[3] <= 0) return null
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const spots: Pixel[] = []
      const seen = new Set<string>()
      const add = (x: number, y: number): boolean => {
        const key = `${x},${y}`
        if (x < 0 || y < 0 || x >= width || y >= height || seen.has(key)) return false
        seen.add(key)
        spots.push([x, y])
        return true
      }
      for (const one of shown) {
        const centre = toPixel([one.x, one.y, one.z])
        const top = toPixel([one.x, one.y + one.width / 2, one.z])
        if (centre === null || top === null) continue
        // Over the middle half of the square: a quarter of its width either way.
        const reach = Math.abs(centre[1] - top[1]) / 2
        for (let row = 0; row < grid; row++) {
          for (let col = 0; col < grid; col++) {
            add(
              Math.round(centre[0] + ((col / (grid - 1)) * 2 - 1) * reach),
              Math.round(centre[1] + ((row / (grid - 1)) * 2 - 1) * reach)
            )
          }
        }
      }
      // The droplet's own centre, read on its own at the end of the list.
      const own = toPixel([droplet.x, droplet.y, droplet.z])
      if (own === null) throw new Error('the droplet is behind the look')
      const x = Math.round(own[0])
      const y = Math.round(own[1])
      if (!seen.has(`${x},${y}`)) add(x, y)
      return { eye, at, spots, centre: spots.findIndex(([px, py]) => px === x && py === y) }
    },
    { droplet, side, grid: GRID }
  )

/** The same look over the same frozen world, drawn with the flame and without,
 * with no frame between the two, and the pigs off the picture for both. */
const withAndWithout = (page: Page, eye: Spot, at: Spot, spots: Pixel[]): Promise<{ lit: Rgb[]; bare: Rgb[] }> =>
  page.evaluate(
    ({ eye, at, spots }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      debug.paintPigs(false)
      debug.paintDropletFlame(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintDropletFlame(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintDropletFlame(true)
      debug.paintPigs(true)
      return { lit, bare }
    },
    { eye, at, spots }
  )

const moved = (lit: Rgb, bare: Rgb): boolean =>
  Math.abs(lit[0] - bare[0]) + Math.abs(lit[1] - bare[1]) + Math.abs(lit[2] - bare[2]) >= MOVED

/** What reading a canvas back may be out by, one level of 255. */
const ROUNDING = 1

/** How far a pixel's worst channel fell: added, none does. */
const fell = (lit: Rgb, bare: Rgb): number => Math.max(...lit.map((channel, i) => bare[i] - channel))

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: Pow }).pow.battle.pause(wanted)
  }, wanted)

const puffsUp = (page: Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.dropletFlame().length)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1 a fire-rain droplet burns where it lies, on the canvas, and goes out with its fuse', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // CAMP, the training ground: one pig, on open ground.
  await openBattle(page, 'CAMP')
  await noWeather(page)
  expect(await puffsUp(page), 'no flame before a droplet').toBe(0)

  await holdClock(page)
  await sowAndFreeze(page)
  await letClockGo(page)

  // Where the droplet lies, world space (Y up): the root turns game space half a
  // turn about x (three/battle.ts), so y and z change sign.
  const [lying] = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.grenades())
  // It burns on the droplet's centre, 127 over the place the engine keeps: a
  // sphere of 128 (exe: 0x432232) seated the radius less one over the ground
  // (exe: 0x40ABFF..0x40AC2B; lib/game/lobFlight.ts).
  const droplet = { x: lying.x, y: -lying.y + 127, z: -lying.z }
  const flame = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.dropletFlame())
  const middle = {
    x: flame.reduce((s, one) => s + one.x, 0) / flame.length,
    z: flame.reduce((s, one) => s + one.z, 0) / flame.length
  }
  console.log(`droplet at ${JSON.stringify(droplet)}, ${flame.length} puffs, their middle ${JSON.stringify(middle)}`)
  expect(Math.hypot(middle.x - droplet.x, middle.z - droplet.z), 'the flame stands off the droplet').toBeLessThan(NEAR)
  // exe: flags 0x5A, the fade on the colour — every puff drawn whole, in the
  // grey of `22·(100 − age) >> 4` (unit/dropletFlame.spec.ts).
  for (const one of flame) expect(one.colour).toEqual(drawnColour(GREY, BRIGHTNESS, one.age))

  let best: { look: { eye: Spot; at: Spot; spots: Pixel[]; centre: number }; shown: number; centre: boolean } | null = null
  for (const side of SIDES) {
    const look = await lookAtTheFlame(page, droplet, side)
    const shot = await withAndWithout(page, look.eye, look.at, look.spots)
    const shown = shot.lit.filter((pixel, i) => moved(pixel, shot.bare[i])).length
    const darker = Math.max(...shot.lit.map((pixel, i) => fell(pixel, shot.bare[i])))
    const centre = look.centre >= 0 && moved(shot.lit[look.centre], shot.bare[look.centre])
    console.log(`from ${side}: ${look.spots.length} pixels over the puffs, ${shown} show the flame, ${darker} the furthest fall, centre ${centre}`)
    console.log(`  lit ${JSON.stringify(shot.lit.slice(0, 4))} bare ${JSON.stringify(shot.bare.slice(0, 4))}`)
    expect(darker, `from ${side}, the flame darkened the picture: it is added`).toBeLessThanOrEqual(ROUNDING)
    if (best === null || shown > best.shown) best = { look, shown, centre }
  }
  if (best === null) throw new Error('no look was taken')
  expect(best.shown, 'the flame is not on the canvas from any side').toBeGreaterThanOrEqual(SHOWN_FLOOR)
  expect(best.centre, 'the flame is not on the droplet').toBe(true)

  // exe: 0x486FFD — the puffs wear texture 0, `ptp0`, texel by texel.
  const over = { x: droplet.x + OVER.x, y: droplet.y + OVER.y, z: droplet.z + OVER.z }
  await picture(page, over, droplet, 'droplet-flame.png')
  const art = puffArt(0)
  expect(art.name.toLowerCase()).toBe('ptp0.tim')
  const worn = await shareOffTheArt(
    page,
    'paintDropletFlame',
    flame.map((one) => ({ ...one, art })),
    { eye: over, at: droplet },
    { step: STEP, least: LEAST, within: WITHIN }
  )
  console.log(`the flame's sprite: ${worn.said}`)
  expect(worn.share, `the flame is not ptp0: ${worn.said}`).toBeLessThanOrEqual(SHARE)

  // The fuse runs out, the droplet goes with nothing, the puffs live out, and
  // with them the picture.
  await pause(page, false)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.grenades().length), {
      timeout: 15_000,
      message: 'the droplet outlived its fuse'
    })
    .toBe(0)
  await expect.poll(() => puffsUp(page), { timeout: 5_000, message: 'the puffs outlived the droplet' }).toBe(0)
  await pause(page, true)
  const { look } = best
  const gone = await withAndWithout(page, look.eye, look.at, look.spots)
  expect(gone.lit, 'the flame has left the list and not the canvas').toEqual(gone.bare)
  await pause(page, false)

  expect(app.errors()).toEqual([])
})
