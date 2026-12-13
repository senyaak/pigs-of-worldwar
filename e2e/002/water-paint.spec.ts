// PHASE 002 — CAMP'S WATER ON THE CANVAS (#550).
//
// `[exe]` `water/drawing.md` in the disasm repo: the ground batcher skips
// every tile of kind-2 art (dll 0x10003892), and the water grid, drawn first
// of the world (dll 0x10003505), shows through the hole — `wat02` times the
// diffuse, half over what lies behind (dll 0x1000B649..0x1000B676), blue, or
// green once the run has met a swamp (dll 0x1000B3CB). The ground, never
// lower than the lowest vertex, is drawn after it and in front of it.
//
// THE PAINT CHECK (docs/testing.md): three looks from straight above, each
// drawn twice in one task — the grid taken off the picture, and put back —
// and the same pixels read both times:
//
// - the middle of CAMP's pond (a kind-2 tile with open water two tiles in
//   every way): nearly every pixel changes with the grid, so no ground is
//   drawn there and the grid is seen; and what the grid adds, the drawn
//   pixel less the half of what lies behind it, is the run's tint — blue
//   over red and green, or green over blue and red;
// - one of the ten tiles of CAMP's raised channel, 1216 stored: the same
//   hole, the grid seen far below;
// - a plain dry tile beside the pond: not one pixel changes, the ground
//   covering the grid.

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import { HEIGHT_SCALE } from '../../src/lib/game/terrain'
import { SOLID_KIND, WATER_KIND, textureKind } from '../../src/lib/game/watermask'
import { WATER_TINT } from '../../src/lib/game/waterGrid'

type Rgb = readonly [number, number, number]

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))
const BLOCKS = parsePmg(mapFile('CAMP.PMG'))
const TEXTURES = parsePtg(mapFile('CAMP.PTG'))
const MIN_X = Math.min(...BLOCKS.map((block) => block.x))
const MIN_Z = Math.min(...BLOCKS.map((block) => block.z))

interface Tile {
  col: number
  row: number
  kind: number
  texture: number
  corners: number[]
}

/** CAMP's 64×64 tiles, [row][col], with their art's kind and stored corners. */
const GRID: Tile[][] = Array.from({ length: 64 }, () => [])
for (const block of BLOCKS) {
  block.tiles.forEach((tile, i) => {
    const r = Math.floor(i / 4)
    const c = i % 4
    const row = (block.z - MIN_Z) / 512 + r
    const col = (block.x - MIN_X) / 512 + c
    const corners = [
      [r, c],
      [r, c + 1],
      [r + 1, c],
      [r + 1, c + 1]
    ].map(([rr, cc]) => block.heights[rr * 5 + cc])
    GRID[row][col] = { col, row, kind: textureKind(TEXTURES[tile.texture].palette), texture: tile.texture, corners }
  })
}
const ringOf = (tile: Tile, reach: number, kind: number): boolean => {
  for (let dr = -reach; dr <= reach; dr++) {
    for (let dc = -reach; dc <= reach; dc++) {
      const one = GRID[tile.row + dr]?.[tile.col + dc]
      if (one === undefined || one.kind !== kind) return false
    }
  }
  return true
}
const ALL = GRID.flat()
/** The pond's middle: open water two tiles in every way, at 128. */
const POND = ALL.find((tile) => ringOf(tile, 2, WATER_KIND) && tile.corners.every((h) => h === 128))
/** A tile of the raised channel (`water/drawing.md` § The grid on the shipped maps). */
const CHANNEL = ALL.find((tile) => tile.texture === 44 && tile.corners.every((h) => h === 1216))
/** Dry ground near the pond, dry a tile every way, within six tiles of POND. */
const BANK = POND
  ? ALL.find((tile) => ringOf(tile, 1, SOLID_KIND) && Math.max(Math.abs(tile.col - POND.col), Math.abs(tile.row - POND.row)) <= 6)
  : undefined

/** How far over the tile the eye stands, and how many pixels a side are read. */
const OVER = 700
const SPOTS = 7
/** A pixel moves when its channels differ by this much in all (two draws of the
 * same frozen world are otherwise the same to the last bit). */
const MOVED = 15
/** At least this share of the pond's and the channel's pixels change with the grid. */
const THROUGH = 0.9

interface Reading {
  bare: Rgb[]
  drawn: Rgb[]
  green: boolean
}

/** The tile from straight above, its middle 256 square read on a grid: once
 * with the grid off the picture, once with it on, in one task. */
function read(page: Page, tile: Tile): Promise<Reading> {
  const elevation = tile.corners[0] * HEIGHT_SCALE
  const x = MIN_X + (tile.col + 0.5) * 512
  const z = MIN_Z + (tile.row + 0.5) * 512
  // Game (x, y, z) is world (x, −y, −z); a hair off the vertical for the lens's up.
  const eye = { x, y: elevation + OVER, z: -z + 1 }
  const at = { x, y: elevation, z: -z }
  return page.evaluate(
    ({ eye, at, count }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const debug = pow.debug
      const lens = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const screen = (wx: number, wz: number): [number, number] => {
        const clip = through(lens.projection, through(lens.view, [wx, at.y, wz, 1]))
        return [((clip[0] / clip[3] + 1) / 2) * lens.width, ((1 - clip[1] / clip[3]) / 2) * lens.height]
      }
      const low = screen(at.x - 128, at.z - 128)
      const high = screen(at.x + 128, at.z + 128)
      const spots: [number, number][] = []
      for (let i = 0; i < count; i++) {
        for (let j = 0; j < count; j++) {
          spots.push([
            Math.round(low[0] + ((high[0] - low[0]) * i) / (count - 1)),
            Math.round(low[1] + ((high[1] - low[1]) * j) / (count - 1))
          ])
        }
      }
      debug.paintWater(false)
      const bare = debug.pixelsFrom(eye, at, spots)
      debug.paintWater(true)
      const drawn = debug.pixelsFrom(eye, at, spots)
      return { bare, drawn, green: debug.water().green }
    },
    { eye, at, count: SPOTS }
  )
}

const apart = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
const changed = (reading: Reading): number =>
  reading.drawn.filter((pixel, i) => apart(pixel, reading.bare[i]) >= MOVED).length

test('R1 R2 (#550) CAMP\'s pond and channel show the grid through the ground; its dry bank hides it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  if (!POND || !CHANNEL || !BANK) throw new Error('CAMP has its pond, its channel and a dry bank')
  await openBattle(page)
  const built = await page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.water()
  })
  // exe: dll 0x100027B6..0x100027C1 — CAMP's art of kind 1 and 2 builds the grid.
  expect(built.drawn, 'CAMP builds its water grid').toBe(true)

  const pond = await read(page, POND)
  const total = SPOTS * SPOTS
  test.info().annotations.push({ type: 'pond', description: `tile ${POND.col},${POND.row}: ${changed(pond)} of ${total} pixels change with the grid` })
  // exe: dll 0x10003892 — no ground over kind-2 art, so the grid is what is seen.
  expect(changed(pond), 'the pond shows the grid').toBeGreaterThanOrEqual(total * THROUGH)
  // exe: dll 0x1000B649..0x1000B676 — what the grid adds over what lies behind,
  // (drawn − (1 − a)·behind) / a, is wat02 times the run's tint.
  const alpha = WATER_TINT.a / 255
  const added = [0, 1, 2].map((k) =>
    pond.drawn.reduce((sum, pixel, i) => sum + (pixel[k] - (1 - alpha) * pond.bare[i][k]) / alpha, 0)
  )
  test.info().annotations.push({ type: 'tint', description: `added r ${added[0].toFixed(0)} g ${added[1].toFixed(0)} b ${added[2].toFixed(0)}, green ${pond.green}` })
  if (pond.green) {
    expect(added[1], 'green over red').toBeGreaterThan(added[0])
    expect(added[1], 'green over blue').toBeGreaterThan(added[2])
  } else {
    expect(added[2], 'blue over red').toBeGreaterThan(added[0])
    expect(added[2], 'blue over green').toBeGreaterThan(added[1])
  }

  // exe: water/drawing.md § The grid on the shipped maps — the channel is a
  // hole too, the grid 2560 under it in the exe's doubled space.
  const channel = await read(page, CHANNEL)
  test.info().annotations.push({ type: 'channel', description: `tile ${CHANNEL.col},${CHANNEL.row}: ${changed(channel)} of ${total} pixels change with the grid` })
  expect(changed(channel), 'the channel shows the grid').toBeGreaterThanOrEqual(total * THROUGH)

  // exe: dll 0x10003505 before 0x10003B92 — the ground is drawn after the grid
  // and in front of it.
  const bank = await read(page, BANK)
  expect(changed(bank), `the dry bank at ${BANK.col},${BANK.row} hides the grid`).toBe(0)
  expect(app.errors()).toEqual([])
})
