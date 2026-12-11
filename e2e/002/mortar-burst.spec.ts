// PHASE 002 (app) — A MORTAR SHELL GOES OFF AS ROW 3: GREY PUFFS, AND NO RED.
//
// Row 28's shell bursts as effect 0x58, which reads parameter row 3: stages I, J,
// K and L, fourteen grey puffs on its first frame and ten more on its fifth, with
// no cloud in it and so no fireball (exe: effects/rows.md, § Row 3). A grenade's
// 0x54 is row 0, whose first frame is seventy dark-red sprites and no puff at all.
// The row is pinned in unit/mortarBurst.spec.ts; a debug read says what the view
// thinks and the canvas says what was laid down (docs/testing.md), so here a mortar
// is fired down a clear range on CAMP, the battle is frozen on the first frame its
// puffs are up, and the canvas is read.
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

type Page = import('@playwright/test').Page

const MORTAR = 28

/** A puff's pixel: changed from the bare draw by at least this much, summed over
 * the channels, and no channel more than NEUTRAL off another. A puff is laid over
 * the ground in its stage's colour (lib/game/effects.ts, `puffColour`), and every
 * stage of row 3 is the grey (16,16,16) (exe: effects/rows.md, § Row 3), so it stands grey
 * on snow and on grass alike (e2e/002/bazooka-jets.spec.ts). */
const DRAWN = 30
const NEUTRAL = 8

/** A spot that turned red: it gained this much red, and its red stands this much
 * over its green and its blue. Row 0's red cloud adds `cloudChannel(16)` = 100 of
 * red alone (e2e/002/bazooka-jets.spec.ts). */
const RED_GAIN = 20

/** The square of spots read about the burst for red, in pixels each way, and how
 * far apart: the whole of where a fireball would stand. */
const SPREAD = 160
const STEP = 20

/** What the frozen frame showed. */
interface Frame {
  /** Puffs up, and fireball sprites up, as the view has them. */
  puffs: number
  fire: number
  /** Puffs in the picture, and how many of them show grey on the canvas. */
  shown: number
  grey: number
  /** Spots about the burst read, and how many of them gained red. */
  read: number
  red: number
  /** Each shown puff's pixel, drawn with the effects and without, for the record. */
  pixels: string[]
}

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const campQuery = (): TerrainQuery =>
  new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

/**
 * A spot to fire from: dry and walkable, with dry, open ground for a long way
 * ahead along +z (heading 0) and no dummy anywhere near that line — a dummy coming
 * apart throws row 0, which is red, and water takes the shell without a blast.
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
 * from the test would miss it — freeze it, read the canvas and let it go. */
const watchTheBurst = (page: Page): Promise<void> =>
  page.evaluate(
    ({ drawn, neutral, redGain, spread, step }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      type Frame = {
        puffs: number
        fire: number
        shown: number
        grey: number
        read: number
        red: number
        pixels: string[]
      }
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
          // From above and behind the burst, near enough that the map's fog does
          // not start until past it (lib/game/sky.ts, `SKY_FOG`: CAMP's starts at
          // 1904) — fogged, a grey puff on pale snow barely differs from the snow.
          // World space, Y up.
          const at = {
            x: all.reduce((s, one) => s + one.x, 0) / all.length,
            y: all.reduce((s, one) => s + one.y, 0) / all.length,
            z: all.reduce((s, one) => s + one.z, 0) / all.length
          }
          const eye = { x: at.x, y: at.y + 800, z: at.z + 800 }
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
          const puffSpots = puffs.map(pixelOf).filter((one): one is [number, number] => one !== null)
          const middle = pixelOf(at)
          const around: [number, number][] = []
          if (middle !== null) {
            for (let dy = -spread; dy <= spread; dy += step) {
              for (let dx = -spread; dx <= spread; dx += step) {
                const x = middle[0] + dx
                const y = middle[1] + dy
                if (x >= 0 && y >= 0 && x < width && y < height) around.push([x, y])
              }
            }
          }
          const spots = [...puffSpots, ...around]
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          battle.pause(false)

          let grey = 0
          puffSpots.forEach((_, i) => {
            const [r, g, b] = lit[i]
            const [br, bg, bb] = bare[i]
            const changed = Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)
            if (changed >= drawn && Math.max(r, g, b) - Math.min(r, g, b) <= neutral) grey++
          })
          const red = spots.filter((_, i) => {
            const [r, g, b] = lit[i]
            return r - bare[i][0] >= redGain && r >= g + redGain && r >= b + redGain
          }).length
          resolve({
            puffs: puffs.length,
            fire: fire.length,
            shown: puffSpots.length,
            grey,
            read: around.length,
            red,
            pixels: puffSpots.map((spot, i) => `${spot.join(',')}:${lit[i].join(',')}/${bare[i].join(',')}`)
          })
        }
        requestAnimationFrame(sample)
      })
    },
    { drawn: DRAWN, neutral: NEUTRAL, redGain: RED_GAIN, spread: SPREAD, step: STEP }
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
  console.log(
    `puffs ${frame.puffs}, fire ${frame.fire}, shown ${frame.shown}/${frame.grey} grey, red ${frame.red} of ${frame.read} | ${frame.pixels.join(' ')}`
  )

  // exe: effects/rows.md, § Row 3 — I's and J's seven each on the first frame, K
  // and L not till the fifth; and no cloud, so not one fireball sprite.
  const first = (MORTAR_EFFECT.bursts ?? []).filter((one) => one.at === 1).reduce((n, one) => n + one.count, 0)
  expect(first).toBe(14)
  expect(frame.fire, 'a fireball sprite went up').toBe(0)
  expect(frame.puffs, 'the first frame of the burst').toBe(first)
  // The puffs are on the canvas, in grey…
  expect(frame.shown, 'the puffs are in the picture').toBeGreaterThan(0)
  expect(frame.grey, `no puff's pixel turned grey: ${frame.pixels.join(' ')}`).toBeGreaterThan(0)
  // …and nothing about the burst turned red.
  expect(frame.read, 'the spots about the burst are in the picture').toBeGreaterThan(0)
  expect(frame.red, 'a spot about the burst gained red').toBe(0)

  expect(app.errors()).toEqual([])
})
