// PHASE 002 — THE HOUSE'S JOINTS: no corner stones.
//
// A wall piece of a building set carries corner stones over each end, a keyed
// quad on its own outer plane (docs/facts/wall-art.md), and the PC original never
// draws them: a building set's see-through faces are given the texture -1 at load
// and skipped by the draw (objects/prop-texturing.md, 0x45DF70..0x45DF81, dll
// 0x10012E4B, 0x1000D5B9). So each wall shows its own texture to its mitred end,
// and the fin the stones made at a joint, reaching about 3 units past the wall's
// end, is not there either.
//
// This reads the CANVAS. Each opaque texel of the corner stones is projected onto
// the screen through a look at the house, drawn for the purpose, and the pixel there
// is compared with both things it could be: that texel of the stones, and the
// wall's own texel behind it, as read out of the game's own CAMP.MAD and camp.mtd
// and lit as the battle lights it (docs/facts/model-light.md).
// The fin's texels, the stones' opaque ones past the end of their own wall, are
// looked at from close by and must not show the stones either.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { GAME_DIR } from '../launch'
import { warp } from '../controller'
import { openBattle } from '../load'
import { blend, cornerLight, lit } from '../modelFaces'
import type { DebugHooks } from '../../src/renderer/src/input/pow'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import type { Model, ModelGroup } from '../../src/lib/formats/model'
import { modelRotationY, parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { modelRepaint } from '../../src/lib/formats/repaint'
import { parseTim } from '../../src/lib/formats/tim'
import type { Tim } from '../../src/lib/formats/tim'
import { asDrawn } from '../../src/lib/game/buildingSets'
import { missionColoursFor } from '../../src/lib/game/missionColours'
import { boxOf } from '../../src/lib/game/obstacles'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { crosses } from '../../src/lib/game/seeThrough'
import { HEIGHT_SCALE } from '../../src/lib/game/terrain'

type Page = import('@playwright/test').Page
type Rgb = readonly [number, number, number]
type Vector = readonly [number, number, number]

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))

const CAMP = parsePog(mapFile('CAMP.POG'))
const MAD = mapFile('CAMP.MAD')
const MTD = mapFile('camp.mtd')
const MODELS = new Map(parseArchive(MAD).entries.map((entry) => [entry.name, entry]))
const TEXTURES = parseArchive(MTD).entries

/** Every wall piece of CAMP's house: the 15 `STW` records (dumped, `CAMP.POG`). */
const WALLS = CAMP.filter((object) => /^STW/.test(object.name))

const modelOf = (name: string): Model => {
  const part = (suffix: string): Buffer => {
    const entry = MODELS.get(`${name}${suffix}`)
    if (!entry) throw new Error(`CAMP.MAD has no ${name}${suffix}`)
    return MAD.subarray(entry.offset, entry.offset + entry.size)
  }
  return parseModel(part('.VTX'), part('.NO2'), part('.FAC'))
}

/** CAMP's record lightens the file's colours a little (docs/facts/mission-colours.md). */
const IN_CAMP = modelRepaint(missionColoursFor('CAMP'))

const textures = new Map<ModelGroup['texture'], { name: string; tim: Tim }>()
const textureOf = (index: ModelGroup['texture']): { name: string; tim: Tim } => {
  const had = textures.get(index)
  if (had) return had
  const entry = TEXTURES[index]
  const made = { name: entry.name, tim: parseTim(MTD.subarray(entry.offset, entry.offset + entry.size), IN_CAMP) }
  textures.set(index, made)
  return made
}

/** The corner stones, by the name they have in the game's own camp.mtd. */
const isStones = (group: ModelGroup): boolean => /^ST01[89]/.test(textureOf(group.texture).name)

const texel = (tim: Tim, u: number, v: number): { rgb: Rgb; alpha: number } => {
  const at = (Math.floor(v) * tim.width + Math.floor(u)) * 4
  return { rgb: [tim.rgba[at], tim.rgba[at + 1], tim.rgba[at + 2]], alpha: tim.rgba[at + 3] }
}

interface Corner {
  at: Vector
  u: number
  v: number
}

const cornerOf = (model: Model, index: number): Corner => ({
  at: [model.positions[index * 3], model.positions[index * 3 + 1], model.positions[index * 3 + 2]],
  // Half a texel in, as the original lands a UV byte on its texel's centre
  // (objects/prop-texturing.md, dll 0x10008862) and three/modelMesh.ts draws it.
  u: model.uvs[index * 2] + 0.5,
  v: model.uvs[index * 2 + 1] + 0.5
})

/** Where a point of a triangle lies, as three weights, on two of its coordinates;
 * null outside it. */
function weights(
  corners: readonly [readonly number[], readonly number[], readonly number[]],
  x: number,
  y: number
): Vector | null {
  const [a, b, c] = corners
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])
  if (area === 0) return null
  const one = ((x - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (y - a[1])) / area
  const two = ((b[0] - a[0]) * (y - a[1]) - (x - a[0]) * (b[1] - a[1])) / area
  if (one < 0 || two < 0 || one + two > 1) return null
  return [1 - one - two, one, two]
}

/** Where a look at the house stands and what it points at, in the world. */
interface Look {
  eye: { x: number; y: number; z: number }
  at: { x: number; y: number; z: number }
}

/** One spot of the corner stones — an opaque texel of them, where it lies — that
 * the canvas can tell from the wall under it. */
interface Sample {
  world: Vector
  /** Away from the wall's middle, in the world: which way these stones look. */
  outward: Vector
  /** One texel across and one texel down, in the world. */
  across: Vector
  down: Vector
  /** The record it is a part of, whose own box a sight of it does not count. */
  record: MapObject['id']
  stones: Rgb
  /** The wall's texel under it, far from `stones` in colour. */
  wall: Rgb
  /** Under its own record's wall; else past that wall's end, in the fin. */
  own: boolean
}

/** A record's own model space and the world the camera stands in, both ways. */
interface Placed {
  record: MapObject
  model: Model
  /** How a corner of it is lit. */
  light(corner: number): Rgb
  toWorld(at: Vector): Vector
  fromWorld(world: Vector): Vector
}

function placed(record: MapObject): Placed {
  const model = modelOf(record.name)
  const turn = modelRotationY(record.yaw)
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  return {
    record,
    model,
    light: cornerLight(record, model),
    // As three/props.ts places a record, and then the battle's root, which is a
    // half turn about x: game (x, y, z) is world (x, -y, -z).
    toWorld: (at) => {
      const x = at[0] * MODEL_SCALE
      const y = at[1] * MODEL_SCALE
      const z = at[2] * MODEL_SCALE
      return [record.x + x * cos + z * sin, record.y * HEIGHT_SCALE - y, -(record.z - x * sin + z * cos)]
    },
    fromWorld: (world) => {
      const dx = world[0] - record.x
      const dz = -world[2] - record.z
      return [
        (dx * cos - dz * sin) / MODEL_SCALE,
        (record.y * HEIGHT_SCALE - world[1]) / MODEL_SCALE,
        (dx * sin + dz * cos) / MODEL_SCALE
      ]
    }
  }
}

/** Off a face's plane by less than this, in model units, a point is on it: a
 * neighbour's point comes back from the world with the float's rounding. */
const ON_PLANE = 0.01

/** The wall's lit texel at a point of the model — on any face but the stones whose
 * plane it lies on — with the ones beside it, which the filter mixes in, and
 * whether the point is well inside that texel; null off the wall's faces. */
function wallAt({ model, light }: Placed, at: Vector): { rgb: Rgb; beside: Rgb[]; inside: boolean } | null {
  for (const group of model.groups) {
    if (isStones(group)) continue
    const { tim } = textureOf(group.texture)
    for (let start = group.start; start < group.start + group.count; start += 3) {
      const tri = [0, 1, 2].map((k) => cornerOf(model, start + k))
      const plane = ([0, 1, 2] as const).find(
        (axis) => tri[0].at[axis] === tri[1].at[axis] && tri[1].at[axis] === tri[2].at[axis]
      )
      if (plane === undefined || Math.abs(tri[0].at[plane] - at[plane]) > ON_PLANE) continue
      const [across, along] = plane === 0 ? [1, 2] : plane === 1 ? [0, 2] : [0, 1]
      const found = weights(
        [
          [tri[0].at[across], tri[0].at[along]],
          [tri[1].at[across], tri[1].at[along]],
          [tri[2].at[across], tri[2].at[along]]
        ],
        at[across],
        at[along]
      )
      if (!found) continue
      const u = found[0] * tri[0].u + found[1] * tri[1].u + found[2] * tri[2].u
      const v = found[0] * tri[0].v + found[1] * tri[1].v + found[2] * tri[2].v
      const central = (x: number): boolean => Math.abs((x % 1) - 0.5) <= INSIDE
      const shade = blend([light(start), light(start + 1), light(start + 2)], found)
      const beside = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([du, dv]) => {
        const within = (at: number, size: number): number => Math.min(size - 1, Math.max(0, at))
        return lit(texel(tim, within(u + du, tim.width), within(v + dv, tim.height)).rgb, shade)
      })
      return { rgb: lit(texel(tim, u, v).rgb, shade), beside, inside: central(u) && central(v) }
    }
  }
  return null
}

/** How far from a wall texel's middle a spot may be, in texels, and still have its
 * pixel round into that texel and not the next, whose colour may be the stones'. */
const INSIDE = 0.25

/** A distance between two colours that only a different texel reaches. */
const apart = (a: Rgb, b: Rgb): number =>
  Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

/** Stones and wall this far apart are told from each other for certain. */
const DIFFERENT = 30
/** A pixel this close to a colour is that colour: the distance's haze shifts every
 * channel by a few levels, and half of `DIFFERENT` cannot reach the other one. */
const SAME = DIFFERENT / 2

/** Spots across each texel, kept off its edges. */
const WITHIN = [0.3, 0.5, 0.7]
/** A texel narrower on the screen than this can put the pixel a spot rounds to in
 * the next texel over, whose colour may be the very wall colour being looked for,
 * or round a corner onto a wall in the other shade, which may be the stones'. */
const LEGIBLE_TEXEL = 4

/** Spots across a texel for the FIN, which is a sixth of one wide: fine enough
 * that some land in it. */
const FINELY = [0.025, 0.075, 0.125, 0.175, 0.225, 0.775, 0.825, 0.875, 0.925, 0.975]

/** Every opaque texel spot of a record's corner stones that the canvas can tell
 * from the walls under it: over its own wall, or past its end, the fin, over the
 * next piece's. */
function samplesOf(one: Placed, walls: readonly Placed[]): Sample[] {
  const { model, toWorld } = one
  /** The wall under a world point, of whichever record's wall is there. */
  const wallUnder = (world: Vector): ReturnType<typeof wallAt> => {
    for (const wall of walls) {
      const found = wallAt(wall, wall.fromWorld(world))
      if (found) return found
    }
    return null
  }
  const samples: Sample[] = []
  for (const group of model.groups.filter(isStones)) {
    const { tim } = textureOf(group.texture)
    for (let start = group.start; start < group.start + group.count; start += 3) {
      const tri = [0, 1, 2].map((k) => cornerOf(model, start + k))
      const plane = ([0, 1, 2] as const).find(
        (axis) => tri[0].at[axis] === tri[1].at[axis] && tri[1].at[axis] === tri[2].at[axis]
      )
      if (plane === undefined) continue
      const uv: [number[], number[], number[]] = [
        [tri[0].u, tri[0].v],
        [tri[1].u, tri[1].v],
        [tri[2].u, tri[2].v]
      ]
      // How far the model moves for one texel of u and of v, over this triangle.
      const du1 = tri[1].u - tri[0].u
      const dv1 = tri[1].v - tri[0].v
      const du2 = tri[2].u - tri[0].u
      const dv2 = tri[2].v - tri[0].v
      const det = du1 * dv2 - du2 * dv1
      if (det === 0) continue
      const texelStep = (a: number, b: number): Vector => {
        const step = (axis: 0 | 1 | 2): number =>
          (a * (tri[1].at[axis] - tri[0].at[axis]) + b * (tri[2].at[axis] - tri[0].at[axis])) / det
        const from = toWorld([0, 0, 0])
        const to = toWorld([step(0), step(1), step(2)])
        return [to[0] - from[0], to[1] - from[1], to[2] - from[2]]
      }
      const across = texelStep(dv2, -dv1)
      const down = texelStep(-du2, du1)
      // Not the top and bottom rows: the wall's foot meets the ground and its head
      // the roof, and an antialiased edge there is a third colour altogether.
      for (let row = 1; row < tim.height - 1; row++) {
        for (let column = 0; column < tim.width; column++) {
          for (const fx of [...WITHIN, ...FINELY]) {
            for (const fy of WITHIN) {
              const found = weights(uv, column + fx, row + fy)
              if (!found) continue
              const { rgb: bare, alpha } = texel(tim, column + fx, row + fy)
              if (alpha < 128) continue
              const rgb = lit(bare, blend([one.light(start), one.light(start + 1), one.light(start + 2)], found))
              const at: Vector = [
                found[0] * tri[0].at[0] + found[1] * tri[1].at[0] + found[2] * tri[2].at[0],
                found[0] * tri[0].at[1] + found[1] * tri[1].at[1] + found[2] * tri[2].at[1],
                found[0] * tri[0].at[2] + found[1] * tri[1].at[2] + found[2] * tri[2].at[2]
              ]
              const own = wallAt(one, at) !== null
              // Over the wall, the coarse spots do; the fine ones are for the fin.
              if (own && !WITHIN.includes(fx)) continue
              const world = toWorld(at)
              const under = wallUnder(world)
              // Nothing under it to show instead — a fin round a corner, against
              // whatever is beyond — a spot near a wall texel's edge, or a wall
              // texel near the stones' colour, or beside one that is: the canvas
              // cannot say which of the two it is looking at.
              if (!under || !under.inside) continue
              if ([under.rgb, ...under.beside].some((wall) => apart(wall, rgb) < DIFFERENT)) continue
              const middle = toWorld([
                plane === 0 ? 0 : at[0],
                plane === 1 ? 0 : at[1],
                plane === 2 ? 0 : at[2]
              ])
              samples.push({
                world,
                outward: [world[0] - middle[0], world[1] - middle[1], world[2] - middle[2]],
                across,
                down,
                record: one.record.id,
                stones: rgb,
                wall: under.rgb,
                own
              })
            }
          }
        }
      }
    }
  }
  return samples
}

/** The matrices of a look at the house from somewhere the chase cannot put its eye. */
const lensFrom = (page: Page, look: Look): Promise<ReturnType<DebugHooks['lensFrom']>> =>
  page.evaluate(({ eye, at }) => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.lensFrom(eye, at)
  }, look)

/** That look, drawn on the canvas, and what these pixels of it came out as. */
const pixelsFrom = (page: Page, look: Look, spots: readonly (readonly [number, number])[]): Promise<Rgb[]> =>
  page.evaluate(
    ({ eye, at, spots: wanted }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      return pow.debug.pixelsFrom(eye, at, wanted)
    },
    { ...look, spots }
  )

const fadedNow = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.props().faded
  })

/** A point through a column-major matrix. */
const through = (m: readonly number[], v: readonly number[]): number[] =>
  [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])

/** Stones in one colour palette: a random spot of another wall matches some wall's
 * texel often enough to count, so only a spot the eye has a clear line to is read. */
const BLOCKERS = CAMP.filter((object) => /^ST/.test(object.name)).map((object) => ({
  id: object.id,
  box: boxOf(object)
}))

/** How far a fin spot's sight line stops short of it, out along the wall's face:
 * the fin stands inside its neighbour's box, and its own face is that box's side. */
const CLEAR_OF_THE_FACE = 2

function inSight(sample: Sample, eye: { x: number; y: number; z: number }): boolean {
  const fin = !sample.own
  const [x, y, z] = sample.world
  const faces =
    (eye.x - x) * sample.outward[0] + (eye.y - y) * sample.outward[1] + (eye.z - z) * sample.outward[2]
  if (faces <= 0) return false
  const length = Math.hypot(...sample.outward)
  const lift = fin && length > 0 ? CLEAR_OF_THE_FACE / length : 0
  // World to game, the battle's root: a half turn about x.
  const from = { x: eye.x, y: -eye.y, z: -eye.z }
  const to = {
    x: x + sample.outward[0] * lift,
    y: -(y + sample.outward[1] * lift),
    z: -(z + sample.outward[2] * lift)
  }
  return !BLOCKERS.some(({ id, box }) => (fin || id !== sample.record) && crosses(box, from, to))
}

/** Where a sample lands on a look's screen, and how wide a texel of it is there. */
function screenOf(
  lens: Awaited<ReturnType<typeof lensFrom>>
): (sample: Sample) => { spot: [number, number]; texel: number } | null {
  const onScreen = (world: Vector): [number, number] | null => {
    const clip = through(lens.projection, through(lens.view, [...world, 1]))
    if (clip[3] <= 0) return null
    return [((clip[0] / clip[3] + 1) / 2) * lens.width, ((1 - clip[1] / clip[3]) / 2) * lens.height]
  }
  const span = (from: [number, number], world: Vector, step: Vector): number => {
    const to = onScreen([world[0] + step[0], world[1] + step[1], world[2] + step[2]])
    return to ? Math.hypot(to[0] - from[0], to[1] - from[1]) : 0
  }
  return (sample) => {
    const at = onScreen(sample.world)
    if (!at) return null
    const px = Math.floor(at[0])
    const py = Math.floor(at[1])
    if (px < 0 || py < 0 || px >= lens.width || py >= lens.height) return null
    const texel = Math.min(span(at, sample.world, sample.across), span(at, sample.world, sample.down))
    return { spot: [px, py], texel }
  }
}

interface Count {
  /** Spots on the screen at all. */
  seen: number
  /** …showing the stones: what the original never draws. */
  stones: number
  /** …showing the wall under them. */
  wall: number
}

/** A texel this wide on the screen puts the fin, a sixth of one, a few pixels across,
 * so a fin spot rounds to a pixel of the fin and not of what is beside it. */
const LEGIBLE_FIN_TEXEL = 24

/** Look at the house from there, at the spots of the stones that face the eye, and
 * count what the canvas shows at each. */
async function count(page: Page, all: readonly Sample[], look: Look): Promise<Count> {
  const place = screenOf(await lensFrom(page, look))
  const spots: [number, number][] = []
  const samples: Sample[] = []
  for (const sample of all) {
    if (!inSight(sample, look.eye)) continue
    const at = place(sample)
    if (!at || at.texel < (sample.own ? LEGIBLE_TEXEL : LEGIBLE_FIN_TEXEL)) continue
    spots.push(at.spot)
    samples.push(sample)
  }
  const pixels = await pixelsFrom(page, look, spots)
  const counted: Count = { seen: samples.length, stones: 0, wall: 0 }
  samples.forEach((sample, index) => {
    if (apart(pixels[index], sample.stones) <= SAME) counted.stones++
    else if (apart(pixels[index], sample.wall) <= SAME) counted.wall++
  })
  return counted
}

/** Game space, as the map's own records are, to the world the camera stands in:
 * the battle's root is a half turn about x. */
const world = (x: number, y: number, z: number): { x: number; y: number; z: number } => ({
  x,
  y: -y,
  z: -z
})

/** How far out from a fin a close look at it stands, in world units. */
const FIN_LOOK = 160

/** A close look at each record's fin, face on, at its middle: one per record whose
 * stones have one. */
function finLooks(fin: readonly Sample[]): [string, Look][] {
  const byRecord = new Map<MapObject['id'], Sample[]>()
  for (const sample of fin) {
    const list = byRecord.get(sample.record)
    if (list) list.push(sample)
    else byRecord.set(sample.record, [sample])
  }
  const looks: [string, Look][] = []
  for (const [record, samples] of byRecord) {
    const sorted = [...samples].sort((a, b) => a.world[1] - b.world[1])
    const middle = sorted[Math.floor(sorted.length / 2)]
    const length = Math.hypot(...middle.outward)
    if (length === 0) continue
    const [x, y, z] = middle.world
    const out = middle.outward.map((one) => (one / length) * FIN_LOOK)
    looks.push([
      `record ${record}'s fin`,
      { eye: { x: x + out[0], y: y + out[1], z: z + out[2] }, at: { x, y, z } }
    ])
  }
  return looks
}

test('the house is drawn without its corner stones, and with every wall', () => {
  // exe: objects/prop-texturing.md, 0x45DF70..0x45DF81, dll 0x10012E4B / 0x10012EA3 —
  // on CAMP's house the faces the PC build drops are the `ST018`/`ST019` quads, and
  // no wall body is lost (measured over all 61 maps, objects/prop-keyed-faces.py).
  expect(WALLS.length, 'the house has its wall pieces').toBeGreaterThanOrEqual(12)
  const tims = TEXTURES.map((_, index) => textureOf(index).tim)
  for (const name of new Set(WALLS.map((wall) => wall.name))) {
    const model = modelOf(name)
    const kept = asDrawn(name, model, tims).groups
    expect(kept, `${name} keeps every group but its stones`).toEqual(
      model.groups.filter((group) => !isStones(group))
    )
  }
})

test('no corner stones and no fin at the joints of the house', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page)
  // Out of the way, so nothing is faded and no pig stands in the picture.
  await warp(page, 3000, 3000, 0)
  await expect.poll(() => fadedNow(page), { message: 'nothing to be faded' }).toBe(0)

  // The house's joints. A wall seen at an angle is where the stones used to fight the
  // wall most, and the chase's own eye is too far off for its texels to be told apart
  // there. So these stand nearer than the chase does, the way the aim and the melee
  // views do.
  const GROUND = -1024 // CAMP's house, game space: the walls' foot, CAMP.MAD.
  const looks: [string, Look][] = [
    ['south-east corner', {
      eye: world(-5300, GROUND - 500, 900),
      at: world(-6144, GROUND - 256, 0)
    }],
    ['south-west corner', {
      eye: world(-10060, GROUND - 500, 900),
      at: world(-9216, GROUND - 256, 0)
    }],
    ['the porch', {
      eye: world(-7680, GROUND - 500, 700),
      at: world(-7680, GROUND - 256, -256)
    }],
    ['the west wall, along it', {
      eye: world(-10000, GROUND - 500, -100),
      at: world(-9216, GROUND - 256, -800)
    }]
  ]
  const walls = WALLS.map(placed)
  const samples = walls.flatMap((one) => samplesOf(one, walls))
  const over = samples.filter((sample) => sample.own)
  const fin = samples.filter((sample) => !sample.own)
  const counts: string[] = []
  let stones = 0
  let wall = 0
  let fewest = Infinity
  for (const [name, look] of looks) {
    const counted = await count(page, over, look)
    counts.push(`${name}: ${counted.wall} wall, ${counted.stones} stones, of ${counted.seen}`)
    stones += counted.stones
    wall += counted.wall
    fewest = Math.min(fewest, counted.wall)
  }
  // The fin: the stones' opaque texels past the end of their own wall, over the
  // next piece's, from close by.
  const fins: Count = { seen: 0, stones: 0, wall: 0 }
  let finLooked = 0
  for (const [, look] of finLooks(fin)) {
    const counted = await count(page, fin, look)
    if (counted.seen === 0) continue
    finLooked++
    fins.seen += counted.seen
    fins.stones += counted.stones
    fins.wall += counted.wall
  }
  counts.push(`the fins: ${fins.wall} wall, ${fins.stones} stones, of ${fins.seen} in ${finLooked} looks`)
  console.log(counts.join(', '))
  // A floor on what is told apart, or a projection gone wrong would pass as no
  // stones: the wall has to be seen where the stones would lie, in every look —
  // fewest along the west wall, seen at a slant, where a wall texel is narrow.
  expect(fewest, counts.join('; ')).toBeGreaterThan(20)
  expect(wall, counts.join('; ')).toBeGreaterThan(500)
  expect(stones, counts.join('; ')).toBe(0)
  // …and the fins have to be on the screen, showing the wall, to be found gone.
  expect(finLooked, counts.join('; ')).toBeGreaterThanOrEqual(4)
  expect(fins.wall, counts.join('; ')).toBeGreaterThan(100)
  expect(fins.stones, counts.join('; ')).toBe(0)
  expect(app.errors()).toEqual([])
})
