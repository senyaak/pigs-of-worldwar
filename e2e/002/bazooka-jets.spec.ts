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
// a part of the effects and without it: frozen, the two differ by that part and
// nothing else. The freezing starts only once the jets are up, never before the shot is
// away: a pause holds the pig's spoken line where it stands (audio/pigVoice.ts) and
// lets go of every held key (ui/battle/pause.ts), and the shot waits out the pig's
// firing line before it leaves (lib/game/shot.ts, `advanceFiring`) — so a freeze
// every frame from the press on lets go of FIRE at once and holds the line, and the
// rocket, in the fuse for good (#453). The pixels read are those under the centre of each jet's lead particle
// and of its youngest trail puff (`pow.debug.jets`, the nodes as drawn) and under
// every fireball sprite (`pow.debug.fireball`). Each jet is an id-2 streamer: its
// head is drawn in the particle setter's grey 0x4210 and the trail it lays in the
// row's colour (exe: effects/smoke-jets.md, 0x48c62b, 0x48A9D8), so a head is drawn
// alone over the frozen frame (`pow.debug.paintJets`) and so is its trail, each
// against the frame with no jet at all. A head's pixel turns to 0x4210's grey and a
// trail puff's to row 1's darker (8,8,8), whatever the ground was — smoke laid over
// it — and the fireball turns nothing red, because row 1 has no red cloud.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { targetsOf } from '../../src/lib/game/targets'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

const BAZOOKA = 29

/** exe: effects/smoke-jets.md, row 1 — five jets of three head particles each. */
const JETS = 5
const PER_JET = 3

/** exe: effects/smoke-jets.md, 0x48c5fd — a head particle is type 2; the trail the
 * child's arm lays is type 0x1E (0x48AA8E, 0x48AAAF). */
const HEAD = 2
const TRAIL = 0x1e

/** The jets' ages read: the first fifteen of their fifty frames, while they are
 * still up off the ground (an age step of 2, 0x48c647). */
const LAST_AGE = 30

/** A jet's pixel: changed from the drawing with no jet by at least this much,
 * summed over the channels, and no channel more than NEUTRAL off another. A head is
 * 0x4210, (16,16,16), and row 1's trail (8,8,8), the same on all three
 * (unit/smokeJets.spec.ts), each laid over the ground whole at its centre, so both
 * stand grey on snow and on grass alike. */
const DRAWN = 30
const NEUTRAL = 8

/** A head's channel as the exe hands it to the card: 0x4210's 16 at brightness 16,
 * at birth, `c × 16 × 100 / 256` = 100 of 255, the byte itself in the vertex's
 * diffuse (exe: effects/smoke-jets.md, 0x48c62b; effects/particle-sprite.md,
 * 0x489CD7..0x489D90; library/notes.md, `afAdd2dPolyToSortList`, +0x14 copied to
 * the vertices at 0x1000F38D). */
const HEAD_BYTE = 100

/** …and a trail puff's: row 1's 8 at type 0x1E's brightness 12, `8 × 75 / 16` = 37
 * of 255 (exe: effects/smoke-jets.md, 0x48c4c8; effects/streamers.md, § The
 * particles, setter 0x487043). */
const TRAIL_BYTE = 37

/** How far a jet's pixel may stand off the byte, a channel, beyond what its fade
 * lets the ground through: the map's fog over 4 000 units and the blob's soft
 * edge filtered into its centre. */
const BYTE_SLACK = 10

/** A particle's life, over which the exe fades it linearly to nothing (exe:
 * effects/particle-sprite.md, 0x489CD7..0x489CFE). The remake carries that fade
 * onto the opacity of a particle it lays over (three/particleLook.ts,
 * `particleLook`), so at age `a` one particle lets `a / LIFE` of the ground
 * through: the farthest from the byte its pixel can be, since the particles of the
 * same colour laid over it only bring it nearer. */
const LIFE = 100

/** Two jets' pixels at least this far apart: the five are apart, not one blot. */
const APART = 8

/** A pixel the fireball turned red: this much more red with it than without it, and
 * hardly any more green. Row 0's red cloud adds `cloudChannel(16)` = 100 of red alone;
 * row 1's near-black (3,2,0) adds 18 of red and 12 of green a record, two thirds of
 * its red however many are stacked (exe: effects/rows.md; effects/cloud.md, 0x489FF5).
 * A green the picture has at white already cannot say. */
const RED_GAIN = 20
const GREEN_SHARE = 0.2

/** One frozen frame of the jets. */
interface Frame {
  /** The lead particles' age (every jet is the same age). */
  age: number
  /** Jets whose lead particle is in the picture, and how many of them show grey. */
  shown: number
  grey: number
  /** Whether every grey jet's pixel is APART from every other's. */
  apart: boolean
  /** Jets whose head's pixel is the exe's byte, as near as the fade lets it be. */
  atByte: number
  /** Jets whose youngest trail puff is in the picture, how many of them show
   * grey, and how many are the trail's byte, as near as the fade lets it be. */
  trailShown: number
  trailGrey: number
  trailAtByte: number
  /** Fireball sprites in the picture, and the spots of any kind that gained red. */
  fireShown: number
  red: number
  /** Fireball sprites the view reports in row 0's red (16,0,0). */
  redSprites: number
  /** Each shown jet's head pixel and trail pixel, drawn with it and without, for
   * the record. */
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

/** Start watching for the jets in the page — they change every engine frame, and
 * polling from the test would miss most of them — and resolve with every frame read
 * once their first LAST_AGE ticks are over. */
const watchTheJets = (page: Page): Promise<void> =>
  page.evaluate(
    ({ jets, perJet, head, trail, lastAge, drawn, neutral, apartPx, redGain, greenShare, headByte, trailByte, byteSlack, life }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      type Spot = { x: number; y: number; z: number }
      type Pixel = [number, number]
      type Rgb = [number, number, number]
      type Frame = {
        age: number
        shown: number
        grey: number
        apart: boolean
        atByte: number
        trailShown: number
        trailGrey: number
        trailAtByte: number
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
        const heads = (): ReturnType<typeof debug.jets> => debug.jets().filter((one) => one.type === head)
        const sample = (): void => {
          if (performance.now() >= deadline) {
            reject(new Error(`the jets did not come and go: ${frames.length} frames seen`))
            return
          }
          // No freeze until the jets are up (the header says why): what the
          // last frame drew is read as it stands.
          if (heads().length === 0) {
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          debug.paintEffects(true)
          const particles = debug.jets()
          const up = particles.filter((one) => one.type === head)
          if (up.length === 0) {
            battle.pause(false)
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          const age = up[0].age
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
          if (up.length !== jets * perJet) {
            battle.pause(false)
            reject(new Error(`${up.length} jet head particles up, not ${jets * perJet}`))
            return
          }
          const leads = Array.from({ length: jets }, (_, n) => {
            const lead = up.find((one) => one.child === n)
            if (lead === undefined) throw new Error(`jet ${n} has no head`)
            return lead
          })
          // Each jet's newest trail puff: of the youngest, the one nearest its head.
          const newest = leads.map((lead) => {
            const puffs = particles.filter((one) => one.type === trail && one.child === lead.child)
            if (puffs.length === 0) return null
            const youngest = Math.min(...puffs.map((one) => one.age))
            const near = (one: Spot): number => Math.hypot(one.x - lead.x, one.y - lead.y, one.z - lead.z)
            return puffs.filter((one) => one.age === youngest).sort((a, b) => near(a) - near(b))[0]
          })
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
          const pixelOf = (one: Spot): Pixel | null => {
            const clip = through(projection, through(view, [one.x, one.y, one.z, 1]))
            if (clip[3] <= 0) return null
            const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
            const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
            if (x < 0 || y < 0 || x >= width || y >= height) return null
            return [x, y]
          }
          const fire = debug.fireball()
          const headSpots = leads.map(pixelOf).filter((one): one is Pixel => one !== null)
          const shownPuffs = newest.flatMap((one) => {
            if (one === null) return []
            const spot = pixelOf(one)
            return spot === null ? [] : [{ spot, age: one.age }]
          })
          const trailSpots = shownPuffs.map((one) => one.spot)
          const fireSpots = fire.map(pixelOf).filter((one): one is Pixel => one !== null)
          // Everything, all but the fireball, then the heads alone, the trail alone and
          // no jet.
          const all = debug.pixelsFrom(eye, at, [...headSpots, ...fireSpots])
          debug.paintFireball(false)
          const noFire = debug.pixelsFrom(eye, at, [...headSpots, ...fireSpots])
          debug.paintFireball(true)
          debug.paintJets([head])
          const headLit = debug.pixelsFrom(eye, at, headSpots)
          debug.paintJets([trail])
          const trailLit = debug.pixelsFrom(eye, at, trailSpots)
          debug.paintJets([])
          const noJet = debug.pixelsFrom(eye, at, [...headSpots, ...trailSpots])
          debug.paintEffects(true)
          battle.pause(false)

          const noJetHead = noJet.slice(0, headSpots.length)
          const noJetTrail = noJet.slice(headSpots.length)
          const nearByte = (lit: Rgb, under: Rgb, byte: number, particleAge: number): boolean => {
            const solid = Math.max(0, (life - particleAge) / life)
            return lit.every((c, k) => {
              const mixed = solid * byte + (1 - solid) * under[k]
              return c >= Math.min(byte, mixed) - byteSlack && c <= Math.max(byte, mixed) + byteSlack
            })
          }
          const isGrey = (lit: Rgb, under: Rgb): boolean => {
            const changed = Math.abs(lit[0] - under[0]) + Math.abs(lit[1] - under[1]) + Math.abs(lit[2] - under[2])
            return changed >= drawn && Math.max(...lit) - Math.min(...lit) <= neutral
          }
          const atByte = headSpots.filter((_, i) => nearByte(headLit[i], noJetHead[i], headByte, age)).length
          const greySpots = headSpots.filter((_, i) => isGrey(headLit[i], noJetHead[i]))
          const apart = greySpots.every(([x, y], i) =>
            greySpots.every(([u, v], k) => k === i || Math.hypot(x - u, y - v) >= apartPx)
          )
          const trailGrey = shownPuffs.filter((_, i) => isGrey(trailLit[i], noJetTrail[i])).length
          const trailAtByte = shownPuffs.filter((one, i) => nearByte(trailLit[i], noJetTrail[i], trailByte, one.age)).length
          const red = all.filter((lit, i) => {
            const red = lit[0] - noFire[i][0]
            return red >= redGain && lit[1] < 255 && lit[1] - noFire[i][1] <= red * greenShare
          }).length
          frames.push({
            age,
            shown: headSpots.length,
            grey: greySpots.length,
            apart,
            atByte,
            trailShown: shownPuffs.length,
            trailGrey,
            trailAtByte,
            fireShown: fireSpots.length,
            red,
            // exe: effects/rows.md, row 0 — the grenade's red cloud is (16,0,0).
            redSprites: fire.filter((one) => one.colour[0] === 16 && one.colour[1] === 0).length,
            pixels: [
              ...headSpots.map((spot, i) => `head ${spot.join(',')}:${headLit[i].join(',')}/${noJetHead[i].join(',')}`),
              ...trailSpots.map((spot, i) => `trail ${spot.join(',')}:${trailLit[i].join(',')}/${noJetTrail[i].join(',')}`)
            ]
          })
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    },
    {
      jets: JETS,
      perJet: PER_JET,
      head: HEAD,
      trail: TRAIL,
      lastAge: LAST_AGE,
      drawn: DRAWN,
      neutral: NEUTRAL,
      apartPx: APART,
      redGain: RED_GAIN,
      greenShare: GREEN_SHARE,
      headByte: HEAD_BYTE,
      trailByte: TRAIL_BYTE,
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

  // It charges on a held fire key (e2e/002/bazooka.spec.ts); a part charge, 0x410
  // of 0xFFF, carries it down the range, and it goes off where it first touches.
  await weaponOut(page)
  await watchTheJets(page)
  await chargeAndFire(page, 13 * GAUGE_STEP)
  const frames = await jetFrames(page)

  console.log('age | heads shown/grey | apart | at the byte | trail shown/grey | at the byte | fire shown | red spots | red sprites')
  for (const one of frames) {
    console.log(
      `${one.age} | ${one.shown}/${one.grey} | ${one.apart} | ${one.atByte} | ${one.trailShown}/${one.trailGrey} | ${one.trailAtByte} | ${one.fireShown} | ${one.red} | ${one.redSprites} | ${one.pixels.join(' ')}`
    )
  }

  // The five jets, each its own grey spot on the ground, on at least one frame.
  const fanned = frames.filter((one) => one.grey === JETS && one.apart)
  expect(fanned.length, `no frame showed all ${JETS} jets grey and apart: ${JSON.stringify(frames)}`).toBeGreaterThan(0)
  console.log(`first fanned frame: age ${fanned[0].age}, ${fanned.length} fanned frames of ${frames.length}`)
  // …and no red, in the picture or in the view.
  expect(frames.every((one) => one.red === 0), `a spot gained red: ${JSON.stringify(frames)}`).toBe(true)
  expect(frames.every((one) => one.redSprites === 0), 'a red fireball sprite went up').toBe(true)
  // …and each jet's head is 0x4210's byte on the canvas, (100,100,100), as near as
  // its fade lets it be, on at least one frame all five (exe: effects/smoke-jets.md,
  // 0x48c62b; effects/particle-sprite.md, 0x489CD7..0x489D90; library/notes.md, the
  // diffuse at 0x1000F38D).
  const atTheByte = frames.filter((one) => one.shown === JETS && one.atByte === JETS)
  expect(
    atTheByte.length,
    `no frame showed all ${JETS} heads at (${HEAD_BYTE},${HEAD_BYTE},${HEAD_BYTE}): ${JSON.stringify(frames)}`
  ).toBeGreaterThan(0)
  console.log(`${atTheByte.length} frames of ${frames.length} with every head at the byte`)
  // …and R1: behind each head its trail, in row 1's (8,8,8) and not the head's grey:
  // on at least one frame all five jets' newest puffs are drawn grey and at the
  // trail's byte, (37,37,37), as near as their fade lets them be (exe:
  // effects/smoke-jets.md, 0x48c4c8, 0x48A9D8; effects/streamers.md, setter 0x487043).
  const trailed = frames.filter(
    (one) => one.trailShown === JETS && one.trailGrey === JETS && one.trailAtByte === JETS
  )
  expect(
    trailed.length,
    `no frame showed all ${JETS} trails at (${TRAIL_BYTE},${TRAIL_BYTE},${TRAIL_BYTE}): ${JSON.stringify(frames)}`
  ).toBeGreaterThan(0)
  console.log(`${trailed.length} frames of ${frames.length} with every trail at its byte`)

  expect(app.errors()).toEqual([])
})
