// PHASE 002 (app) — A PIG THAT DIES IN THE SWAMP'S WET THROWS GREY STREAMERS.
//
// The death dispatcher's kind 2 sets off blast 0x42 and then effect 0x03 at the
// body (exe: damage/remains.md, 0x4689A3, 0x4689DD). Effect 0x03 throws three to
// seven children, each a grey head of three particles thrown up and out, laying a
// trail of grey puffs behind it (exe: effects/streamers.md, 0x48831D, 0x4882BC,
// 0x48A9D8). The numbers are pinned in unit/streamers.spec.ts; a debug read says
// what the view thinks and the canvas says what was laid down (docs/testing.md),
// so here the acting pig is put in the middle of ARTGUN's bog, brought down, and
// the canvas is read, frame by frame, through the first steps of the streamers.
//
// Each frame the battle is frozen and the same look, from a fixed eye, is drawn
// with the streamers and without them (`pow.debug.paintStreamers`, which touches
// nothing else): frozen, the two differ by the streamers alone. The freezing
// starts only once the heads are up, not across the death that throws them: a
// pause suspends the one audio context and lets go of every held key
// (ui/battle/pause.ts) — docs/testing.md, "A freeze is not free" (#528). The pixels read
// are those under the centre of each child's first head particle and under its
// trail puffs (`pow.debug.streamers`, the nodes as drawn). A head turns to the
// streamers' neutral GREY whatever was under it, and the heads stand apart: several
// streamers, not one blot.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { SWAMP_TILE, TerrainQuery } from '../../src/lib/game/terrain'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, warp } from '../controller'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

/** exe: effects/streamers.md, 0x48831D — `rand() % 5 + 3` children. */
const FEWEST = 3
const MOST = 7

/** exe: effects/streamers.md § The particles — type 6 is the head, 0x1E the trail. */
const HEAD = 6
const TRAIL = 0x1e

/** The heads' ages read: their first twelve steps (an age step of 2, setter
 * 0x486CCD), while they are still rising and near the body. */
const LAST_AGE = 24

/** A streamer's pixel: changed from the bare draw by at least this much, summed
 * over the channels. A head's is also NEUTRAL — no channel more than this off
 * another — because its colour is 0x4210, 16 on all three (unit/streamers.spec.ts),
 * laid over whatever is under it. */
const DRAWN = 30
const NEUTRAL = 12

/** How many heads must show at once: more than one streamer, not one blot. */
const SEVERAL = 2

/** Two heads' pixels at least this far apart. */
const APART = 8

/** One frozen frame of the streamers. */
interface Frame {
  /** The heads' age (every head is the same age). */
  age: number
  /** How many children are up. */
  children: number
  /** Children whose head is in the picture, and how many of them show grey. */
  shown: number
  grey: number
  /** Whether every grey head's pixel is APART from every other's. */
  apart: boolean
  /** Trail puffs in the picture, and how many of them changed the pixel. */
  puffsShown: number
  puffsDrawn: number
  /** Each shown head's pixel, drawn with the streamers and without. */
  pixels: string[]
  /** Each child's first head particle, WORLD space (Y up). */
  leads: [number, number, number][]
}

/** The tiles round a bog's middle that are counted: seven by seven. */
const REACH = 3

/**
 * The middle of ARTGUN's widest bog: the type-11 tile with the most type-11
 * tiles round it, so its art is the swamp's all-wet kind and the ground the
 * streamers fly out over is the bog's own flat, not a bank.
 */
const widestBog = (): { x: number; z: number } => {
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'ARTGUN.PMG'))))
  let best: { x: number; z: number; round: number } | null = null
  for (let x = -16384 + 256; x < 16384; x += 512) {
    for (let z = -16384 + 256; z < 16384; z += 512) {
      if (query.tileType(x, z) !== SWAMP_TILE || !query.isWater(x, z)) continue
      let round = 0
      for (let dx = -REACH; dx <= REACH; dx++) {
        for (let dz = -REACH; dz <= REACH; dz++) if (query.tileType(x + dx * 512, z + dz * 512) === SWAMP_TILE) round++
      }
      if (best === null || round > best.round) best = { x, z, round }
    }
  }
  if (best === null) throw new Error('ARTGUN has no bog — the map is not what this spec thinks')
  return { x: best.x, z: best.z }
}

/** The acting pig's id, by its name on the dashboard. */
const actingId = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    const name = pow.debug.hud().pig
    const face = pow.debug.faces().find((one) => one.name === name)
    if (!face) throw new Error(`no face for the acting pig ${name}`)
    return face.id
  })

/** Start watching for the streamers in the page — they change every engine
 * frame, and polling from the test would miss most of them — and resolve with
 * every frame read once their first LAST_AGE ticks are over. */
const watchTheStreamers = (page: Page): Promise<void> =>
  page.evaluate(
    ({ head, trail, lastAge, drawn, neutral, apartPx }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      type Spot = { x: number; y: number; z: number }
      type Frame = {
        age: number
        children: number
        shown: number
        grey: number
        apart: boolean
        puffsShown: number
        puffsDrawn: number
        pixels: string[]
        leads: [number, number, number][]
      }
      const w = window as unknown as { __streamers?: Promise<Frame[]> }
      w.__streamers = new Promise<Frame[]>((resolve, reject) => {
        const frames: Frame[] = []
        let look: { eye: Spot; at: Spot } | null = null
        let last = -1
        const deadline = performance.now() + 60_000
        const sample = (): void => {
          if (performance.now() >= deadline) {
            reject(new Error(`the streamers did not come and go: ${frames.length} frames seen`))
            return
          }
          // No freeze until the heads are up (the header says why): what the
          // last frame drew is read as it stands.
          if (!debug.streamers().some((one) => one.type === head)) {
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          const particles = debug.streamers()
          const heads = particles.filter((one) => one.type === head)
          if (heads.length === 0) {
            battle.pause(false)
            if (frames.length > 0) resolve(frames)
            else requestAnimationFrame(sample)
            return
          }
          const age = heads[0].age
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
          const children = new Set(particles.map((one) => one.child)).size
          // Each child's first head particle: particle 0, the one its trail follows.
          const leads = [...new Set(heads.map((one) => one.child))].map((child) => {
            const lead = heads.find((one) => one.child === child)
            if (!lead) throw new Error(`child ${child} has no head`)
            return lead
          })
          const puffs = particles.filter((one) => one.type === trail)
          if (look === null) {
            // From high above, fixed for the whole read, far enough back that the
            // spray stays in the picture as it spreads, and looking down so the
            // hills round the bog stand in nobody's way. World space, Y up.
            const at = { x: leads[0].x, y: leads[0].y, z: leads[0].z }
            look = { at, eye: { x: at.x, y: at.y + 7000, z: at.z + 700 } }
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
          const headSpots = leads.map(pixelOf).filter((one): one is [number, number] => one !== null)
          const puffSpots = puffs.map(pixelOf).filter((one): one is [number, number] => one !== null)
          const spots = [...headSpots, ...puffSpots]
          debug.paintStreamers(true)
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintStreamers(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintStreamers(true)
          battle.pause(false)

          const change = (i: number): number =>
            Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
          const greySpots: [number, number][] = []
          headSpots.forEach((spot, i) => {
            const [r, g, b] = lit[i]
            if (change(i) >= drawn && Math.max(r, g, b) - Math.min(r, g, b) <= neutral) greySpots.push(spot)
          })
          const apart = greySpots.every(([x, y], i) =>
            greySpots.every(([u, v], k) => k === i || Math.hypot(x - u, y - v) >= apartPx)
          )
          frames.push({
            age,
            children,
            shown: headSpots.length,
            grey: greySpots.length,
            apart,
            puffsShown: puffSpots.length,
            puffsDrawn: puffSpots.filter((_, i) => change(headSpots.length + i) >= drawn).length,
            pixels: headSpots.map((spot, i) => `${spot.join(',')}:${lit[i].join(',')}/${bare[i].join(',')}`),
            leads: leads.map((one): [number, number, number] => [one.x, one.y, one.z])
          })
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    },
    { head: HEAD, trail: TRAIL, lastAge: LAST_AGE, drawn: DRAWN, neutral: NEUTRAL, apartPx: APART }
  )

const streamerFrames = (page: Page): Promise<Frame[]> =>
  page.evaluate(() => {
    const w = window as unknown as { __streamers?: Promise<Frame[]> }
    if (!w.__streamers) throw new Error('nobody is watching for the streamers')
    return w.__streamers
  })

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a pig that dies in the swamp throws three to seven grey streamers', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, 'ARTGUN')
  const bog = widestBog()
  await warp(page, bog.x, bog.z, 0)
  await beginTurn(page)
  // Nobody else acts once it is down: the next side is on the keyboard, and no
  // one touches it.
  await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.hotseat) throw new Error('no battle scene is up — pow.hotseat is missing')
    pow.hotseat(true)
  })
  const id = await actingId(page)

  await watchTheStreamers(page)
  await page.evaluate((pig) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    pow.debug.fell(pig)
  }, id)
  const frames = await streamerFrames(page)

  console.log('age | children | heads shown/grey | apart | puffs shown/drawn')
  const ground = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'ARTGUN.PMG'))))
  for (const one of frames) {
    // World space is the game's turned over X: its y is the game's −y and its z the game's −z.
    console.log(
      `  heads over the ground: ${one.leads.map(([x, y, z]) => Math.round(y + ground.surface(x, -z))).join(' ')}`
    )
    console.log(
      `${one.age} | ${one.children} | ${one.shown}/${one.grey} | ${one.apart} | ${one.puffsShown}/${one.puffsDrawn} | ${one.pixels.join(' ')}`
    )
  }
  expect(frames.length, 'no frame of the streamers was read').toBeGreaterThan(0)

  // Three to seven children, every frame.
  for (const one of frames) {
    expect(one.children).toBeGreaterThanOrEqual(FEWEST)
    expect(one.children).toBeLessThanOrEqual(MOST)
  }
  // Several heads, each its own grey spot, on at least one frame. Not every one:
  // a head thrown toward the hills round the bog goes into them and is hidden
  // there (the log's "over the ground"), since nothing stops a head at the ground
  // (exe: effects/streamers.md, 0x48A6AB..0x48A7B6 has no ground test).
  const spread = frames.filter((one) => one.grey >= SEVERAL && one.apart)
  expect(spread.length, `no frame showed ${SEVERAL} heads grey and apart: ${JSON.stringify(frames)}`).toBeGreaterThan(0)
  console.log(`first spread frame: age ${spread[0].age}, ${spread.length} spread frames of ${frames.length}`)
  // …and the trail is drawn behind them.
  expect(
    frames.some((one) => one.puffsDrawn > 0),
    `no trail puff changed its pixel: ${JSON.stringify(frames)}`
  ).toBe(true)

  // …and the burnt body leaves NO BOOTS: kind 2 jumps over the block that makes
  // them (exe: damage/remains.md, 0x468335 → 0x468837). The streamers go off in
  // the same step the body comes off the scene, so it is off by now; the count
  // is the boots the scene stands up (three/remains.ts, `standing`).
  await expect
    .poll(() => page.evaluate((pig) => window.pow!.debug!.nodeAt(pig), id), { message: 'the body is off the scene' })
    .toBeNull()
  expect(await page.evaluate(() => window.pow!.debug!.remains()), 'boots after a swamp death').toBe(0)

  expect(app.errors()).toEqual([])
})
