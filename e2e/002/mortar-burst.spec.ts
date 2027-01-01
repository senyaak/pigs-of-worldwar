// PHASE 002 (app) — A MORTAR SHELL GOES OFF AS ROW 3: GREY PUFFS, AND NO RED.
//
// Row 28's shell bursts as effect 0x58, which reads parameter row 3: stages I, J,
// K and L, fourteen grey puffs on its first frame and ten more on its fifth, with
// no cloud in it and so no fireball (exe: effects/rows.md, § Row 3). A grenade's
// 0x54 is row 0, whose first frame is seventy orange sprites and no puff at all.
// The row is pinned in unit/mortarBurst.spec.ts; a debug read says what the view
// thinks and the canvas says what was laid down (docs/testing.md), so here a mortar
// is fired down a clear range on CAMP, the battle is frozen on the first frame its
// puffs are up, and the canvas is read: the light on it is the fourteen puffs' own, texel
// times colour, added (e2e/puffLight.ts).
//
// Frozen, the same look drawn with the effects and without them differs by the
// effects and nothing else (e2e/002/bazooka-jets.spec.ts). The freezing starts only
// once the puffs are up, never before the shot is away: a pause lets go of every
// held key (#453).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { MORTAR_EFFECT } from '../../src/lib/game/effects'
import { targetsOf } from '../../src/lib/game/targets'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, holding, tap, warp } from '../controller'
import { openBattle } from '../load'
import { picture } from '../picture'
import { drawnColour, noWeather, shareOffTheArt } from '../puffLight'
import { softBlob } from '../../src/renderer/src/three/softBlob'

type Page = import('@playwright/test').Page

const MORTAR = 28

/** Every third pixel is read where the puffs should add this much to a channel, which on
 * snow is the rim of them: in the middle they come to white. */
const PIXEL_STEP = 3
const LEAST = 6
/** A channel may be off by this many of 255, fourteen puffs each rounded to a byte by the
 * card, and this share of them by more: where a fir hides a puff. */
const WITHIN = 5
const SHARE = 0.1
/** The look at the burst, world space: from over it, and far enough back for puffs 1875
 * across (row 3's size 15 at 640x480) to leave a rim in the picture. */
const LOOK = { y: 2600, z: 1500 }

/** A spot that turned red: it gained this much red, and its red stands this much
 * over its green and its blue. A record of row 0's orange cloud adds 93 of red, no blue
 * and a green of its own, 43 of it on the whole (exe: effects/cloud.md,
 * 0x489843..0x489855). */
const RED_GAIN = 20

/** The square of spots read about the burst for red, in pixels each way, and how
 * far apart: the whole of where a fireball would stand. */
const SPREAD = 160
const STEP = 20

interface Spot {
  x: number
  y: number
  z: number
}

interface Puff extends Spot {
  colour: [number, number, number]
  age: number
  width: number
}

/** What the frozen frame showed. */
interface Frame {
  /** Puffs up, and fireball sprites up, as the view has them. */
  puffs: number
  fire: number
  /** …each of the puffs, where it stands, world space, how wide and how old. */
  up: Puff[]
  /** What the frame was looked at from, and at. */
  eye: Spot
  at: Spot
  /** Spots about the burst read, and how many of them gained red. */
  read: number
  red: number
}

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const campQuery = (): TerrainQuery =>
  new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

/**
 * A spot to fire from: dry and walkable, with dry, open ground for a long way
 * ahead along +z (heading 0) and no dummy anywhere near that line — a dummy coming
 * apart throws row 0, which is orange, and water takes the shell without a blast.
 */
const clearRange = (): { x: number; z: number } => {
  const query = campQuery()
  const dummies = targetsOf(CAMP)
  for (let x = -10000; x <= 10000; x += 256) {
    for (let z = -10000; z <= 4000; z += 256) {
      const dry = [0, 512, 1024, 1536, 2048, 3072, 4096, 5120, 6144].every(
        (far) => query.walkable(x, z + far) && !query.isWater(x, z + far)
      )
      if (!dry) continue
      const near = dummies.some((one) => Math.abs(one.x - x) < 2500 && one.z > z - 2500 && one.z < z + 9000)
      if (!near) return { x, z }
    }
  }
  throw new Error('CAMP has no clear range to fire a mortar down')
}

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

/** Start watching in the page for the first frame with a burst's puffs up — polling
 * from the test would miss it — freeze it and look for red. It stays frozen. */
const watchTheBurst = (page: Page): Promise<void> =>
  page.evaluate(
    ({ look, redGain, spread, step }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      type Spot = { x: number; y: number; z: number }
      type Puff = Spot & { colour: [number, number, number]; age: number; width: number }
      type Frame = { puffs: number; fire: number; up: Puff[]; eye: Spot; at: Spot; read: number; red: number }
      const w = window as unknown as { __burst?: Promise<Frame> }
      w.__burst = new Promise<Frame>((resolve, reject) => {
        const deadline = performance.now() + 30_000
        const sample = (): void => {
          if (performance.now() >= deadline) {
            reject(new Error('the shell went off and no puff went up'))
            return
          }
          if (debug.puffs().length === 0 && debug.fireball().length === 0) {
            requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          debug.paintEffects(true)
          const puffs = debug.puffs()
          const fire = debug.fireball()
          const all = [...puffs, ...fire]
          // World space, Y up.
          const at = {
            x: all.reduce((s, one) => s + one.x, 0) / all.length,
            y: all.reduce((s, one) => s + one.y, 0) / all.length,
            z: all.reduce((s, one) => s + one.z, 0) / all.length
          }
          const eye = { x: at.x, y: at.y + look.y, z: at.z + look.z }
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const pixelOf = (one: { x: number; y: number; z: number }): [number, number] | null => {
            const clip = through(projection, through(view, [one.x, one.y, one.z, 1]))
            if (clip[3] <= 0) return null
            const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
            const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
            if (x < 0 || y < 0 || x >= width || y >= height) return null
            return [x, y]
          }
          const middle = pixelOf(at)
          const spots: [number, number][] = []
          if (middle !== null) {
            for (let dy = -spread; dy <= spread; dy += step) {
              for (let dx = -spread; dx <= spread; dx += step) {
                const x = middle[0] + dx
                const y = middle[1] + dy
                if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
              }
            }
          }
          // The shell's trail and a hurt pig's smoke out of every draw: a square in front of one of them cuts it (exe:
          // effects/particle-sprite.md § What a square hides).
          debug.paintTrails(false)
          debug.paintHurtSmoke(false)
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          debug.paintHurtSmoke(true)
          debug.paintTrails(true)
          const red = spots.filter((_, i) => {
            const [r, g, b] = lit[i]
            return r - bare[i][0] >= redGain && r >= g + redGain && r >= b + redGain
          }).length
          resolve({ puffs: puffs.length, fire: fire.length, up: puffs, eye, at, read: spots.length, red })
        }
        requestAnimationFrame(sample)
      })
    },
    { look: LOOK, redGain: RED_GAIN, spread: SPREAD, step: STEP }
  )

const burstFrame = (page: Page): Promise<Frame> =>
  page.evaluate(() => {
    const w = window as unknown as { __burst?: Promise<Frame> }
    if (!w.__burst) throw new Error('nobody is watching for the burst')
    return w.__burst
  })

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("a mortar shell bursts in grey puffs, and no red fireball", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  await noWeather(page)
  expect(await give(page, MORTAR)).toBe(true)
  await expect.poll(() => holding(page)).toBe(MORTAR)

  const from = clearRange()
  await warp(page, from.x, from.z, 0)
  await beginTurn(page)

  await watchTheBurst(page)
  // No gauge: the press fires it (lib/game/grenade.ts, row 28). Pressed until the
  // attack is under way — the press does nothing while the mortar is still coming
  // out of the pocket (e2e/002/projectile-pose.spec.ts).
  await expect
    .poll(
      async () => {
        const away = await page.evaluate(() => {
          const { pow } = window
          if (!pow || !pow.debug) throw new Error('no battle scene is up')
          return pow.debug.firing() !== null || pow.debug.lobMeshes().length > 0
        })
        if (!away) await tap(page, 'fire')
        return away
      },
      { timeout: 10_000, intervals: [100], message: 'the fire press to fire the mortar' }
    )
    .toBe(true)
  const frame = await burstFrame(page)
  console.log(`puffs ${frame.puffs}, fire ${frame.fire}, red ${frame.red} of ${frame.read}`)

  // exe: effects/rows.md, § Row 3 — I's and J's seven each on the first frame, K
  // and L not till the fifth; and no cloud, so not one fireball sprite.
  const stages = (MORTAR_EFFECT.bursts ?? []).filter((one) => one.at === 1)
  const first = stages.reduce((n, one) => n + one.count, 0)
  expect(first).toBe(14)
  expect(frame.fire, 'a fireball sprite went up').toBe(0)
  expect(frame.puffs, 'the first frame of the burst').toBe(first)
  // The puffs are on the canvas, each the row's grey at its stage's brightness, fading on
  // the colour (exe: 0x489CD7..0x489D90), added and laid over nothing (0x489D9D).
  const art = softBlob()
  const brightness = stages.flatMap((one) => Array.from({ length: one.count }, () => one.brightness))
  const puffs = frame.up.map((one, i) => ({ ...one, art, colour: drawnColour(one.colour, brightness[i], one.age) }))
  await picture(page, frame.eye, frame.at, 'mortar-burst.png')
  const worn = await shareOffTheArt(page, 'paintEffects', puffs, frame, {
    step: PIXEL_STEP,
    least: LEAST,
    within: WITHIN,
    // The burst is on the ground, which stands in front of a puff's lower half.
    upperOnly: true
  })
  console.log(`the burst: ${worn.said}`)
  expect(worn.share, `the picture is not the puffs added: ${worn.said}`).toBeLessThanOrEqual(SHARE)
  // …and nothing about the burst turned red.
  expect(frame.read, 'the spots about the burst are in the picture').toBeGreaterThan(0)
  expect(frame.red, 'a spot about the burst gained red').toBe(0)
  await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(false)
  })

  expect(app.errors()).toEqual([])
})
