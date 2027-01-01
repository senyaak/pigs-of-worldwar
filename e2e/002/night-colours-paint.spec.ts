// PHASE 002 — A NIGHT MAP IS DARK BLUE ON THE SCREEN (#1699 R1, R2).
//
// `[exe]` `library/palette-colour.md` (disasm repo): BAY's record pulls 60% of
// every colour of the map's models, its ground and the pigs over to a dark
// blue, in the palettes, before the textures are made (dll
// 0x10013059..0x100133FC, 0x100077F8..0x10007B62).
//
// THE PAINT CHECK (docs/testing.md), three looks at the canvas from close by,
// inside the night fog's start:
//
// - a MODEL: the pixel over the middle of a texel is that texel's colour as the
//   record leaves it, and not as the file has it, under the one light every model
//   has (docs/facts/model-light.md);
// - the GROUND, whose own baked light darkens a texel without turning it: the
//   pixel's hue is the changed texel's, and not the file's;
// - a PIG, pink in the file: what it adds to the picture is bluer than it is red.

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { blend, cornerLight, lit } from '../modelFaces'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePmg, tileUvs } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { parsePtg } from '../../src/lib/formats/ptg'
import { groundRepaint, modelRepaint } from '../../src/lib/formats/repaint'
import { parseTim } from '../../src/lib/formats/tim'
import type { Tim } from '../../src/lib/formats/tim'
import { missionColoursFor } from '../../src/lib/game/missionColours'
import { recordTurn } from '../../src/lib/game/recordTurn'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { HEIGHT_SCALE, TerrainQuery } from '../../src/lib/game/terrain'
import { texelIsWater } from '../../src/lib/game/watermask'
import type { DebugHooks } from '../../src/renderer/src/input/pow'
import { TILE_CORNERS } from '../../src/renderer/src/three/terrain'

type Rgb = readonly [number, number, number]
/** World space, Y up: the battle's root is game space turned half about x. */
type Vector = readonly [number, number, number]

/** exe: 0x4D5210 — one of the five records of 60% dark blue. */
const MAP = 'BAY'
const NIGHT = missionColoursFor(MAP)
const TILE = 512

const mapFile = (extension: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', `${MAP}.${extension}`))
const OBJECTS = parsePog(mapFile('POG'))

/** A place on the drawn art: its colour in the file and as the night has it. */
interface Texel {
  at: Vector
  file: Rgb
  night: Rgb
}

const rgbAt = (tim: Tim, x: number, y: number): Rgb => {
  const at = (y * tim.width + x) * 4
  return [tim.rgba[at], tim.rgba[at + 1], tim.rgba[at + 2]]
}
const apart = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

/** A colour's share in each channel: what a grey light leaves alone. */
const hue = ([r, g, b]: Rgb): Rgb => {
  const sum = Math.max(1, r + g + b)
  return [(255 * r) / sum, (255 * g) / sum, (255 * b) / sum]
}

/** The pixels a look from `eye` at `at` draws over these places. */
const pixelsOver = (page: Page, eye: Vector, at: Vector, places: readonly Vector[]): Promise<Rgb[]> =>
  page.evaluate(
    ({ eye, at, places }) => {
      const { debug } = (window as unknown as { pow: { debug: DebugHooks } }).pow
      const spot = ([x, y, z]: readonly [number, number, number]): { x: number; y: number; z: number } => ({ x, y, z })
      const { view, projection, width, height } = debug.lensFrom(spot(eye), spot(at))
      const through = (m: readonly number[], v: readonly number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const pixels = places.map((place): [number, number] => {
        const clip = through(projection, through(view, [...place, 1]))
        return [
          Math.floor(((clip[0] / clip[3] + 1) / 2) * width),
          Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
        ]
      })
      if (pixels.some(([x, y]) => x < 0 || y < 0 || x >= width || y >= height)) throw new Error('a place is off the look')
      return debug.pixelsFrom(spot(eye), spot(at), pixels)
    },
    { eye, at, places }
  )

/** Texels over the front of BAY's crates, each crate's widest upright face. */
function crateFaces(): { eye: Vector; at: Vector; texels: Texel[] }[] {
  const mad = mapFile('MAD')
  const mtd = mapFile('MTD')
  const entries = new Map(parseArchive(mad).entries.map((entry) => [entry.name.toUpperCase(), entry]))
  const art = parseArchive(mtd).entries.map((entry) => mtd.subarray(entry.offset, entry.offset + entry.size))
  const file = art.map((one) => parseTim(one))
  const night = art.map((one) => parseTim(one, modelRepaint(NIGHT)))
  return OBJECTS.filter(({ name }) => /^CRATE\d$/.test(name)).map((record) => {
    const part = (extension: string): Buffer => {
      const entry = entries.get(`${record.name}.${extension}`)
      if (entry === undefined) throw new Error(`${MAP}.MAD has no ${record.name}.${extension}`)
      return mad.subarray(entry.offset, entry.offset + entry.size)
    }
    const model = parseModel(part('VTX'), part('NO2'), part('FAC'))
    const turn = recordTurn(record)
    // As three/props.ts stands a record, then the root's half turn about x.
    const corner = (index: number): Vector => {
      const [x, y, z] = [0, 1, 2].map((axis) => model.positions[index * 3 + axis] * MODEL_SCALE)
      return [
        record.x + x * Math.cos(turn) + z * Math.sin(turn),
        record.y * HEIGHT_SCALE - y,
        -(record.z - x * Math.sin(turn) + z * Math.cos(turn))
      ]
    }
    let best = { size: 0, start: 0, texture: 0, normal: [0, 0, 0] as Vector }
    for (const group of model.groups) {
      for (let start = group.start; start < group.start + group.count; start += 3) {
        const [a, b, c] = [corner(start), corner(start + 1), corner(start + 2)]
        const u = b.map((value, axis) => value - a[axis])
        const v = c.map((value, axis) => value - a[axis])
        const cross: Vector = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        const size = Math.hypot(...cross)
        if (size <= best.size || Math.abs(cross[1]) > 0.3 * size) continue
        best = { size, start, texture: group.texture, normal: [cross[0] / size, cross[1] / size, cross[2] / size] }
      }
    }
    const corners = [best.start, best.start + 1, best.start + 2]
    const lights = corners.map(cornerLight(record, model))
    const world = corners.map(corner)
    // Half a texel in: a UV byte names its texel's centre (dll 0x10008862).
    const uv = corners.map((index) => [model.uvs[index * 2] + 0.5, model.uvs[index * 2 + 1] + 0.5])
    const area = (uv[1][0] - uv[0][0]) * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * (uv[1][1] - uv[0][1])
    const texels: Texel[] = []
    const inFile = file[best.texture]
    for (let y = 0; y < inFile.height; y += 3) {
      for (let x = 0; x < inFile.width; x += 3) {
        const [px, py] = [x + 0.5 - uv[0][0], y + 0.5 - uv[0][1]]
        const one = (px * (uv[2][1] - uv[0][1]) - (uv[2][0] - uv[0][0]) * py) / area
        const two = ((uv[1][0] - uv[0][0]) * py - px * (uv[1][1] - uv[0][1])) / area
        if (one < 0.05 || two < 0.05 || one + two > 0.95) continue
        const at = (axis: 0 | 1 | 2): number =>
          world[0][axis] * (1 - one - two) + world[1][axis] * one + world[2][axis] * two
        const light = blend(lights, [1 - one - two, one, two])
        texels.push({
          at: [at(0), at(1), at(2)],
          file: lit(rgbAt(inFile, x, y), light),
          night: lit(rgbAt(night[best.texture], x, y), light)
        })
      }
    }
    const middle = [0, 1, 2].map((axis) => (world[0][axis] + world[1][axis] + world[2][axis]) / 3)
    const at: Vector = [middle[0], middle[1], middle[2]]
    const eye: Vector = [at[0] + best.normal[0] * 220, at[1] + best.normal[1] * 220, at[2] + best.normal[2] * 220]
    return { eye, at, texels }
  })
}

/** Texels over one dry tile with nothing standing near it. */
function dryTile(): { eye: Vector; at: Vector; texels: Texel[] } {
  const query = new TerrainQuery(parsePmg(mapFile('PMG')))
  const file = parsePtg(mapFile('PTG'))
  const night = parsePtg(mapFile('PTG'), groundRepaint(NIGHT))
  for (let col = 8; col < 56; col++) {
    for (let row = 8; row < 56; row++) {
      const [x0, z0] = [(col - 32) * TILE, (row - 32) * TILE]
      const [cx, cz] = [x0 + TILE / 2, z0 + TILE / 2]
      const tile = query.tileAddress(cx, cz)
      if (tile === null || (tile.type & 0xe0) !== 0 || !query.walkable(cx, cz)) continue
      if (query.surface(cx, cz) !== query.height(cx, cz)) continue
      if (OBJECTS.some((object) => Math.hypot(object.x - cx, object.z - cz) < 900)) continue
      const art = file[tile.texture]
      if (Array.from({ length: art.width * art.height }, (_, i) => i).some((i) => texelIsWater(art, i))) continue
      const [uv00, uv10, uv01] = tileUvs(tile.rotateFlip, TILE_CORNERS)
      const texels: Texel[] = []
      for (let i = 1; i < 12; i++) {
        for (let j = 1; j < 12; j++) {
          const [a, b] = [i / 12, j / 12]
          const u = uv00[0] + (uv10[0] - uv00[0]) * a + (uv01[0] - uv00[0]) * b
          const v = uv00[1] + (uv10[1] - uv00[1]) * a + (uv01[1] - uv00[1]) * b
          const [tx, ty] = [Math.floor(u * art.width), Math.floor(v * art.height)]
          const [x, z] = [x0 + a * TILE, z0 + b * TILE]
          texels.push({
            at: [x, -query.height(x, z), -z],
            file: rgbAt(art, tx, ty),
            night: rgbAt(night[tile.texture], tx, ty)
          })
        }
      }
      const at: Vector = [cx, -query.height(cx, cz), -cz]
      return { eye: [at[0], at[1] + 900, at[2] + 60], at, texels }
    }
  }
  throw new Error(`${MAP} has no dry tile clear of everything`)
}

/** How far a drawn channel sum may lie from a texel's own: a 5-bit step a
 * channel, and the half of a pixel the look lands off the texel's middle. */
const SAME = 24
/** The least the file's colour and the night's differ, to tell which is drawn. */
const TOLD = 60

test('R1 R2 a night map: its models, its ground and its pigs are drawn dark blue', async ({ app }) => {
  const { page } = app
  await openBattle(page, MAP)

  // The model. Of a crate's face some may stand behind something or in a wall,
  // so the clearest of the three is read.
  let clearest = { night: 0, file: 0, of: 0 }
  for (const { eye, at, texels } of crateFaces()) {
    const told = texels.filter((texel) => apart(texel.file, texel.night) >= TOLD)
    const drawn = await pixelsOver(page, eye, at, told.map((texel) => texel.at))
    const as = (which: 'file' | 'night'): number => told.filter((texel, i) => apart(drawn[i], texel[which]) <= SAME).length
    const seen = { night: as('night'), file: as('file'), of: told.length }
    if (seen.night + seen.file > clearest.night + clearest.file) clearest = seen
  }
  const crate = JSON.stringify(clearest)
  expect(clearest.of, crate).toBeGreaterThan(20)
  expect(clearest.night, `texels in the night's colour: ${crate}`).toBeGreaterThan(clearest.of * 0.6)
  expect(clearest.file, `texels in the file's colour: ${crate}`).toBeLessThan(clearest.of * 0.1)

  // The ground.
  const { eye, at, texels } = dryTile()
  const ground = await pixelsOver(page, eye, at, texels.map((texel) => texel.at))
  const nearer = texels.filter(
    (texel, i) => apart(hue(ground[i]), hue(texel.night)) < apart(hue(ground[i]), hue(texel.file))
  )
  expect(nearer.length, 'ground texels nearer the night in hue').toBeGreaterThan(texels.length * 0.9)

  // The acting pig, from in front of its head: the picture without it and with it.
  const pig = await page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: DebugHooks } }).pow
    const head = debug.headAt(0)
    if (head === null) throw new Error('no soldier for pig 0')
    const facing = debug.facing()
    const eye = { x: head.x + facing.x * 260, y: head.y + 60, z: head.z + facing.z * 260 }
    const { width, height } = debug.lensFrom(eye, head)
    const spots: [number, number][] = []
    for (let across = -20; across <= 20; across++) {
      for (let down = -20; down <= 20; down++) {
        spots.push([Math.floor(width / 2 + (across * height) / 80), Math.floor(height / 2 + (down * height) / 80)])
      }
    }
    debug.paintPigs(false)
    const bare = debug.pixelsFrom(eye, head, spots)
    debug.paintPigs(true)
    return debug
      .pixelsFrom(eye, head, spots)
      .filter((pixel, i) => pixel.some((channel, c) => Math.abs(channel - bare[i][c]) > 12))
  })
  const sum = (channel: 0 | 2): number => pig.reduce((total, pixel) => total + pixel[channel], 0) / pig.length
  expect(pig.length, 'pixels the pig covers').toBeGreaterThan(200)
  expect(sum(2), `the pig's blue over its red, ${sum(0).toFixed(0)}`).toBeGreaterThan(sum(0))

  expect(app.errors()).toEqual([])
})
