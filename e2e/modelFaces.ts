// A RECORD'S FACES AS THE CAMP BATTLE DRAWS THEM, worked out from the game's own
// files: where each one lies in the world, which texels it shows and what light
// its corners get — and the canvas read where one of them is. What the paint
// checks of a model's look are held against (e2e/002/model-filter-paint.spec.ts,
// e2e/002/model-light-paint.spec.ts).

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR } from './launch'
import { parseArchive } from '../src/lib/formats/mad'
import { parseModel } from '../src/lib/formats/model'
import type { Model } from '../src/lib/formats/model'
import { parsePog } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { modelRepaint } from '../src/lib/formats/repaint'
import { parseTim } from '../src/lib/formats/tim'
import type { Tim } from '../src/lib/formats/tim'
import { asDrawn } from '../src/lib/game/buildingSets'
import { missionColoursFor } from '../src/lib/game/missionColours'
import { recordTurn } from '../src/lib/game/recordTurn'
import { MODEL_SCALE } from '../src/lib/game/scale'
import { HEIGHT_SCALE } from '../src/lib/game/terrain'
import type { DebugHooks } from '../src/renderer/src/input/pow'
import { LitAs, lightNormals } from '../src/renderer/src/three/lightNormals'
import { lightColour } from '../src/renderer/src/three/objectLight'

export type Rgb = readonly [number, number, number]
/** World space, Y up: the battle's root is game space turned half about x. */
export type Vector = readonly [number, number, number]

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))

export const CAMP = parsePog(mapFile('CAMP.POG'))
const MAD = mapFile('CAMP.MAD')
const MTD = mapFile('camp.mtd')
const MODELS = new Map(parseArchive(MAD).entries.map((entry) => [entry.name, entry]))
/** In CAMP's colours, a little lighter than the file's (docs/facts/mission-colours.md). */
export const TIMS: Tim[] = parseArchive(MTD).entries.map((entry) =>
  parseTim(MTD.subarray(entry.offset, entry.offset + entry.size), modelRepaint(missionColoursFor('CAMP')))
)

export const modelOf = (name: MapObject['name']): Model => {
  const part = (suffix: string): Buffer => {
    const entry = MODELS.get(`${name}${suffix}`)
    if (!entry) throw new Error(`CAMP.MAD has no ${name}${suffix}`)
    return MAD.subarray(entry.offset, entry.offset + entry.size)
  }
  return parseModel(part('.VTX'), part('.NO2'), part('.FAC'))
}

export const texelAt = (tim: Tim, x: number, y: number): { rgb: Rgb; alpha: number } => {
  const at = (y * tim.width + x) * 4
  return { rgb: [tim.rgba[at], tim.rgba[at + 1], tim.rgba[at + 2]], alpha: tim.rgba[at + 3] }
}

export const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]

/** A direction of the record's model in the world, as three/props.ts turns the
 * record, then the battle's root, a half turn about x: game (x, y, z) is world
 * (x, -y, -z). A proper turn, so a face's front side stays the side its corners
 * wind counter-clockwise to. */
const turnOf = (record: MapObject): ((at: Vector) => Vector) => {
  const turn = recordTurn(record)
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  return ([x, y, z]) => [x * cos + z * sin, -y, x * sin - z * cos]
}

/** …and a point of it, at the record's place. */
export function toWorldOf(record: MapObject): (at: Vector) => Vector {
  const turn = turnOf(record)
  return (at) => {
    const [x, y, z] = turn(at)
    return [record.x + x * MODEL_SCALE, record.y * HEIGHT_SCALE + y * MODEL_SCALE, -record.z + z * MODEL_SCALE]
  }
}

/** Where a point of a triangle lies, as three weights, on two coordinates; null
 * outside it. */
function weights(corners: readonly (readonly [number, number])[], x: number, y: number): Vector | null {
  const [a, b, c] = corners
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  if (area === 0) return null
  const one = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
  const two = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
  if (one < 0 || two < 0 || one + two > 1) return null
  return [1 - one - two, one, two]
}

/** How a corner of the record's model is lit, by the corner's index
 * (three/objectLight.ts). */
export function cornerLight(record: MapObject, model: Model): (corner: number) => Rgb {
  const turn = turnOf(record)
  const normals = lightNormals(model.normals, LitAs.Thing)
  return (corner) => {
    const [x, y, z] = turn([normals[corner * 3], normals[corner * 3 + 1], normals[corner * 3 + 2]])
    // The library's z runs away from the eye.
    return lightColour([x, y, -z])
  }
}

/** Three corners' values at a point of their triangle, by its weights. */
export function blend(of: readonly Vector[], w: Vector): Vector {
  const axis = (k: 0 | 1 | 2): number => w[0] * of[0][k] + w[1] * of[1][k] + w[2] * of[2][k]
  return [axis(0), axis(1), axis(2)]
}

/** One drawn triangle of a record. */
export interface Face {
  record: MapObject
  texture: number
  tim: Tim
  /** Out of the face, on the side it is drawn from: unit length, world space. */
  normal: Vector
  /** The colour each corner is lit (three/objectLight.ts). */
  lights: readonly [Rgb, Rgb, Rgb]
  /** The texels its corners span, first and last of each axis. */
  spans: { x: readonly [number, number]; y: readonly [number, number] }
  /** Where a texel's centre lies in the world and how it is lit there, or null
   * when it is not on the face. */
  at(x: number, y: number): { world: Vector; light: Rgb } | null
}

/** Every triangle the record draws (a building set's see-through faces are not
 * drawn, lib/game/buildingSets.ts). */
export function facesOf(record: MapObject): Face[] {
  const model = asDrawn(record.name, modelOf(record.name), TIMS)
  const toWorld = toWorldOf(record)
  const light = cornerLight(record, model)
  const faces: Face[] = []
  for (const group of model.groups) {
    const tim = TIMS[group.texture]
    for (let start = group.start; start < group.start + group.count; start += 3) {
      // Half a texel in: a UV byte names its texel's centre (objects/prop-texturing.md
      // § The UV, dll 0x10008862), so a texel's centre is at u + 0.5 here.
      const uv = [0, 1, 2].map((k): [number, number] => {
        const at = (start + k) * 2
        return [model.uvs[at] + 0.5, model.uvs[at + 1] + 0.5]
      })
      const world = [0, 1, 2].map((k) => {
        const at = (start + k) * 3
        return toWorld([model.positions[at], model.positions[at + 1], model.positions[at + 2]])
      })
      const lights = [light(start), light(start + 1), light(start + 2)] as const
      const n = cross(minus(world[1], world[0]), minus(world[2], world[0]))
      const length = Math.hypot(...n)
      if (length === 0) continue
      const us = uv.map(([u]) => u)
      const vs = uv.map(([, v]) => v)
      const span = (values: number[], size: number): [number, number] => [
        Math.max(0, Math.floor(Math.min(...values))),
        Math.min(size, Math.ceil(Math.max(...values))) - 1
      ]
      faces.push({
        record,
        texture: group.texture,
        tim,
        normal: [n[0] / length, n[1] / length, n[2] / length],
        lights,
        spans: { x: span(us, tim.width), y: span(vs, tim.height) },
        at(x, y) {
          const w = weights(uv, x + 0.5, y + 0.5)
          if (!w) return null
          return { world: blend(world, w), light: blend(lights, w) }
        }
      })
    }
  }
  return faces
}

/** A texel as the light leaves it: byte times byte. */
export const lit = (texel: Rgb, light: Rgb): Rgb => [
  (texel[0] * light[0]) / 255,
  (texel[1] * light[1]) / 255,
  (texel[2] * light[2]) / 255
]

export interface Look {
  eye: { x: number; y: number; z: number }
  at: { x: number; y: number; z: number }
}

export const lensFrom = (page: Page, look: Look): Promise<ReturnType<DebugHooks['lensFrom']>> =>
  page.evaluate(({ eye, at }) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.lensFrom(eye, at)
  }, look)

export const pixelsFrom = (
  page: Page,
  look: Look,
  spots: readonly (readonly [number, number])[],
  without: readonly MapObject['id'][]
): Promise<Rgb[]> =>
  page.evaluate(
    ({ eye, at, spots: wanted, without: left }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.pixelsFrom(eye, at, wanted, left)
    },
    { ...look, spots, without }
  )

export const fadedNow = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.props().faded
  })
