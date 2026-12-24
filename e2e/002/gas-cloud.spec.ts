// PHASE 002 (app) — THE GAS CLOUDS ARE LIGHT ON THE CANVAS (#652): the poison's
// green, the freeze's cyan and the madness's red, ADDED to what is behind them.
//
// `effects/gas-cloud.md` § How a puff looks in the disasm repo: every puff is
// drawn additive (flags 0x5A, 0x489D9D), so it lightens and never darkens, and a
// channel its colour has none of is left alone. The puffs' count, shiver, width
// and fade are unit/gasCloud.spec.ts; a debug read says what the view thinks and
// the canvas says what was laid down (docs/testing.md), so this reads pixels.
//
// Each puff wears `ptp1` under the gas's colour (#910; exe: effects/gas-cloud.md
// § Particle type 0x20, 0x4870E3): the first cloud, frozen young, is held to the
// sprite itself (e2e/puffLight.ts).
//
// The battle is frozen with a stream of clouds up. Frozen, nothing else moves,
// and the same look drawn with the effects and without them differs by the
// clouds and by nothing else.

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { press, release, weaponOut } from '../controller'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, puffArt, shareOffTheArt } from '../puffLight'
import type { Spot } from '../puffLight'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Gas {
  name: string
  skill: number
  /** exe: effects/gas-cloud.md § Particle type 0x20, 0x487077..0x4870D2 — the
   * type's colour, five bits a channel. */
  colour: Rgb
}

const GASES: Gas[] = [
  { name: 'the POISON canister, green', skill: 26, colour: [2, 22, 0] },
  { name: 'the FREEZE canister, cyan', skill: 24, colour: [0, 15, 20] },
  { name: 'the MADNESS canister, red', skill: 25, colour: [22, 3, 0] }
]

/** The clouds are frozen once this many puffs are up: more than the seventeen
 * one cloud ever holds (exe: § One cloud, picture by picture), so a chain. */
const FROZEN_COUNT = 30
/** Pixels read, a grid this many a side over the middle of the clouds. */
const GRID = 9
/** How far from their middle the grid reaches, world units: well inside puffs
 * 390 across at the least on the tallest window the suite opens. */
const REACH = 150
/** How much the cloud's strongest channel must rise for a pixel to count as lit,
 * of 255. One young puff alone adds about a hundred. */
const LIT = 25
/** What reading a canvas back may be out by, one level of 255. */
const ROUNDING = 1
/** Of the 81 pixels, how many must show it. */
const LIT_FLOOR = 60

/** The first cloud is frozen as soon as it is up: six puffs, Init's five and the first
 * laid (exe: § One cloud, picture by picture). */
const FIRST_COUNT = 5
/** exe: 0x4870B1 — the type's brightness. */
const BRIGHTNESS = 15
/** The eye over the first cloud. */
const OVER: Spot = { x: 0, y: 1400, z: 700 }
/** Every this many pixels is read where the puffs should add this much to a channel. */
const STEP = 3
const LEAST = 12
/** A channel may be off by this many of 255, some ten puffs each rounded to a byte by
 * the card, and this share of them by more. */
const WITHIN = 4
const SHARE = 0.05

/** Wait for the first cloud, freeze it and say where its puffs are. */
const freezeTheFirst = (page: Page): Promise<(Spot & { colour: Rgb; age: number; width: number })[]> =>
  page.evaluate(
    (wanted) =>
      new Promise((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 15_000
        const sample = (): void => {
          if (debug.gasPuffs().length >= wanted) {
            battle.pause(true)
            resolve(debug.gasPuffs())
          } else if (performance.now() >= deadline) reject(new Error('no cloud after 15 s'))
          else requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }),
    FIRST_COUNT
  )

/** What the frozen look came to. */
interface Look {
  puffs: { colour: Rgb; age: number; width: number }[]
  height: number
  lit: Rgb[]
  bare: Rgb[]
}

/** Wait for the chain, freeze it, and read the same pixels with it and without. */
const lookAtTheClouds = (page: Page): Promise<Look> =>
  page.evaluate(
    ({ wanted, grid, reach }) =>
      new Promise<Look>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 15_000
        const sample = (): void => {
          const up = debug.gasPuffs().length
          if (up < wanted) {
            if (performance.now() >= deadline) {
              reject(new Error(`${up} puffs up after 15 s, live canisters ${debug.grenades().length}`))
              return
            }
            requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          const puffs = debug.gasPuffs()
          const mean = (of: (one: (typeof puffs)[number]) => number): number =>
            puffs.reduce((sum, one) => sum + of(one), 0) / puffs.length
          const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
          // Down on them, so the ground behind is one floor and nothing stands between.
          const eye = { x: at.x, y: at.y + 1400, z: at.z + 700 }
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const spots: [number, number][] = []
          for (let row = 0; row < grid; row++) {
            for (let col = 0; col < grid; col++) {
              const x = at.x + ((col / (grid - 1)) * 2 - 1) * reach
              const z = at.z + ((row / (grid - 1)) * 2 - 1) * reach
              const clip = through(projection, through(view, [x, at.y, z, 1]))
              spots.push([
                Math.floor(((clip[0] / clip[3] + 1) / 2) * width),
                Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
              ])
            }
          }
          // The canister's own trail, its count and a pig's breath too: a puff in front of them cuts them
          // (exe: effects/particle-sprite.md § What a square hides).
          debug.paintPigs(false)
          debug.paintMarks(false)
          debug.paintTrails(false)
          debug.paintHurtSmoke(false)
          debug.paintEffects(true)
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          debug.paintHurtSmoke(true)
          debug.paintTrails(true)
          debug.paintMarks(true)
          debug.paintPigs(true)
          battle.pause(false)
          resolve({ puffs: puffs.map(({ colour, age, width }) => ({ colour, age, width })), height, lit, bare })
        }
        requestAnimationFrame(sample)
      }),
    { wanted: FROZEN_COUNT, grid: GRID, reach: REACH }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

for (const { name, skill, colour } of GASES) {
  test(`R5 the clouds of ${name}, add light to the canvas and darken nothing`, async ({ app }) => {
    const { page } = app
    // A green field: dark enough that added light has room to show.
    await openBattle(page, 'LIBERATE')
    expect(await page.evaluate((s) => window.pow!.give!(s), skill)).toBe(true)
    await expect.poll(() => page.evaluate(() => window.pow!.debug!.holding())).toBe(skill)
    await weaponOut(page)
    // A bare tap drops it at the pig's feet; from frame 15 it streams.
    await press(page, 'fire')
    await release(page, 'fire')
    const first = await freezeTheFirst(page)
    const mean = (of: (one: Spot) => number): number => first.reduce((sum, one) => sum + of(one), 0) / first.length
    const at = { x: mean((one) => one.x), y: mean((one) => one.y), z: mean((one) => one.z) }
    const eye = { x: at.x + OVER.x, y: at.y + OVER.y, z: at.z + OVER.z }
    await picture(page, eye, at, 'gas.png')
    const art = puffArt(1)
    expect(art.name.toLowerCase()).toBe('ptp1.tim')
    const worn = await shareOffTheArt(
      page,
      'paintEffects',
      first.map((one) => ({ ...one, colour: drawnColour(one.colour, BRIGHTNESS, one.age), art })),
      { eye, at },
      // The cloud lies on the ground, which stands in front of a puff's lower half.
      { step: STEP, least: LEAST, within: WITHIN, upperOnly: true }
    )
    console.log(`${name}, its sprite: ${worn.said}`)
    expect(worn.share, `the gas is not ptp1: ${worn.said}`).toBeLessThanOrEqual(SHARE)
    await page.evaluate(() => window.pow!.battle!.pause(false))

    const look = await lookAtTheClouds(page)

    for (const one of look.puffs) {
      expect(one.colour).toEqual(colour)
      // exe: effects/gas-cloud.md § How a puff looks — 12.5·(40 + age) at
      // 640x480, 480 over the screen's height of it here.
      expect(one.width).toBeCloseTo((12.5 * (40 + one.age) * 480) / look.height, 6)
    }
    const strongest = colour.indexOf(Math.max(...colour))
    const rises = look.lit.map((pixel, i) => pixel.map((channel, c) => channel - look.bare[i][c]))
    const lit = rises.filter((rise) => rise[strongest] >= LIT).length
    console.log(
      `${name}: ${look.puffs.length} puffs, ${lit} of ${rises.length} pixels lit; bare ${look.bare[40]}, lit ${look.lit[40]}`
    )
    expect(lit, `pixels the clouds light: ${JSON.stringify(rises)}`).toBeGreaterThanOrEqual(LIT_FLOOR)
    // exe: 0x489D9D, flags 0x5A — dest + src: no channel falls, and one the
    // colour has nothing in stays what it was. A cloud laid over would pull the
    // ground's other channels toward nothing.
    for (const rise of rises) {
      rise.forEach((by, channel) => {
        expect(by, `channel ${channel} fell: ${rise}`).toBeGreaterThanOrEqual(-ROUNDING)
        if (colour[channel] === 0) expect(by, `channel ${channel} rose: ${rise}`).toBeLessThanOrEqual(ROUNDING)
      })
    }
  })
}
