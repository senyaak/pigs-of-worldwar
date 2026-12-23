// PHASE 002 — 50 JETPACK doused, on screen, in the app: a pack ridden into the
// water is not drawn while it sinks, and its dark smoke is.
//
// exe: weapons/jetpack-doused.md § What is on screen while the pack sinks —
// the ridden pack's draw flag `[obj+0x30]` stays 0 from 0x432557 and the douse
// arm 0x437CCE..0x437E58 never writes it; the douse finishes the grey jet 0x21
// (0x437E0B), and the dark smoke 0x22 follows the pack down (0x48A5E1..0x48A62D,
// 0x48AD9D) until it parks (0x48A607). The numbers are pinned by
// unit/jetpackDoused.spec.ts; this is the paint check (docs/testing.md: a
// debug read is not a paint check), read on a frame frozen once the pack is
// in the water ("A freeze is not free").

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { holding, tap, warp, weaponOut } from '../controller'
import { openBattle } from '../load'
import { exhaustOf } from '../packSmoke'
import type { PackSmokeDebug } from '../packSmoke'
import { picture } from '../picture'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { parsePtg } from '../../src/lib/formats/ptg'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { JETPACK_EFFECT_ID } from '../../src/lib/game/blast'
import type { BattleEvent } from '../../src/lib/game/events'
import { buildQuery } from '../../src/lib/game/engine'
import { Game } from '../../src/lib/game/game'
import { createJetpack } from '../../src/lib/game/jetpack'
import type { PackState } from '../../src/lib/game/jetpack'
import { restingY } from '../../src/lib/game/locomotion'
import { ObstacleField } from '../../src/lib/game/obstacles'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { GRID_DIP, lowestElevation } from '../../src/lib/game/waterGrid'
import { canopyOver } from '../../unit/canopyFixture'

const JETPACK = 50
/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/**
 * ESTU's west edge, facing south-east: measured (`_tmp/measure/douse-spot.ts`,
 * the engine's own jetpack over the map's own ground and boxes), the ride
 * comes down plunging into the estuary near (1649, −4721) — a douse.
 */
const FROM = { x: -11264, z: 8192, heading: (3 / 4) * Math.PI }
/**
 * ESTU's west edge again, facing −z: the ride runs straight down x = −11264,
 * held to the box's south side (0x436412..0x436498), and comes down on it at
 * z = −12288 — on a tile of type 4 with the water bit whose art is DRY there,
 * so the exe lands it (senyaak/pigs-of-worldwar#616).
 */
const CLAMP = { x: -11264, z: -8192, heading: Math.PI }

type Spot = { x: number; y: number; z: number }
type Part = 'worn' | 'exhaust' | 'pack'

interface Drawn {
  worn: { name: string; x: number; y: number; z: number; radius: number; bone: number } | null
  pack: { name: string; x: number; y: number; z: number; radius: number } | null
}

interface Debug extends PackSmokeDebug {
  jetpackDrawn(): Drawn
  jetpack(): PackState | null
  paintJetpack(part: Exclude<Part, 'exhaust'>, live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
  paintWater(live: boolean): void
  sounds(): string[]
}

const drawn = (page: Page): Promise<Drawn> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.jetpackDrawn())

const pack = (page: Page): Promise<PackState | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.jetpack())

const sounds = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.sounds())

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    ;(window as unknown as { pow: { battle: { pause(on: boolean): boolean } } }).pow.battle.pause(wanted)
  }, wanted)

/**
 * The frozen frame drawn with one of the jetpack's pictures and without it,
 * from six sides in turn, at a grid of pixels over where `at` projects: the
 * most pixels any one side saw change, of how many it looked at.
 */
const withAndWithout = (page: Page, part: Part, at: Spot, radius: number): Promise<{ spots: number; changed: number }> =>
  page.evaluate(
    ({ part, at, radius }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      const distance = radius * 4 + 60
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      let best = { spots: 0, changed: 0 }
      for (let side = 0; side < 6; side++) {
        const turn = (side / 6) * 2 * Math.PI
        const eye = { x: at.x + Math.cos(turn) * distance, y: at.y + distance * 0.4, z: at.z + Math.sin(turn) * distance }
        const { view, projection, width, height } = debug.lensFrom(eye, at)
        const toPixel = (point: number[]): [number, number] => {
          const clip = through(projection, through(view, [...point, 1]))
          return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
        }
        const [cx, cy] = toPixel([at.x, at.y, at.z])
        const [, top] = toPixel([at.x, at.y + radius, at.z])
        const reach = Math.max(4, Math.abs(cy - top) / 2)
        const spots: [number, number][] = []
        for (let dy = -4; dy <= 4; dy++) {
          for (let dx = -4; dx <= 4; dx++) {
            const x = Math.round(cx + (dx / 4) * reach)
            const y = Math.round(cy + (dy / 4) * reach)
            if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
          }
        }
        const paint = (live: boolean): void => {
          if (part === 'exhaust') debug.paintPackSmoke(live)
          else debug.paintJetpack(part, live)
        }
        paint(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        paint(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        paint(true)
        let changed = 0
        for (let i = 0; i < spots.length; i++) {
          const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
          if (gap > 30) changed++
        }
        if (best.spots === 0 || changed > best.changed) best = { spots: spots.length, changed }
      }
      return best
    },
    { part, at, radius }
  )

/**
 * The frozen frame from straight above `at`, `over` higher: the pixels over
 * where a circle of `radius` round it projects, read with the jetpack's
 * particles drawn and without them, once with the water grid on the picture
 * and once with it off — how many change each time, of how many read.
 */
const smokeFromAbove = (
  page: Page,
  at: Spot,
  radius: number,
  over: number
): Promise<{ spots: number; withGrid: number; withoutGrid: number }> =>
  page.evaluate(
    ({ at, radius, over }) => {
      const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
      // A hair off the vertical for the lens's up.
      const eye = { x: at.x, y: at.y + over, z: at.z + 1 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const toPixel = (point: number[]): [number, number] => {
        const clip = through(projection, through(view, [...point, 1]))
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const [cx, cy] = toPixel([at.x, at.y, at.z])
      const [ex] = toPixel([at.x + radius, at.y, at.z])
      const reach = Math.max(4, Math.abs(ex - cx))
      const spots: [number, number][] = []
      for (let dy = -6; dy <= 6; dy++) {
        for (let dx = -6; dx <= 6; dx++) {
          const x = Math.round(cx + (dx / 6) * reach)
          const y = Math.round(cy + (dy / 6) * reach)
          if (x >= 0 && y >= 0 && x < width && y < height) spots.push([x, y])
        }
      }
      const changed = (): number => {
        debug.paintPackSmoke(true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug.paintPackSmoke(false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintPackSmoke(true)
        let count = 0
        for (let i = 0; i < spots.length; i++) {
          const gap = Math.abs(lit[i][0] - bare[i][0]) + Math.abs(lit[i][1] - bare[i][1]) + Math.abs(lit[i][2] - bare[i][2])
          if (gap > 30) count++
        }
        return count
      }
      const withGrid = changed()
      debug.paintWater(false)
      const withoutGrid = changed()
      debug.paintWater(true)
      return { spots: spots.length, withGrid, withoutGrid }
    },
    { at, radius, over }
  )

const MAPS = path.join(GAME_DIR, 'Maps')
const estuTiles = () => parsePmg(readFileSync(path.join(MAPS, 'ESTU.PMG')))

/** ESTU's ground as the engine builds it: the tiles AND the art, whose texels
 * are the water test's verdict (lib/game/engine.ts `buildQuery`). */
const estu = (): TerrainQuery => buildQuery(estuTiles(), parsePtg(readFileSync(path.join(MAPS, 'ESTU.PTG'))))

/** The headless ride: the engine's own jetpack over the map's own ground and
 * boxes, the pilot alone on it. Every event it says, in order. */
const ride = (from: { x: number; z: number; heading: number }): BattleEvent[] => {
  const query = estu()
  const field = new ObstacleField(parsePog(readFileSync(path.join(MAPS, 'ESTU.POG'))))
  expect(query.isWater(from.x, from.z), 'the take-off is on dry ground').toBe(false)
  const game = new Game({ players: [{ name: 'A', pigNames: ['pilot'] }], spawns: [{ x: from.x, z: from.z, heading: from.heading, pigClass: 4 }] })
  const pig = game.players[0].pigs[0]
  pig.position = { x: from.x, y: restingY(query, from.x, from.z), z: from.z }
  pig.heading = from.heading
  const heard: BattleEvent[] = []
  const jetpack = createJetpack(
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      query,
      mines: { tread: () => false },
      knock: () => {},
      obstacles: field,
      crates: { touching: () => null, touched: () => {} },
      canopy: canopyOver(query)
    },
    (event) => heard.push(event)
  )
  expect(jetpack.begin(pig, AIM_45)).toBe(true)
  const over = (): boolean => heard.some((event) => event.kind === 'doused' || event.kind === 'blasted')
  for (let k = 0; k < 400 && !over(); k++) jetpack.update(FRAME_SECONDS)
  return heard
}

test('from ESTU’s west edge the engine’s own ride comes down in the estuary and is doused', () => {
  const kinds = ride(FROM).map((event) => event.kind)
  expect(kinds, 'the douse, 0x437CCE').toContain('doused')
  expect(kinds).not.toContain('blasted')
})

test('ridden to ESTU’s south clamp line, the headless pack bursts there, as the app’s does', () => {
  // Why: the tile under the clamp line passes the type gate and carries the
  // water bit, but its art is dry there, so IsInWater says no and the contact
  // takes the land path. exe: weapons/fire/water-arm-types.md, 0x437BED (type
  // 4) and 0x437C74..0x437C7E (IsInWater not wet → 0x437F1D); water/mask.md,
  // 0x4A6FA0 and dll 0x10010210 (the bit a prefilter, the art the verdict).
  const query = estu()
  expect(query.tileType(CLAMP.x, -12288), 'the type gate passes').toBe(4)
  // The tiles alone, with no art to ask: the water bit decides, and it is set.
  expect(new TerrainQuery(estuTiles()).isWater(CLAMP.x, -12288), 'the water bit is set').toBe(true)
  expect(query.isWater(CLAMP.x, -12288), 'the art is dry there').toBe(false)
  const heard = ride(CLAMP)
  expect(heard.map((event) => event.kind), 'no douse: the ground there is not water to the exe').not.toContain('doused')
  const burst = heard.find((event) => event.kind === 'blasted')
  if (burst === undefined || burst.kind !== 'blasted') throw new Error('the pack never burst')
  // exe: weapons/jetpack.md, 0x434E48 — the landing's burst, effect 0x52.
  expect(burst.effect).toBe(JETPACK_EFFECT_ID)
  // exe: weapons/jetpack.md, 0x436412..0x436498 — held to the ±12288 box.
  expect(burst.at.x).toBeCloseTo(CLAMP.x, 6)
  expect(burst.at.z).toBe(-12288)
})

test('a pack ridden into the water is not drawn while it sinks, and its dark smoke is', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  await warp(page, FROM.x, FROM.z, FROM.heading)

  expect(await give(page, JETPACK)).toBe(true)
  await expect.poll(() => holding(page)).toBe(JETPACK)
  await weaponOut(page)
  await tap(page, 'fire')
  // Watch the ride go into the water: the douse sets the sink counter to 25
  // (0x437D34), a second of frames to catch it in.
  await expect
    .poll(async () => (await pack(page))?.sinking ?? 0, { message: 'the pack is doused', timeout: 20_000, intervals: [40] })
    .toBeGreaterThan(0)

  await pause(page, true)
  try {
    const doused = await pack(page)
    if (doused === null || doused.sinking === 0) throw new Error('the pack was gone before the freeze')
    expect(doused.cut, 'ridden into the water, not let go').toBe(false)
    const seen = await drawn(page)
    // 0x432557, 0x437CCE..0x437E58 — nothing draws the pack itself…
    expect(seen.pack, 'the doused pack is not drawn').toBeNull()
    // …while the dark smoke 0x22 is laid after it (0x48A5E1..0x48A62D).
    const exhaust = await exhaustOf(page)
    if (exhaust === null) throw new Error('no smoke is drawn on the doused pack')
    const radius = Math.min(exhaust.radius, 400)
    const smoke = await withAndWithout(page, 'exhaust', exhaust, radius)
    expect(smoke.changed, `pixels the smoke changes, of ${smoke.spots}`).toBeGreaterThan(smoke.spots / 8)
    await picture(page, { x: exhaust.x + 1200, y: exhaust.y + 700, z: exhaust.z + 900 }, exhaust, 'doused.png')
    // …and nothing of a pack is there to take off the picture.
    const none = await withAndWithout(page, 'pack', exhaust, radius)
    expect(none.changed, 'pixels a pack changes').toBe(0)
  } finally {
    await pause(page, false)
  }

  // exe: 0x435FF0, 0x48A607 — the pack gone, 0x22 parks and its last smoke
  // ages out in twenty frames (0x48A780..0x48A791).
  await expect.poll(() => exhaustOf(page), { message: 'the smoke fades out', timeout: 10_000 }).toBeNull()
  expect(app.errors()).toEqual([])
})

test('#675 R4 the doused pack’s dark smoke under the water grid is not drawn', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // exe: weapons/jetpack-doused.md § How much of that line the water shows —
  // a puff is drawn at its own depth, z-tested LESSEQUAL (0x489DA4, flags
  // 0x5A), after the flush has drawn the depth-writing water grid first (dll
  // 0x10003505): a puff deeper than the grid is behind it and not drawn.
  // ESTU's grid lies 256 (exe) under its lowest vertex (dll 0x1000B39B..0x1000B3A7,
  // `GRID_DIP`); the estuary's water 384 (exe) over it.
  const grid = lowestElevation(estuTiles()) - GRID_DIP
  await openBattle(page, 'ESTU')
  await warp(page, FROM.x, FROM.z, FROM.heading)
  expect(await give(page, JETPACK)).toBe(true)
  await expect.poll(() => holding(page)).toBe(JETPACK)
  await weaponOut(page)
  await tap(page, 'fire')
  await expect
    .poll(async () => (await pack(page))?.doused ?? false, { message: 'the pack is doused', timeout: 20_000, intervals: [40] })
    .toBe(true)
  // The pack sinks 25 steps and is gone (0x435FF0); 0x22 parks and its last
  // puffs, the deepest, age out by the 43rd step (0x48A780..0x48A791). Freeze
  // once every puff still up lies deeper than the grid.
  await expect
    .poll(
      async () => {
        if ((await pack(page)) !== null) return false
        const exhaust = await exhaustOf(page)
        if (exhaust === null) throw new Error('the smoke was gone before it all lay under the grid')
        return exhaust.y + exhaust.radius < grid
      },
      { message: 'every puff left lies under the grid', timeout: 5_000, intervals: [20] }
    )
    .toBe(true)
  await pause(page, true)
  try {
    const exhaust = await exhaustOf(page)
    if (exhaust === null) throw new Error('the smoke was gone before the freeze')
    expect(exhaust.y + exhaust.radius, 'the puffs lie under the grid').toBeLessThan(grid)
    const seen = await smokeFromAbove(page, exhaust, Math.max(exhaust.radius, 200), 2000)
    // With the grid on the picture, nothing of the smoke shows…
    expect(seen.withGrid, `pixels the smoke changes over the grid, of ${seen.spots}`).toBe(0)
    // …and it is the grid that hides it: off the picture, the smoke is there.
    expect(seen.withoutGrid, `pixels the smoke changes with no grid, of ${seen.spots}`).toBeGreaterThan(0)
  } finally {
    await pause(page, false)
  }
  expect(app.errors()).toEqual([])
})

test('ridden to ESTU’s south clamp line in the app, the pack bursts there and is not doused', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  await warp(page, CLAMP.x, CLAMP.z, CLAMP.heading)
  expect(await give(page, JETPACK)).toBe(true)
  await expect.poll(() => holding(page)).toBe(JETPACK)
  await weaponOut(page)
  await tap(page, 'fire')
  // Watched every 40 ms: a douse would hold the pack for 25 frames of
  // sinking (0x437D34), a second, so it cannot slip between two reads.
  const seen: { last: PackState | null; sank: boolean } = { last: null, sank: false }
  await expect
    .poll(
      async () => {
        const now = await pack(page)
        if (now !== null) {
          seen.last = now
          if (now.doused) seen.sank = true
        }
        return seen.last !== null && now === null
      },
      { message: 'the pack came down', timeout: 20_000, intervals: [40] }
    )
    .toBe(true)
  const last = seen.last
  if (last === null) throw new Error('the pack was never seen')
  expect(seen.sank, 'no douse: the art under the clamp line is dry (0x437C74 → 0x437F1D)').toBe(false)
  // exe: weapons/jetpack.md, 0x436412..0x436498 — held to the ±12288 box.
  expect(last.z).toBe(-12288)
  // exe: weapons/jetpack.md, 0x434E66 — the landing's boom, sound 13 E_1000P.
  expect(await sounds(page)).toContain('E_1000P')
  expect(app.errors()).toEqual([])
})
