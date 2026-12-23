// PHASE 002 — A BLAST LEAVES A SCORCH, AND IT IS ON THE CANVAS.
//
// exe: effects/blast-scorch.md (disasm repo) — a round blot of near-black dither, 74 of
// 255 strong, on the ground centred under the blast, 20 across for each point of its
// damage: a grenade's is 600. If any point of its square is water there is none, and
// SUPER TNT's stops short along +x and +z. Which blasts leave one, how big and how
// long are pinned in unit/scorch.spec.ts; here is what one comes to on the screen.
//
// A PAINT CHECK (docs/testing.md: a debug read is not a paint check): the clock is held,
// the scorch is looked at from straight above, and the same frame is drawn with the
// marks and without them. The pigs, the shadows, the effects and what the pig holds are
// off the picture for both. Where the two differ is the scorch.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap, warp, weaponOut } from '../controller'
import { chargeAndFire } from '../gauge'
import { holdClock, letClockGo } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { parsePtg } from '../../src/lib/formats/ptg'
import { GAUGE_STEP } from '../../src/lib/game/gauge'
import { buildQuery } from '../../src/lib/game/engine'
import type { TerrainQuery } from '../../src/lib/game/terrain'

type Rgb = [number, number, number]

interface Mark {
  id: number
  image: string
  x: number
  y: number
  z: number
  side: number
  opacity: number
}

/** One read of the ground: where, as a share of the side off the middle, world axes,
 * and how strong the blot is there, 0..1. */
interface Read {
  dx: number
  dz: number
  strength: number
}

const GRENADE = 19
const TNT = 37
const SUPER_TNT = 38

/** The blot's one colour, (1,1,1) of 31 (`[measured]` effects/blast-scorch.py § 5). */
const NEAR_BLACK = 255 / 31
/** exe: 0x44B361 — the alpha byte it lies at. */
const STRENGTH = 0x4a / 255

/** The gauge a grenade is lobbed at: it goes off a few hundred off, on its fuse. */
const SHORT_LOB = 6 * GAUGE_STEP

interface Ground {
  query: TerrainQuery
  objects: ReturnType<typeof parsePog>
}
const groundOf = (map: string): Ground => ({
  // With the art, which is asked about water as the tile is.
  query: buildQuery(
    parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', `${map}.PMG`))),
    parsePtg(readFileSync(path.join(GAME_DIR, 'Maps', `${map}.PTG`)))
  ),
  objects: parsePog(readFileSync(path.join(GAME_DIR, 'Maps', `${map}.POG`)))
})

/** The first spot of the map, every 256, where all of this holds: open ground `reach`
 * each way with nothing standing in it, rising no more than `steep` over it. */
function openPlace({ query, objects }: Ground, reach: number, steep: number): { x: number; z: number } {
  for (let x = -12000; x <= 12000; x += 256) {
    for (let z = -12000; z <= 12000; z += 256) {
      if (objects.some((object) => Math.max(Math.abs(object.x - x), Math.abs(object.z - z)) < reach + 300)) continue
      let [low, high, open] = [Infinity, -Infinity, true]
      for (let dx = -reach; dx <= reach && open; dx += 128) {
        for (let dz = -reach; dz <= reach && open; dz += 128) {
          const [px, pz] = [x + dx, z + dz]
          const y = query.height(px, pz)
          low = Math.min(low, y)
          high = Math.max(high, y)
          open = high - low <= steep && query.walkable(px, pz) && !query.isWater(px, pz) && !query.hasMine(px, pz)
        }
      }
      if (open) return { x, z }
    }
  }
  throw new Error('the map has no such ground')
}

/** How far in front of its layer a charge goes down (lib/game/laidCharge.ts). */
const AHEAD = 181

/** Where to lay TNT so that it lies on dry ground with a point of its scorch's grid,
 * 1000 across, on water, and where its layer can wait. */
function shoreOf({ query, objects }: Ground): { x: number; z: number; refuge: { x: number; z: number } } {
  const dry = (x: number, z: number): boolean => query.walkable(x, z) && !query.isWater(x, z) && !query.hasMine(x, z)
  const clear = (x: number, z: number): boolean => dry(x, z) && !objects.some((one) => Math.hypot(one.x - x, one.z - z) < 700)
  for (let x = -12032; x <= 12000; x += 256) {
    for (let z = -12032; z <= 12000; z += 256) {
      const round = [-160, 0, 160].every((dx) => [-160, 0, 160].every((dz) => dry(x + dx, z + AHEAD + dz)))
      if (!round || !clear(x, z)) continue
      // The edges and the tile lines between them. A charge comes to rest a few off
      // where it is laid, so the point is wet all round.
      const cuts = (centre: number): number[] => {
        const lines = [-500, 500].map((off) => centre + off)
        for (let line = Math.ceil(lines[0] / 512) * 512; line < centre + 500; line += 512) lines.push(line)
        return lines
      }
      const soaked = (px: number, pz: number): boolean => [-32, 0, 32].every((dx) => [-32, 0, 32].every((dz) => query.isWater(px + dx, pz + dz)))
      if (!cuts(x).some((px) => cuts(z + AHEAD).some((pz) => soaked(px, pz)))) continue
      for (const off of [1500, -1500]) if (clear(x + off, z)) return { x, z, refuge: { x: x + off, z } }
    }
  }
  throw new Error('the map has no such shore')
}

/** Where SUPER TNT is laid, a tile's length and a half short of a line each way so that
 * a wide strip is missing, over the evenest dry ground there is for it; and somewhere
 * its layer is out of its reach. */
function widePlace({ query, objects }: Ground): { place: { x: number; z: number }; refuge: { x: number; z: number } } {
  const HALF = 1792
  let best: { x: number; z: number; rise: number } | null = null
  // The near edges at 440 of their tile.
  for (let x = -10240 + 440 + HALF; x < 10240 - HALF; x += 512) {
    for (let z = -10240 + 440 + HALF; z < 10240 - HALF; z += 512) {
      if (objects.some((one) => Math.max(Math.abs(one.x - x), Math.abs(one.z - z)) < 500)) continue
      if (!query.walkable(x, z - AHEAD) || query.hasMine(x, z) || query.hasMine(x, z - AHEAD)) continue
      let [low, high, dry] = [Infinity, -Infinity, true]
      for (let dx = -HALF - 256; dx <= HALF + 256 && dry; dx += 128) {
        for (let dz = -HALF - 256; dz <= HALF + 256 && dry; dz += 128) {
          dry = !query.isWater(x + dx, z + dz)
          low = Math.min(low, query.height(x + dx, z + dz))
          high = Math.max(high, query.height(x + dx, z + dz))
        }
      }
      if (dry && (best === null || high - low < best.rise)) best = { x, z, rise: high - low }
    }
  }
  if (best === null) throw new Error('the map has no such ground')
  const { x, z } = best
  for (let rx = -11000; rx < 11000; rx += 256) {
    for (let rz = -11000; rz < 11000; rz += 256) {
      if (Math.max(Math.abs(rx - x), Math.abs(rz - z)) < 4000) continue
      if (query.walkable(rx, rz) && !query.isWater(rx, rz) && !query.hasMine(rx, rz) && !objects.some((one) => Math.hypot(one.x - rx, one.z - rz) < 800)) {
        return { place: { x, z: z - AHEAD }, refuge: { x: rx, z: rz } }
      }
    }
  }
  throw new Error('the map has nowhere to stand off it')
}

/** The scorches down now, and no hoof's print. */
const scorches = (page: Page): Promise<Mark[]> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.groundMarks().filter((mark) => mark.image === 'pcfx013')
  })

const flying = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades().length
  })

const takeInHand = async (page: Page, skill: number): Promise<void> => {
  const given = await page.evaluate((skill) => {
    const { pow } = window
    if (!pow || !pow.give) throw new Error('no console is up')
    return pow.give(skill)
  }, skill)
  expect(given).toBe(true)
  await weaponOut(page)
}

/** The held frame from over the mark, with the marks and without: how strong it is at
 * `across` by `across` points of a square 1.2 of its side. */
const look = async (page: Page, mark: Mark, across = 96): Promise<Read[]> => {
  const reads = await page.evaluate(
    ({ mark, across }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const at = { x: mark.x, y: mark.y, z: mark.z }
      // A hair off the vertical, so the lens has an up to turn about.
      const eye = { x: at.x, y: at.y + mark.side * 1.6, z: at.z + 0.01 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const share: [number, number][] = []
      for (let i = 0; i < across; i++) for (let j = 0; j < across; j++) share.push([1.2 * ((i + 0.5) / across - 0.5), 1.2 * ((j + 0.5) / across - 0.5)])
      const spots = share.map(([dx, dz]): [number, number] => {
        const clip = through(projection, through(view, [at.x + dx * mark.side, at.y, at.z + dz * mark.side, 1]))
        return [Math.floor(((clip[0] / clip[3] + 1) / 2) * width), Math.floor(((1 - clip[1] / clip[3]) / 2) * height)]
      })
      debug.paintPigs(false)
      debug.paintShadows(false)
      debug.paintEffects(false)
      debug.paintHeld(false)
      debug.paintGroundMarks(true)
      const lit = debug.pixelsFrom(eye, at, spots)
      debug.paintGroundMarks(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintGroundMarks(true)
      debug.paintHeld(true)
      debug.paintEffects(true)
      debug.paintShadows(true)
      debug.paintPigs(true)
      return share.map(([dx, dz], i) => ({ dx, dz, lit: lit[i], bare: bare[i] }))
    },
    { mark, across }
  )
  return reads.map(({ dx, dz, lit, bare }: { dx: number; dz: number; lit: Rgb; bare: Rgb }) => {
    const reach = bare.map((c) => c - NEAR_BLACK)
    const strength = reach.reduce((s, r, k) => s + r * (bare[k] - lit[k]), 0) / Math.max(1, reach.reduce((s, r) => s + r * r, 0))
    return { dx, dz, strength }
  })
}

/** The mean strength of the reads this picks, as a share of a full texel's. */
const cover = (reads: Read[], where: (dx: number, dz: number) => boolean): number => {
  const picked = reads.filter((one) => where(one.dx, one.dz))
  if (picked.length === 0) throw new Error('nothing was read there')
  return picked.reduce((sum, one) => sum + one.strength, 0) / picked.length / STRENGTH
}

/** Lob a grenade here and stop the clock on the step its scorch is laid, or on the one
 * it is gone with none. */
async function lobAt(page: Page, x: number, z: number, heading: number): Promise<Mark[]> {
  await takeInHand(page, GRENADE)
  await warp(page, x, z, heading)
  const before = new Set((await scorches(page)).map((one) => one.id))
  await chargeAndFire(page, SHORT_LOB)
  await expect.poll(() => flying(page), { message: 'the grenade leaves the hand' }).toBe(1)
  await expect.poll(() => flying(page), { message: 'the grenade goes off', timeout: 15_000 }).toBe(0)
  await holdClock(page)
  return (await scorches(page)).filter((one) => !before.has(one.id))
}

/** Lay a charge here, get off it before it goes up, or the turn ends in his funeral, and
 * stop the clock once it is gone. Where it lay, game space. */
async function layAndLeave(
  page: Page,
  skill: number,
  at: { x: number; z: number },
  refuge: { x: number; z: number }
): Promise<{ x: number; y: number; z: number }> {
  await takeInHand(page, skill)
  await warp(page, at.x, at.z, 0)
  await tap(page, 'fire')
  await expect.poll(() => flying(page), { message: 'the charge goes down' }).toBe(1)
  await warp(page, refuge.x, refuge.z, 0)
  const lying = (): Promise<{ x: number; y: number; z: number; fuse: number } | undefined> =>
    page.evaluate(() => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.grenades()[0]
    })
  const rested = await lying()
  if (rested === undefined) throw new Error('the charge went up before it was read')
  await expect.poll(() => flying(page), { message: 'the charge goes up', timeout: 20_000 }).toBe(0)
  await holdClock(page)
  return rested
}

test('a grenade leaves a faint round blot 600 across under it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  const place = openPlace(groundOf('CAMP'), 700, 60)
  await openBattle(page)
  const [scorch, ...more] = await lobAt(page, place.x, place.z, 0)
  expect(scorch, 'the blast left nothing').toBeDefined()
  expect(more).toEqual([])
  // exe: § Kind by kind — thirty points of 20.
  expect(scorch.side).toBe(600)
  const reads = await look(page, scorch)
  const out = (dx: number, dz: number): number => Math.hypot(dx, dz)
  // Nowhere stronger than 74 of 255: near-black laid over the ground at that.
  expect(Math.max(...reads.map((one) => one.strength)), 'the blot is on the canvas, and no stronger than it lies').toBeGreaterThan(0.75 * STRENGTH)
  expect(Math.max(...reads.map((one) => one.strength))).toBeLessThan(1.15 * STRENGTH)
  // exe: § The image, `[measured]` — 65 to 86% of the texels within 13 of the middle of
  // 64, 45 to 53% out to 26, 18% from there to 32, and almost none in the corners.
  const middle = cover(reads, (dx, dz) => out(dx, dz) < 13 / 64)
  expect(middle).toBeGreaterThan(0.6)
  expect(middle).toBeLessThan(0.95)
  const ring = cover(reads, (dx, dz) => out(dx, dz) > 14 / 64 && out(dx, dz) < 26 / 64)
  expect(ring).toBeGreaterThan(0.38)
  expect(ring).toBeLessThan(0.6)
  expect(cover(reads, (dx, dz) => out(dx, dz) > 40 / 64 && Math.max(Math.abs(dx), Math.abs(dz)) < 0.5)).toBeLessThan(0.06)
  // …and nothing at all past its square.
  const past = reads.filter((one) => Math.max(Math.abs(one.dx), Math.abs(one.dz)) > 0.505)
  expect(Math.max(...past.map((one) => Math.abs(one.strength)))).toBeLessThan(0.02)
  await letClockGo(page)
})

test('TNT on dry ground by the water leaves none', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  const ground = groundOf('CAMP')
  const shore = shoreOf(ground)
  await openBattle(page)
  const rested = await layAndLeave(page, TNT, shore, shore.refuge)
  expect(ground.query.isWater(rested.x, rested.z), 'it lay on dry ground').toBe(false)
  expect(Math.abs(rested.y - ground.query.height(rested.x, rested.z)), 'and on it, not under').toBeLessThan(100)
  // exe: effects/blast-scorch.md § The builder, 0x44C28D, 0x44C36A — one wet point
  // takes the whole mark.
  expect(await scorches(page), 'a scorch by the water').toEqual([])
  await letClockGo(page)
})

test('SUPER TNT\'s blot is cut off along +x and +z', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  const { place, refuge } = widePlace(groundOf('CAMP'))
  await openBattle(page)
  await layAndLeave(page, SUPER_TNT, place, refuge)
  const [scorch] = await scorches(page)
  expect(scorch, 'the blast left nothing').toBeDefined()
  expect(scorch.side).toBe(3584)
  // exe: § The builder, "At most eight points a side" (0x44C122, 0x44C186) — short of
  // the far edge by the near one's place in its tile. World z is the game's -z
  // (docs/facts/space-and-scale.md).
  const short = (centre: number): number => ((((centre - 1792) % 512) + 512) % 512) / 3584
  const [lackX, lackZ] = [short(scorch.x), short(-scorch.z)]
  expect(Math.min(lackX, lackZ), 'the spot was picked to lack a wide strip').toBeGreaterThan(300 / 3584)
  const reads = await look(page, scorch, 128)
  // The ground's rise moves a point a little on the picture: a margin either way.
  const slack = 0.015
  const beside = (across: number): boolean => Math.abs(across) < 0.25
  const inside = [
    cover(reads, (dx, dz) => beside(dz) && dx < 0.5 - lackX - slack && dx > 0.5 - lackX - 0.1),
    cover(reads, (dx, dz) => beside(dx) && -dz < 0.5 - lackZ - slack && -dz > 0.5 - lackZ - 0.1)
  ]
  const missing = [
    cover(reads, (dx, dz) => beside(dz) && dx > 0.5 - lackX + slack && dx < 0.5),
    cover(reads, (dx, dz) => beside(dx) && -dz > 0.5 - lackZ + slack && -dz < 0.5)
  ]
  for (const one of inside) expect(one, 'the blot up to the cut').toBeGreaterThan(0.15)
  for (const one of missing) expect(Math.abs(one), 'the strip it lacks').toBeLessThan(0.01)
  await letClockGo(page)
})
