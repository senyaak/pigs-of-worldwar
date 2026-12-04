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
import { holding, tap, warp } from '../controller'
import { openBattle } from '../load'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { Game } from '../../src/lib/game/game'
import { createJetpack } from '../../src/lib/game/jetpack'
import type { PackState } from '../../src/lib/game/jetpack'
import { restingY } from '../../src/lib/game/locomotion'
import { ObstacleField } from '../../src/lib/game/obstacles'
import { TerrainQuery } from '../../src/lib/game/terrain'

const JETPACK = 50
/** 45° in the aim's own units, the jetpack's floor (lib/game/aim.ts). */
const AIM_45 = 512
/**
 * ESTU's west edge, facing south-east: measured (`_tmp/measure/douse-spot.ts`,
 * the engine's own jetpack over the map's own ground and boxes), the ride
 * comes down plunging into the estuary near (1649, −4721) — a douse. (The
 * map's edge is no good: the ride holds to the box there, 0x436412..0x436498,
 * and the app's world meets something on that line the measurement does not
 * carry: senyaak/pigs-of-worldwar#616.)
 */
const FROM = { x: -11264, z: 8192, heading: (3 / 4) * Math.PI }

type Spot = { x: number; y: number; z: number }
type Part = 'worn' | 'exhaust' | 'pack'

interface Drawn {
  worn: { name: string; x: number; y: number; z: number; radius: number; bone: number } | null
  exhaust: { x: number; y: number; z: number; radius: number; count: number } | null
  pack: { name: string; x: number; y: number; z: number; radius: number } | null
}

interface Debug {
  jetpackDrawn(): Drawn
  jetpack(): PackState | null
  paintJetpack(part: Part, live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): [number, number, number][]
}

const drawn = (page: Page): Promise<Drawn> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.jetpackDrawn())

const pack = (page: Page): Promise<PackState | null> =>
  page.evaluate(() => (window as unknown as { pow: { debug: Debug } }).pow.debug.jetpack())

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
        debug.paintJetpack(part, true)
        const lit = debug.pixelsFrom(eye, at, spots)
        debug.paintJetpack(part, false)
        const bare = debug.pixelsFrom(eye, at, spots)
        debug.paintJetpack(part, true)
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

test('from ESTU’s west edge the engine’s own ride comes down in the estuary and is doused', () => {
  const maps = path.join(GAME_DIR, 'Maps')
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(maps, 'ESTU.PMG'))))
  const field = new ObstacleField(parsePog(readFileSync(path.join(maps, 'ESTU.POG'))))
  expect(query.isWater(FROM.x, FROM.z), 'the take-off is on dry ground').toBe(false)
  const game = new Game({ players: [{ name: 'A', pigNames: ['pilot'] }], spawns: [{ x: FROM.x, z: FROM.z, heading: FROM.heading, pigClass: 4 }] })
  const pig = game.players[0].pigs[0]
  pig.position = { x: FROM.x, y: restingY(query, FROM.x, FROM.z), z: FROM.z }
  pig.heading = FROM.heading
  const kinds: string[] = []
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
      crates: { touching: () => null, touched: () => {} }
    },
    (event) => kinds.push(event.kind)
  )
  expect(jetpack.begin(pig, AIM_45)).toBe(true)
  for (let k = 0; k < 400 && !kinds.includes('doused') && !kinds.includes('blasted'); k++) jetpack.update(FRAME_SECONDS)
  expect(kinds, 'the douse, 0x437CCE').toContain('doused')
  expect(kinds).not.toContain('blasted')
})

test('a pack ridden into the water is not drawn while it sinks, and its dark smoke is', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  await warp(page, FROM.x, FROM.z, FROM.heading)

  expect(await give(page, JETPACK)).toBe(true)
  await expect.poll(() => holding(page)).toBe(JETPACK)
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
    if (seen.exhaust === null) throw new Error('no smoke is drawn on the doused pack')
    const radius = Math.min(seen.exhaust.radius, 400)
    const smoke = await withAndWithout(page, 'exhaust', seen.exhaust, radius)
    expect(smoke.changed, `pixels the smoke changes, of ${smoke.spots}`).toBeGreaterThan(smoke.spots / 8)
    // …and nothing of a pack is there to take off the picture.
    const none = await withAndWithout(page, 'pack', seen.exhaust, radius)
    expect(none.changed, 'pixels a pack changes').toBe(0)
  } finally {
    await pause(page, false)
  }

  // exe: 0x435FF0, 0x48A607 — the pack gone, 0x22 parks and its last smoke
  // ages out in twenty frames (0x48A780..0x48A791).
  await expect.poll(async () => (await drawn(page)).exhaust, { message: 'the smoke fades out', timeout: 10_000 }).toBeNull()
  expect(app.errors()).toEqual([])
})
