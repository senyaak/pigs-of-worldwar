// PHASE 002 — THE GROUND IS MAGNIFIED BILINEARLY (#354).
//
// `[exe]` objects/prop-texturing.md § The states it is drawn under: the
// library writes MAGFILTER and MINFILTER once each, both LINEAR, at start-up
// only (dll 0x10006521, 0x10006535, in dll 0x10006380), and no other filter
// write in its code, so one state draws everything; the ground is drawn by that
// library (terrain/notes.md, the draw loop near dll 0x100037A0). So a ground
// texture seen close up shades smoothly from one texel to the next.
//
// THE PAINT CHECK (docs/testing.md): one of CAMP's plain, dry tiles is looked
// at from straight above and close, where one texel of its art covers dozens
// of pixels, and the canvas is read pixel by pixel along the line from the
// centre of one texel to the centre of its neighbour, the pair of the art's
// own texels with the most contrast. Magnified LINEAR, the colour runs from
// one end to the other as a ramp: every pixel of the middle of that line lies
// between the two ends' colours, and no single pixel step carries much of the
// change. Magnified NEAREST, it is a step: one pixel step carries all of it,
// and the middle's pixels are one end or the other.

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { parsePmg, tileUvs } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { parsePtg } from '../../src/lib/formats/ptg'
import type { Tim } from '../../src/lib/formats/tim'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { texelIsWater } from '../../src/lib/game/watermask'
import type { DebugHooks } from '../../src/renderer/src/input/pow'
import { TILE_CORNERS } from '../../src/renderer/src/three/terrain'

const TILE = 512

/** World space, Y up: the battle's root is game space turned half about x. */
type Vector = readonly [number, number, number]

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))

const luminance = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b

const texelLuminance = (art: Tim, tx: number, ty: number): number => {
  const at = (ty * art.width + tx) * 4
  return luminance(art.rgba[at], art.rgba[at + 1], art.rgba[at + 2])
}

/** A pair of neighbouring texels of one tile's art, and the tile. */
interface Pair {
  col: number
  row: number
  x0: number
  z0: number
  rotateFlip: number
  art: Tim
  from: [number, number]
  to: [number, number]
  contrast: number
}

/** Nothing stands this near a tile's centre that could come between the eye
 * and the ground: no prop, no pig's marker (CAMP.POG). */
const CLEAR = 768

/**
 * Over CAMP's plain tiles — no water, mine or wall bit, no watery texel in the
 * art, nothing placed near — the two neighbouring texels of a tile's art that
 * differ most, along a row or a column.
 */
function sharpestPair(query: TerrainQuery, textures: Tim[]): Pair | null {
  const objects = parsePog(mapFile('CAMP.POG'))
  let best: Pair | null = null
  for (let tx = 8; tx < 56; tx++) {
    for (let tz = 8; tz < 56; tz++) {
      const x0 = (tx - 32) * TILE
      const z0 = (tz - 32) * TILE
      const cx = x0 + TILE / 2
      const cz = z0 + TILE / 2
      const tile = query.tileAddress(cx, cz)
      if (tile === null || (tile.type & 0xe0) !== 0 || !query.walkable(cx, cz)) continue
      if (query.surface(cx, cz) !== query.height(cx, cz)) continue
      if (objects.some((object) => Math.hypot(object.x - cx, object.z - cz) < CLEAR)) continue
      const art = textures[tile.texture]
      if (art === undefined) continue
      let watery = false
      for (let i = 0; i < art.width * art.height; i++) if (texelIsWater(art, i)) watery = true
      if (watery) continue
      for (let y = 0; y < art.height; y++) {
        for (let x = 0; x < art.width; x++) {
          const here = texelLuminance(art, x, y)
          const steps: [number, number][] = [
            [x + 1, y],
            [x, y + 1]
          ]
          for (const [nx, ny] of steps) {
            if (nx >= art.width || ny >= art.height) continue
            const contrast = Math.abs(texelLuminance(art, nx, ny) - here)
            if (best !== null && contrast <= best.contrast) continue
            best = { col: tile.col, row: tile.row, x0, z0, rotateFlip: tile.rotateFlip, art, from: [x, y], to: [nx, ny], contrast }
          }
        }
      }
    }
  }
  return best
}

/** Where a texel's centre lies on its tile, world space: the tile's UVs are
 * affine in (a, b) (lib/formats/pmg.ts `tileUvs`), inverted here; the ground
 * there stands at `TerrainQuery.height`, game Y-down. */
function texelCentre(query: TerrainQuery, pair: Pair, [tx, ty]: [number, number]): Vector {
  const [uv00, uv10, uv01] = tileUvs(pair.rotateFlip, TILE_CORNERS)
  const u = (tx + 0.5) / pair.art.width - uv00[0]
  const v = (ty + 0.5) / pair.art.height - uv00[1]
  const m = [uv10[0] - uv00[0], uv01[0] - uv00[0], uv10[1] - uv00[1], uv01[1] - uv00[1]]
  const det = m[0] * m[3] - m[1] * m[2]
  const a = (m[3] * u - m[1] * v) / det
  const b = (m[0] * v - m[2] * u) / det
  const x = pair.x0 + a * TILE
  const z = pair.z0 + b * TILE
  return [x, -query.height(x, z), -z]
}

/** A point through a column-major matrix. */
const through = (m: readonly number[], v: readonly number[]): number[] =>
  [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])

interface Look {
  eye: { x: number; y: number; z: number }
  at: { x: number; y: number; z: number }
}

const lensFrom = (page: Page, look: Look): Promise<ReturnType<DebugHooks['lensFrom']>> =>
  page.evaluate(({ eye, at }) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.lensFrom(eye, at)
  }, look)

const pixelsFrom = (page: Page, look: Look, spots: readonly (readonly [number, number])[]): Promise<[number, number, number][]> =>
  page.evaluate(
    ({ eye, at, spots: wanted }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.pixelsFrom(eye, at, wanted)
    },
    { ...look, spots }
  )

/** How high above the pair the eye stands: a texel, 16 units, comes out about
 * a hundred pixels across under the chase's 45° lens. */
const ABOVE = 120
/** …and a little off the vertical, so the look has an up. */
const ASIDE = 10

/** The fewest pixels between the two texel centres for the line to be read. */
const LEGIBLE = 24
/** The least the two ends must differ on the screen, in luminance. */
const CONTRAST = 20
/** The middle of the line, as fractions of it: magnified NEAREST, the step at
 * the texel edge (the half) leaves these pixels at one end or the other. */
const MIDDLE: [number, number] = [0.3, 0.7]
/** …where a ramp's pixels lie this far inside the two ends, as a fraction of
 * the change between them: well clear of either, under the sRGB curve too. */
const INSIDE = 0.1
/** The most of the change one pixel step may carry: a step carries all of it. */
const STEEPEST = 0.35

test('R1 (#354) a ground texel edge seen close up is drawn as a ramp, not a step', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const textures = parsePtg(mapFile('CAMP.PTG'))
  const pair = sharpestPair(query, textures)
  if (pair === null) throw new Error('CAMP has no plain tile clear of every prop')

  const from = texelCentre(query, pair, pair.from)
  const to = texelCentre(query, pair, pair.to)
  const middle: Vector = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2]
  const look: Look = {
    eye: { x: middle[0], y: middle[1] + ABOVE, z: middle[2] + ASIDE },
    at: { x: middle[0], y: middle[1], z: middle[2] }
  }
  const lens = await lensFrom(page, look)
  const screen = (world: Vector): [number, number] => {
    const clip = through(lens.projection, through(lens.view, [...world, 1]))
    return [((clip[0] / clip[3] + 1) / 2) * lens.width, ((1 - clip[1] / clip[3]) / 2) * lens.height]
  }
  const start = screen(from)
  const end = screen(to)
  const length = Math.hypot(end[0] - start[0], end[1] - start[1])
  expect(length, 'pixels between the two texel centres').toBeGreaterThanOrEqual(LEGIBLE)

  // One sample a pixel along the line, its ends included.
  const count = Math.floor(length)
  const spots: [number, number][] = []
  for (let i = 0; i <= count; i++) {
    const f = i / count
    spots.push([
      Math.floor(start[0] + (end[0] - start[0]) * f),
      Math.floor(start[1] + (end[1] - start[1]) * f)
    ])
  }
  const line = (await pixelsFrom(page, look, spots)).map(([r, g, b]) => luminance(r, g, b))
  const first = line[0]
  const last = line[line.length - 1]
  const change = last - first
  const along = line.map((value) => (value - first) / change)
  let steepest = 0
  for (let i = 1; i < along.length; i++) steepest = Math.max(steepest, Math.abs(along[i] - along[i - 1]))
  const middleOut = along.filter((t, i) => {
    const f = i / count
    return f >= MIDDLE[0] && f <= MIDDLE[1] && (t <= INSIDE || t >= 1 - INSIDE)
  })
  const profile = along.map((t) => t.toFixed(2)).join(' ')
  test.info().annotations.push({
    type: 'texel edge',
    description:
      `tile col ${pair.col} row ${pair.row}, texels ${pair.from} → ${pair.to} (art contrast ${pair.contrast.toFixed(0)}), ` +
      `${spots.length} pixels, ends ${first.toFixed(0)} → ${last.toFixed(0)}, steepest step ${steepest.toFixed(2)}: ${profile}`
  })

  // Measured on CAMP's tile col 12 row 35, texels (16, 26) → (17, 26), 114
  // pixels: magnified LINEAR the steepest step is 0.03 and the middle runs
  // 0.31..0.80; magnified NEAREST it was one step of 1.00 at the half (#354).
  expect(Math.abs(change), `the two texels differ on the screen: ${profile}`).toBeGreaterThanOrEqual(CONTRAST)
  // exe: objects/prop-texturing.md, dll 0x10006521 — MAGFILTER LINEAR: the
  // colour ramps between the texel centres, so no pixel step is the whole edge…
  expect(steepest, `no pixel step carries the texel edge: ${profile}`).toBeLessThanOrEqual(STEEPEST)
  // …and the middle of the line is drawn in colours between the two texels'.
  expect(middleOut, `the middle of the line lies between its ends: ${profile}`).toEqual([])

  expect(app.errors()).toEqual([])
})
