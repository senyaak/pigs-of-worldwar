// PHASE 002 (app) — A BAZOOKA'S BLAST THROWS FIVE JETS OF SMOKE, AND NO RED.
//
// Kind 10's destructor pushes effect 0x53, which reads parameter row 1: one
// near-black cloud, two grey bursts and, on its third frame, a five-way fan of grey
// smoke jets at 200 a frame (exe: effects/rows.md, § Row 1; effects/smoke-jets.md,
// 0x48C410). The row's numbers are pinned in unit/smokeJets.spec.ts; a debug read
// says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so here a rocket goes off on CAMP's snow and the canvas is
// read, frame by frame, through the first frames of the jets. The rocket comes down
// wherever its range ends, on snow or on grass.
//
// Each frame the battle is frozen and the same look, from a fixed eye, is drawn with
// the effects and without them: frozen, the two differ by the effects and nothing
// else. The freezing starts only once the jets are up, never before the shot is
// away: a pause suspends the one audio context (audio/bank.ts, `suspendAudio`) and
// lets go of every held key (ui/battle/pause.ts), and the shot waits out the pig's
// firing line before it leaves (lib/game/shot.ts, `advanceFiring`) — so a freeze
// every frame from the press on lets go of FIRE at once and holds the line, and the
// rocket, in the fuse for good (#453). The pixels read are those under the centre of each jet's lead particle
// (`pow.debug.jets`, the nodes as drawn) and under every fireball sprite
// (`pow.debug.fireball`). A jet's pixel turns to the jet's own neutral GREY, whatever
// the ground was — smoke laid over it — and nothing anywhere turns red, because row 1
// has no red cloud.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { targetsOf } from '../../src/lib/game/targets'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, press, release, warp } from '../controller'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

const BAZOOKA = 29

/** exe: effects/smoke-jets.md, row 1 — five jets of three particles each. */
const JETS = 5
const PER_JET = 3

/** The jets' ages read: the first fifteen of their fifty frames, while they are
 * still up off the ground (an age step of 2, 0x48c647). */
const LAST_AGE = 30

/** A jet's pixel: changed from the bare draw by at least this much, summed over
 * the channels, and no channel more than NEUTRAL off another. Row 1's jet is
 * (8,8,8), the same on all three (unit/smokeJets.spec.ts), and laid over the ground
 * whole at its centre, so it stands grey on snow and on grass alike. */
const DRAWN = 30
const NEUTRAL = 8

/** A jet's channel as the exe hands it to the card: (8,8,8) at brightness 16, at
 * birth, `c × 16 × 100 / 256` = 50 of 255, the byte itself in the vertex's diffuse
 * (exe: effects/particle-sprite.md, 0x489CD7..0x489D90; library/notes.md,
 * `afAdd2dPolyToSortList`, +0x14 copied to the vertices at 0x1000F38D). */
const JET_BYTE = 50

/** How far a jet's pixel may stand off the byte, a channel, beyond what its fade
 * lets the ground through: the map's fog over 4 000 units and the blob's soft
 * edge filtered into its centre. */
const BYTE_SLACK = 10

/** A particle's life, over which the exe fades it linearly to nothing (exe:
 * effects/particle-sprite.md, 0x489CD7..0x489CFE). The remake carries that fade
 * onto the opacity of a particle it lays over (three/particleLook.ts,
 * `particleLook`), so at age `a` one particle lets `a / LIFE` of the ground
 * through: the farthest from the byte its pixel can be, since the jet's other two
 * particles laid over it only bring it nearer. */
const LIFE = 100

/** Two jets' pixels at least this far apart: the five are apart, not one blot. */
const APART = 8

/** A pixel that turned red: it gained this much red, and its red stands this much
 * over its green and its blue. Row 0's red cloud adds `cloudChannel(16)` = 100 of
 * red alone; row 1's near-black (3,2,0) is laid over and stands under it. */
const RED_GAIN = 20

/** One frozen frame of the jets. */
interface Frame {
  /** The lead particles' age (every jet is the same age). */
  age: number
  /** Jets whose lead particle is in the picture, and how many of them show grey. */
  shown: number
  grey: number
  /** Whether every grey jet's pixel is APART from every other's. */
  apart: boolean
  /** Jets whose pixel is the exe's byte, as near as the fade lets it be. */
  atByte: number
  /** Fireball sprites in the picture, and the spots of any kind that gained red. */
  fireShown: number
  red: number
  /** Fireball sprites the view reports in row 0's red (16,0,0). */
  redSprites: number
  /** Each shown jet's pixel, drawn with the effects and without, for the record. */
  pixels: string[]
}

const CAMP = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.POG')))
const campQuery = (): TerrainQuery =>
  new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))

/**
 * A spot to fire from: dry and walkable, with dry, open ground for a long way
 * ahead along +z (heading 0) and no dummy anywhere near that line — a dummy coming
 * apart throws row 0, which is red, and water takes the rocket without a blast.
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
  throw new Error('CAMP has no clear range to fire a rocket down')
}

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const holding = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.holding()
  })

const charging = (page: Page): Promise<number | null> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.charging()
  })

/** Start watching for the jets in the page — they change every engine frame, and
 * polling from the test would miss most of them — and resolve with every frame read
 * once their first LAST_AGE ticks are over. */
const watchTheJets = (page: Page): Promise<void> =>
  page.evaluate(
    ({ jets, perJet, lastAge, drawn, neutral, apartPx, redGain, jetByte, byteSlack, life }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      type Spot = { x: number; y: number; z: number }
      type Frame = {
        age: number
        shown: number
        grey: number
        apart: boolean
        atByte: number
        fireShown: number
        red: number
        redSprites: number
        pixels: string[]
      }
      const w = window as unknown as { __jets?: Promise<Frame[]> }
      w.__jets = new Promise<Frame[]>((resolve, reject) => {
        const frames: Frame[] = []
        let look: { eye: Spot; at: Spot } | null = null
        let last = -1
        const deadline = performance.now() + 30_000
        const sample = (): void => {
          if (performance.now() >= deadline) {
            reject(new Error(`the jets did not come and go: ${frames.length} frames seen`))
            return
          }
          // No freeze until the jets are up (the header says why): what the
          // last frame drew is read as it stands.
          if (debug.jets().length === 0) {
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          debug.paintEffects(true)
          const particles = debug.jets()
          if (particles.length === 0) {
            battle.pause(false)
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          const age = particles[0].age
          if (age === last) {
            battle.pause(false)
            requestAnimationFrame(sample)
            return
          }
          last = age
          if (age > lastAge) {
            battle.pause(false)
            resolve(frames)
            return
          }
          if (particles.length !== jets * perJet) {
            battle.pause(false)
            reject(new Error(`${particles.length} jet particles up, not ${jets * perJet}`))
            return
          }
          const leads = Array.from({ length: jets }, (_, n) => particles[n * perJet])
          if (look === null) {
            // From above and behind, fixed for the whole read, far enough back that
            // the fan stays in the picture as it spreads. World space, Y up.
            const at = {
              x: leads.reduce((s, one) => s + one.x, 0) / jets,
              y: leads.reduce((s, one) => s + one.y, 0) / jets,
              z: leads.reduce((s, one) => s + one.z, 0) / jets
            }
            look = { at, eye: { x: at.x, y: at.y + 3000, z: at.z + 3000 } }
          }
          const { eye, at } = look
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const pixelOf = (one: Spot): [number, number] | null => {
            const clip = through(projection, through(view, [one.x, one.y, one.z, 1]))
            if (clip[3] <= 0) return null
            const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
            const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
            if (x < 0 || y < 0 || x >= width || y >= height) return null
            return [x, y]
          }
          const fire = debug.fireball()
          const jetSpots = leads.map(pixelOf).filter((one): one is [number, number] => one !== null)
          const fireSpots = fire.map(pixelOf).filter((one): one is [number, number] => one !== null)
          const spots = [...jetSpots, ...fireSpots]
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          battle.pause(false)

          const solid = Math.max(0, (life - age) / life)
          const atByte = jetSpots.filter((_, i) =>
            lit[i].every((c, k) => {
              const mixed = solid * jetByte + (1 - solid) * bare[i][k]
              return c >= Math.min(jetByte, mixed) - byteSlack && c <= Math.max(jetByte, mixed) + byteSlack
            })
          ).length
          const greySpots: [number, number][] = []
          jetSpots.forEach((spot, i) => {
            const [r, g, b] = lit[i]
            const [br, bg, bb] = bare[i]
            const changed = Math.abs(r - br) + Math.abs(g - bg) + Math.abs(b - bb)
            if (changed >= drawn && Math.max(r, g, b) - Math.min(r, g, b) <= neutral) greySpots.push(spot)
          })
          const apart = greySpots.every(([x, y], i) =>
            greySpots.every(([u, v], k) => k === i || Math.hypot(x - u, y - v) >= apartPx)
          )
          const red = spots.filter((_, i) => {
            const [r, g, b] = lit[i]
            return r - bare[i][0] >= redGain && r >= g + redGain && r >= b + redGain
          }).length
          frames.push({
            age,
            shown: jetSpots.length,
            grey: greySpots.length,
            apart,
            atByte,
            fireShown: fireSpots.length,
            red,
            // exe: effects/rows.md, row 0 — the grenade's red cloud is (16,0,0).
            redSprites: fire.filter((one) => one.colour[0] === 16 && one.colour[1] === 0).length,
            pixels: jetSpots.map((spot, i) => `${spot.join(',')}:${lit[i].join(',')}/${bare[i].join(',')}`)
          })
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    },
    {
      jets: JETS,
      perJet: PER_JET,
      lastAge: LAST_AGE,
      drawn: DRAWN,
      neutral: NEUTRAL,
      apartPx: APART,
      redGain: RED_GAIN,
      jetByte: JET_BYTE,
      byteSlack: BYTE_SLACK,
      life: LIFE
    }
  )

const jetFrames = (page: Page): Promise<Frame[]> =>
  page.evaluate(() => {
    const w = window as unknown as { __jets?: Promise<Frame[]> }
    if (!w.__jets) throw new Error('nobody is watching for the jets')
    return w.__jets
  })

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("a bazooka's blast throws five jets of smoke, and no red fireball", async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  expect(await give(page, BAZOOKA)).toBe(true)
  await expect.poll(() => holding(page)).toBe(BAZOOKA)

  const from = clearRange()
  await warp(page, from.x, from.z, 0)
  await beginTurn(page)

  // It charges on a held fire key (e2e/002/bazooka.spec.ts); a part charge carries
  // it down the range, and it goes off where it first touches.
  await watchTheJets(page)
  await press(page, 'fire')
  await expect.poll(() => charging(page), { timeout: 4000 }).not.toBeNull()
  await page.waitForTimeout(500)
  await release(page, 'fire')
  const frames = await jetFrames(page)

  console.log('age | jets shown/grey | apart | at the byte | fire shown | red spots | red sprites')
  for (const one of frames) {
    console.log(
      `${one.age} | ${one.shown}/${one.grey} | ${one.apart} | ${one.atByte} | ${one.fireShown} | ${one.red} | ${one.redSprites} | ${one.pixels.join(' ')}`
    )
  }

  // The five jets, each its own grey spot on the ground, on at least one frame.
  const fanned = frames.filter((one) => one.grey === JETS && one.apart)
  expect(fanned.length, `no frame showed all ${JETS} jets grey and apart: ${JSON.stringify(frames)}`).toBeGreaterThan(0)
  console.log(`first fanned frame: age ${fanned[0].age}, ${fanned.length} fanned frames of ${frames.length}`)
  // …and no red, in the picture or in the view.
  expect(frames.every((one) => one.red === 0), `a spot gained red: ${JSON.stringify(frames)}`).toBe(true)
  expect(frames.every((one) => one.redSprites === 0), 'a red fireball sprite went up').toBe(true)
  // …and each jet is the exe's byte on the canvas, (50,50,50), as near as its fade
  // lets it be, on at least one frame all five (exe: effects/particle-sprite.md,
  // 0x489CD7..0x489D90; library/notes.md, the diffuse at 0x1000F38D).
  const atTheByte = frames.filter((one) => one.shown === JETS && one.atByte === JETS)
  expect(
    atTheByte.length,
    `no frame showed all ${JETS} jets at (${JET_BYTE},${JET_BYTE},${JET_BYTE}): ${JSON.stringify(frames)}`
  ).toBeGreaterThan(0)
  console.log(`${atTheByte.length} frames of ${frames.length} with every jet at the byte`)

  expect(app.errors()).toEqual([])
})
