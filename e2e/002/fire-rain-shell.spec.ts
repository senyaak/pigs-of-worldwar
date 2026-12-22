// PHASE 002 (app) — 42 FIRE RAIN SHELL, fired from the BIG_GUN's seat: it
// leaves with L_ARTIL, goes off with E_1000P, and where it bursts eight
// droplets burn, their flame on the canvas (#82).
//
// `[exe]` `weapons/artillery.md` § The six shells and
// `weapons/fire/on-hit-body-switch.md` (the disasm repo): 42 is the gun's own
// shell, fired from its seat by the arm 0x47B456 with L_ARTIL (0x47B499); its
// destructor 0x434543 blasts as 0x4D with E_1000P (0x4345CD) and lets eight
// fire-rain droplets go, whose flame is effect 0x23
// (`effects/fire-rain-flame.md`). The numbers are pinned headless
// (unit/fireRainShell.spec.ts); the flame's own paint check, a droplet sown by
// hand, is e2e/002/droplet-flame.spec.ts. This is what the player sees: the
// frozen frame drawn with the flame and without it must differ over the
// droplets the shell let go (docs/testing.md § A debug read is not a paint
// check).

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, tap, warp } from '../controller'
import { chargeAndFire } from '../gauge'
import { openBattle } from '../load'
import { GAUGE_FLOOR, GAUGE_STEP } from '../../src/lib/game/gauge'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import type { MapObject } from '../../src/lib/formats/pog'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]
type Pixel = [number, number]

interface Spot {
  x: number
  y: number
  z: number
}

interface Debug {
  grenades(): Spot[]
  dropletFlame(): (Spot & { width: number })[]
  paintDropletFlame(live: boolean): void
  paintPigs(live: boolean): void
  sounds(): string[]
  shelter(): { inside: number | null; doorway: number | null; drawn: boolean }
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

interface Pow {
  debug: Debug
  battle: { pause(wanted?: boolean): boolean }
}

const FIRE_RAIN_SHELL = 42

/** The looks at the frozen flame, from its middle (world space, Y up): from
 * each side and from over it. */
const SIDES: [number, number, number][] = [
  [2500, 900, 0],
  [-2500, 900, 0],
  [0, 900, 2500],
  [0, 900, -2500],
  [300, 3500, 0]
]
/** How far a pixel must move for the flame to count as on it, summed over the
 * channels. The two draws are otherwise the same to the last bit. */
const MOVED = 15
/** Pixels that must move from the best side: eight droplets' puffs, many
 * times what one droplet's own spec asks (e2e/002/droplet-flame.spec.ts). */
const SHOWN_FLOOR = 16
/** The flame is frozen once this many puffs have grown: each droplet lays one
 * at its birth and two a frame after (exe: effects/fire-rain-flame.md,
 * 0x48912E, 0x48B0CF). */
const FROZEN_COUNT = 8

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.sounds())

const inside = (page: Page): Promise<number | null> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.shelter().inside)

const doorway = (page: Page): Promise<number | null> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.shelter().doorway)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: Pow }).pow.battle.pause(wanted)
  }, wanted)

/** The proving ground's BIG_GUN (lib/game/provingGround.ts). */
const bigGun = (): MapObject => {
  const found = provingGroundObjects().find((one) => one.name === 'BIG_GUN')
  if (!found) throw new Error('the proving ground places no BIG_GUN')
  return found
}

/** From the moment of the call, watch in the page for the shell's burst: once
 * eight or more lobs are up — its droplets — and their flame has grown puffs,
 * freeze the battle. */
const watchForTheRain = (page: Page): Promise<void> =>
  page.evaluate((frozenCount) => {
    const { debug, battle } = (window as unknown as { pow: Pow }).pow
    const w = window as unknown as { __rain?: Promise<string> }
    w.__rain = new Promise<string>((resolve) => {
      const deadline = performance.now() + 30_000
      const sample = (): void => {
        const lobs = debug.grenades().length
        // A puff swells from nothing (exe: effects/fire-rain-flame.md), so
        // only those already grown count.
        const puffs = debug.dropletFlame().filter((one) => one.width > 0).length
        if (lobs >= 8 && puffs >= frozenCount) {
          battle.pause(true)
          resolve(`raining: ${lobs} lobs, ${puffs} puffs`)
        } else if (performance.now() >= deadline) resolve(`no rain in thirty seconds: ${lobs} lobs, ${puffs} puffs`)
        else requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
  }, FROZEN_COUNT)

const rainOutcome = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const w = window as unknown as { __rain?: Promise<string> }
    if (!w.__rain) throw new Error('nobody is watching for the rain')
    return w.__rain
  })

/** From one side of the frozen flame's middle: a 3×3 grid over every shown
 * puff's middle, drawn with the flame and without it, the pigs off both. How
 * many of the pixels moved, of how many were looked at. */
const lookAtTheRain = (page: Page, side: [number, number, number]): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ side, movedBy }) => {
      const { debug } = (window as unknown as { pow: Pow }).pow
      const shown = debug.dropletFlame().filter((one) => one.width > 0)
      if (shown.length === 0) throw new Error('the frozen flame has gone')
      const at = {
        x: shown.reduce((s, one) => s + one.x, 0) / shown.length,
        y: shown.reduce((s, one) => s + one.y, 0) / shown.length,
        z: shown.reduce((s, one) => s + one.z, 0) / shown.length
      }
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
      for (const one of shown) {
        const centre = toPixel([one.x, one.y, one.z])
        const top = toPixel([one.x, one.y + one.width / 2, one.z])
        if (centre === null || top === null) continue
        const reach = Math.abs(centre[1] - top[1]) / 2
        for (let row = -1; row <= 1; row++) {
          for (let col = -1; col <= 1; col++) {
            const x = Math.round(centre[0] + col * reach)
            const y = Math.round(centre[1] + row * reach)
            const key = `${x},${y}`
            if (x < 0 || y < 0 || x >= width || y >= height || seen.has(key)) continue
            seen.add(key)
            spots.push([x, y])
          }
        }
      }
      debug.paintPigs(false)
      debug.paintDropletFlame(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintDropletFlame(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintDropletFlame(true)
      debug.paintPigs(true)
      let changed = 0
      for (let i = 0; i < spots.length; i++) {
        const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
        if (gap >= movedBy) changed++
      }
      return { spots: spots.length, changed }
    },
    { side, movedBy: MOVED }
  )

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('42 from the BIG_GUN: L_ARTIL, E_1000P, and eight droplets burning on the canvas', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, PROVING_GROUND)

  // Up against the gun's face, facing in: the door scan wants a pig outside
  // the 256 square round the middle to face it within 45° (exe:
  // objects/door-scan.md, 0x46CB09). Forward is (sin h, cos h).
  const gun = bigGun()
  const box = boxOf(gun)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(() => doorway(page), { timeout: 4000, message: 'the gun is not a doorway' }).toBe(gun.id)
  await tap(page, 'action')
  await expect.poll(() => inside(page), { timeout: 6000, message: 'he never got in' }).toBe(gun.id)

  // exe: weapons/artillery.md § The gun owns the shells, 0x43F4B1 — one 42 in
  // the gun's magazine, on the menu of the pig inside.
  expect(await chooseSkill(page, FIRE_RAIN_SHELL), '42 is not in the gun\'s menu').toBe(true)
  const count = async (name: string): Promise<number> => (await sounds(page)).filter((one) => one === name).length
  const before = { artillery: await count('L_ARTIL'), bang: await count('E_1000P') }

  // It CHARGES (the record's gauge): let go early, so it lands near the gun
  // rather than off the strip. Under 0x400 it leaves with 0x400, the least there
  // is (exe: weapons/fire/gauge.md § 2, 0x493E58..0x493E6B).
  const early = 7 * GAUGE_STEP
  expect(early).toBeLessThan(GAUGE_FLOOR)
  await watchForTheRain(page)
  await chargeAndFire(page, early)
  await expect
    .poll(async () => (await count('L_ARTIL')) - before.artillery, { timeout: 5000, message: 'L_ARTIL as it leaves' })
    .toBe(1)
  const outcome = await rainOutcome(page)
  expect(outcome).toMatch(/^raining/)
  try {
    // exe: 0x4345CD — E_1000P as it bursts.
    expect((await count('E_1000P')) - before.bang, 'E_1000P as it bursts').toBe(1)
    let best = { spots: 0, changed: -1 }
    for (const side of SIDES) {
      const seen = await lookAtTheRain(page, side)
      console.log(`from ${side}: ${seen.changed} of ${seen.spots} pixels show the flame`)
      if (seen.changed > best.changed) best = seen
    }
    expect(best.changed, `pixels the droplets' flame changes, of ${best.spots}`).toBeGreaterThanOrEqual(SHOWN_FLOOR)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})
