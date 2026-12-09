// PHASE 002 — THE DRAWN GROUND is cut along the diagonal the exe draws (#491).
//
// `[exe]` terrain/notes.md: the library's cell, 0x1000A910, emits the quad it
// is handed as A B C, C D A; the draw loop hands it the far record first and
// the low one third (0x10003877, 0x1000396D..0x10003975); `afSetMap` gives a
// record one on a z 512 further and 65 on an x 512 further (0x100024FD..
// 0x10002514, 0x10002564..0x10002593). So the two triangles share the diagonal
// from the tile's low corner to its far one, (x0, z0)–(x0 + 512, z0 + 512).
//
// THE PAINT CHECK (docs/testing.md): where a tile's corners are not coplanar,
// a point (x, z) of it stands at another height under each diagonal and so
// lands on another pixel. The art laid on the tile is a function of (x, z)
// alone, whichever way it is cut, so the picture is read at both pixels of
// every sample and compared with the art's own texel there: the pixels of the
// diagonal the ground is drawn with follow the art, the other's do not.

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { warp } from '../controller'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { parsePmg, tileUvs } from '../../src/lib/formats/pmg'
import { parsePtg } from '../../src/lib/formats/ptg'
import type { Tim } from '../../src/lib/formats/tim'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { TILE_CORNERS } from '../../src/renderer/src/three/terrain'

const TILE = 512

interface Spot {
  x: number
  y: number
  z: number
}

/** A tile's four stored corner heights, up-positive: low, along x, along z, far. */
interface Corners {
  low: number
  alongX: number
  alongZ: number
  far: number
}

/** The ground's elevation at (a, b) of the tile, both 0..1, cut along low–far
 * — 0x4A5140's split and 0x1000A910's (the header). */
const lowFar = (c: Corners, a: number, b: number): number =>
  a < b
    ? c.low + (c.far - c.alongZ) * a + (c.alongZ - c.low) * b
    : c.low + (c.alongX - c.low) * a + (c.far - c.alongX) * b

/** …and cut along the other diagonal, along x – along z: what a wrong mesh draws. */
const crossed = (c: Corners, a: number, b: number): number =>
  a + b < 1
    ? c.low + (c.alongX - c.low) * a + (c.alongZ - c.low) * b
    : c.far - (c.far - c.alongZ) * (1 - a) - (c.far - c.alongX) * (1 - b)

const luminance = (r: number, g: number, b: number): number => 0.299 * r + 0.587 * g + 0.114 * b

/** Pearson's correlation of two equal-length series. */
function correlation(xs: number[], ys: number[]): number {
  const n = xs.length
  const mx = xs.reduce((s, v) => s + v, 0) / n
  const my = ys.reduce((s, v) => s + v, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
    syy += (ys[i] - my) ** 2
  }
  return sxy / Math.sqrt(sxx * syy)
}

/** How busy a texture is: the spread of its texels' luminance. */
function spread(tim: Tim): number {
  const values: number[] = []
  for (let i = 0; i < tim.width * tim.height; i++) {
    values.push(luminance(tim.rgba[i * 4], tim.rgba[i * 4 + 1], tim.rgba[i * 4 + 2]))
  }
  const mean = values.reduce((s, v) => s + v, 0) / values.length
  return Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length)
}

interface Target {
  col: number
  row: number
  x0: number
  z0: number
  corners: Corners
  art: Tim
  rotateFlip: number
  stand: { x: number; z: number }
  heading: number
}

/**
 * CAMP's dry, plain tiles most folded out of the plane, wearing busy art, with a
 * dry tile beside each for a pig to stand on looking at it — the most folded
 * first.
 */
function targets(query: TerrainQuery, textures: Tim[]): Target[] {
  const found: (Target & { fold: number })[] = []
  const dry = (x: number, z: number): boolean => {
    const tile = query.tileAddress(x, z)
    return tile !== null && (tile.type & 0xe0) === 0 && query.walkable(x, z)
  }
  for (let tx = 12; tx < 52; tx++) {
    for (let tz = 12; tz < 52; tz++) {
      const x0 = (tx - 32) * TILE
      const z0 = (tz - 32) * TILE
      if (!dry(x0 + TILE / 2, z0 + TILE / 2)) continue
      const corners = {
        low: query.storedHeight(x0, z0),
        alongX: query.storedHeight(x0 + TILE, z0),
        alongZ: query.storedHeight(x0, z0 + TILE),
        far: query.storedHeight(x0 + TILE, z0 + TILE)
      }
      const fold = Math.abs(corners.low + corners.far - corners.alongX - corners.alongZ)
      const tile = query.tileAddress(x0 + TILE / 2, z0 + TILE / 2)
      if (tile === null) continue
      const art = textures[tile.texture]
      if (art === undefined || spread(art) < 20) continue
      // A tile the eye sees whole, from a pig two tiles before it along −z
      // looking +z (forward is (sin heading, cos heading)): it rises away
      // from the pig, not a cliff, and the ground between is dry and no
      // higher than its lowest corner, so nothing stands in front of it.
      const lowest = Math.min(corners.low, corners.alongX, corners.alongZ, corners.far)
      const highest = Math.max(corners.low, corners.alongX, corners.alongZ, corners.far)
      if (corners.alongZ + corners.far <= corners.low + corners.alongX) continue
      if (highest - lowest > 3 * fold) continue
      const stand = { x: x0 + TILE / 2, z: z0 - 1.5 * TILE }
      let clear = true
      for (const z of [z0 - 2 * TILE, z0 - TILE]) {
        for (const x of [x0, x0 + TILE]) {
          if (query.storedHeight(x, z) > lowest) clear = false
        }
      }
      if (!clear || !dry(stand.x, stand.z) || !dry(stand.x, z0 - TILE / 2)) continue
      found.push({ col: tile.col, row: tile.row, x0, z0, corners, art, rotateFlip: tile.rotateFlip, stand, heading: 0, fold })
    }
  }
  return found.sort((a, b) => b.fold - a.fold)
}

/** Wait for the chase camera to stop swinging after a warp, measured on the tile
 * itself: its outline stops moving on the screen. */
async function settled(page: Page, tile: { col: number; row: number }): Promise<void> {
  let last = ''
  await expect
    .poll(
      async () => {
        const corners = await page.evaluate(({ col, row }) => window.pow!.debug!.tileOnScreen(col, row), tile)
        const now = JSON.stringify(corners, (_key, value: unknown) =>
          typeof value === 'number' ? Math.round(value * 500) : value
        )
        const still = now === last
        last = now
        return still
      },
      { message: 'the camera never came to rest', timeout: 10000 }
    )
    .toBe(true)
}

/** The scene's own pixels' luminance at clip-space points, off its WebGL canvas
 * (preserveDrawingBuffer, three/scene.ts); null for a point off the picture. */
const pixelsAt = (page: Page, points: Spot[]): Promise<(number | null)[]> =>
  page.evaluate((clip) => {
    const scene = document.querySelector('#battle-canvas canvas:not(#battle-hud)') as HTMLCanvasElement
    const probe = document.createElement('canvas')
    probe.width = scene.width
    probe.height = scene.height
    const context = probe.getContext('2d')
    if (!context) throw new Error('no 2d context to read the scene with')
    context.drawImage(scene, 0, 0)
    const { data } = context.getImageData(0, 0, scene.width, scene.height)
    return clip.map(({ x, y, z }) => {
      if (z < -1 || z > 1) return null
      const px = Math.floor(((x + 1) / 2) * scene.width)
      const py = Math.floor(((1 - y) / 2) * scene.height)
      if (px < 0 || py < 0 || px >= scene.width || py >= scene.height) return null
      const at = (py * scene.width + px) * 4
      return 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2]
    })
  }, points)

const onScreen = (page: Page, points: Spot[]): Promise<Spot[]> =>
  page.evaluate((spots) => window.pow!.debug!.groundOnScreen(spots), points)

/** How far apart, in pixels, the two diagonals must put a sample on the
 * picture for it to count. */
const APART = 4

/** Inside the tile, clear of its edges: (a, b) on a grid. */
const SAMPLES: [number, number][] = []
for (let a = 0.08; a < 0.93; a += 0.035) {
  for (let b = 0.08; b < 0.93; b += 0.035) SAMPLES.push([a, b])
}

test('UNCHANGED-unless-it-differs (#491) the ground is drawn cut from each tile\'s low corner to its far one', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PMG'))))
  const textures = parsePtg(readFileSync(path.join(GAME_DIR, 'Maps', 'CAMP.PTG')))
  const target = targets(query, textures)[0]
  if (target === undefined) throw new Error('CAMP has no folded tile a pig can stand beside')

  await warp(page, target.stand.x, target.stand.z, target.heading)
  await settled(page, target)

  // Where each sample stands under each diagonal, game space (Y down; the
  // stored height is the drawn one, HEIGHT_SCALE 1 and no water here).
  const point = (a: number, b: number, elevation: number): Spot => ({
    x: target.x0 + a * TILE,
    y: -elevation,
    z: target.z0 + b * TILE
  })
  const drawnAs = await onScreen(page, SAMPLES.map(([a, b]) => point(a, b, lowFar(target.corners, a, b))))
  const otherAs = await onScreen(page, SAMPLES.map(([a, b]) => point(a, b, crossed(target.corners, a, b))))
  const drawnPixels = await pixelsAt(page, drawnAs)
  const otherPixels = await pixelsAt(page, otherAs)

  // The art's own texel under each sample: the tile's UVs are affine in (a, b)
  // (lib/formats/pmg.ts `tileUvs`), v the texture's row from the top.
  const [uv00, uv10, uv01] = tileUvs(target.rotateFlip, TILE_CORNERS)
  const texel = (a: number, b: number): number => {
    const u = uv00[0] + (uv10[0] - uv00[0]) * a + (uv01[0] - uv00[0]) * b
    const v = uv00[1] + (uv10[1] - uv00[1]) * a + (uv01[1] - uv00[1]) * b
    const tx = Math.min(target.art.width - 1, Math.max(0, Math.floor(u * target.art.width)))
    const ty = Math.min(target.art.height - 1, Math.max(0, Math.floor(v * target.art.height)))
    const at = (ty * target.art.width + tx) * 4
    return luminance(target.art.rgba[at], target.art.rgba[at + 1], target.art.rgba[at + 2])
  }

  const art: number[] = []
  const drawn: number[] = []
  const other: number[] = []
  // Only where the two diagonals put a sample at least APART pixels from each
  // other: near either diagonal they agree and say nothing.
  const size = await page.evaluate(() => {
    const scene = document.querySelector('#battle-canvas canvas:not(#battle-hud)') as HTMLCanvasElement
    return { width: scene.width, height: scene.height }
  })
  SAMPLES.forEach(([a, b], i) => {
    const one = drawnPixels[i]
    const two = otherPixels[i]
    if (one === null || two === null) return
    const apart = Math.hypot(
      ((drawnAs[i].x - otherAs[i].x) * size.width) / 2,
      ((drawnAs[i].y - otherAs[i].y) * size.height) / 2
    )
    if (apart < APART) return
    art.push(texel(a, b))
    drawn.push(one)
    other.push(two)
  })
  const fit = { lowFar: correlation(drawn, art), crossed: correlation(other, art) }
  test.info().annotations.push({
    type: 'tile',
    description: `col ${target.col} row ${target.row}, ${art.length} samples: ${JSON.stringify(fit)}`
  })
  // Measured on CAMP's tile (38, 47), 529 samples: 0.97 for low–far and 0.81
  // for the other when the mesh is cut low–far, 0.81 and 0.94 when it was cut
  // the other way (#491). The art is smooth, so a wrong cut still correlates.
  expect(art.length, 'samples the two diagonals put apart on the picture').toBeGreaterThan(SAMPLES.length / 4)
  expect(fit.lowFar, `the picture follows the art cut low–far: ${JSON.stringify(fit)}`).toBeGreaterThan(0.8)
  expect(fit.lowFar - fit.crossed, `…and not cut the other way: ${JSON.stringify(fit)}`).toBeGreaterThan(0.1)

  expect(app.errors()).toEqual([])
})
