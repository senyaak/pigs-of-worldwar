// PHASE 002 — A MODEL'S TEXTURE IS MAGNIFIED BILINEARLY AND CUT AT ALPHA 8 (#353).
//
// `[exe]` objects/prop-texturing.md § The states it is drawn under: the
// library writes MAGFILTER and MINFILTER once each, both LINEAR, at start-up
// only (dll 0x10006521, 0x10006535, in dll 0x10006380), and MIPFILTER never;
// it turns the alpha test on with ALPHAREF 8 and ALPHAFUNC GREATEREQUAL (dll
// 0x10006556, 0x10006565), a see-through texel being uploaded with alpha 0;
// and the object arm of the flush turns ALPHABLENDENABLE on (dll 0x10004831),
// the device's start-up factors SRCALPHA / INVSRCALPHA standing (dll
// 0x100063E6, 0x100063F5). So a prop's texture seen close up shades smoothly
// from texel to texel, and a tree's leaf fades into what is behind it, cut
// only once the smoothed alpha falls under 8 of 255.
//
// THE PAINT CHECKS (docs/testing.md): a texel edge of a prop is looked at face
// on and close, where one texel covers dozens of pixels, and the canvas is read
// pixel by pixel along the line from the centre of one texel to the centre of
// its neighbour. On that line only those two texels are mixed.
//
// - R1, CAMP's house: the pair of neighbouring wall texels with the most
//   contrast. Magnified LINEAR the colour runs from one end to the other as a
//   ramp; magnified NEAREST it is one step at the half.
// - R2, one of CAMP's TREEP firs: an opaque leaf texel and the see-through
//   texel beside it, the line read twice — as drawn, and with the tree left
//   out — so what the leaf adds over whatever stands behind it is measured,
//   whatever that is. Blended, the leaf's share fades out smoothly and is
//   still there past the half; cut at alpha 0.5 and unblended it drops to
//   nothing in one step at the half; cut at 8 but unblended, its darkened
//   colour stops in one step near the far end.

import type { Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { warp } from '../controller'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePmg, TILE_STEP } from '../../src/lib/formats/pmg'
import type { Model } from '../../src/lib/formats/model'
import { modelRotationY, parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { parseTim } from '../../src/lib/formats/tim'
import type { Tim } from '../../src/lib/formats/tim'
import { asDrawn } from '../../src/lib/game/buildingSets'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { HEIGHT_SCALE, openWaterMask, waterLevelGrid } from '../../src/lib/game/terrain'
import type { DebugHooks } from '../../src/renderer/src/input/pow'

type Rgb = readonly [number, number, number]
/** World space, Y up: the battle's root is game space turned half about x. */
type Vector = readonly [number, number, number]

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))

const CAMP = parsePog(mapFile('CAMP.POG'))
const MAD = mapFile('CAMP.MAD')
const MTD = mapFile('camp.mtd')
const MODELS = new Map(parseArchive(MAD).entries.map((entry) => [entry.name, entry]))
const TIMS: Tim[] = parseArchive(MTD).entries.map((entry) => parseTim(MTD.subarray(entry.offset, entry.offset + entry.size)))

const modelOf = (name: MapObject['name']): Model => {
  const part = (suffix: string): Buffer => {
    const entry = MODELS.get(`${name}${suffix}`)
    if (!entry) throw new Error(`CAMP.MAD has no ${name}${suffix}`)
    return MAD.subarray(entry.offset, entry.offset + entry.size)
  }
  return parseModel(part('.VTX'), part('.NO2'), part('.FAC'))
}

const luminance = ([r, g, b]: Rgb): number => 0.299 * r + 0.587 * g + 0.114 * b
const apart = (a: Rgb, b: Rgb): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])

const texelAt = (tim: Tim, x: number, y: number): { rgb: Rgb; alpha: number } => {
  const at = (y * tim.width + x) * 4
  return { rgb: [tim.rgba[at], tim.rgba[at + 1], tim.rgba[at + 2]], alpha: tim.rgba[at + 3] }
}

const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0]
]

/** As three/props.ts places a record, then the battle's root, a half turn about
 * x: game (x, y, z) is world (x, -y, -z). A proper turn, so a face's front side
 * stays the side its corners wind counter-clockwise to. */
function toWorldOf(record: MapObject): (at: Vector) => Vector {
  const turn = modelRotationY(record.yaw)
  const cos = Math.cos(turn)
  const sin = Math.sin(turn)
  return (at) => {
    const x = at[0] * MODEL_SCALE
    const y = at[1] * MODEL_SCALE
    const z = at[2] * MODEL_SCALE
    return [record.x + x * cos + z * sin, record.y * HEIGHT_SCALE - y, -(record.z - x * sin + z * cos)]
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

/** Two neighbouring texels of one face, where their centres lie in the world. */
interface Pair {
  record: MapObject
  texture: number
  texels: [[number, number], [number, number]]
  from: Vector
  to: Vector
  /** Out of the face, on the side it is drawn from: unit length. */
  normal: Vector
  a: Rgb
  b: Rgb
}

/** Every pair of neighbouring texels whose two centres lie inside one drawn
 * triangle of the record, that `wanted` takes. Only the groups the record draws
 * (a building set's see-through faces are not, lib/game/buildingSets.ts). */
function pairsOf(record: MapObject, wanted: (a: ReturnType<typeof texelAt>, b: ReturnType<typeof texelAt>) => boolean): Pair[] {
  const model = asDrawn(record.name, modelOf(record.name), TIMS)
  const toWorld = toWorldOf(record)
  const pairs: Pair[] = []
  for (const group of model.groups) {
    const tim = TIMS[group.texture]
    for (let start = group.start; start < group.start + group.count; start += 3) {
      const corners = [0, 1, 2].map((k) => start + k)
      // Half a texel in: a UV byte names its texel's centre (objects/prop-texturing.md
      // § The UV, dll 0x10008862), so a texel's centre is at u + 0.5 here.
      const uv = corners.map((c): [number, number] => [model.uvs[c * 2] + 0.5, model.uvs[c * 2 + 1] + 0.5])
      const world = corners.map((c) =>
        toWorld([model.positions[c * 3], model.positions[c * 3 + 1], model.positions[c * 3 + 2]])
      )
      const n = cross(minus(world[1], world[0]), minus(world[2], world[0]))
      const length = Math.hypot(...n)
      if (length === 0) continue
      const normal: Vector = [n[0] / length, n[1] / length, n[2] / length]
      // A look straight down or up has no up to turn by: leave lids and floors out.
      if (Math.abs(normal[1]) > 0.7) continue
      const at = (x: number, y: number): Vector | null => {
        const w = weights(uv, x + 0.5, y + 0.5)
        if (!w) return null
        const axis = (k: 0 | 1 | 2): number => w[0] * world[0][k] + w[1] * world[1][k] + w[2] * world[2][k]
        return [axis(0), axis(1), axis(2)]
      }
      const us = uv.map(([u]) => u)
      const vs = uv.map(([, v]) => v)
      for (let y = Math.max(0, Math.floor(Math.min(...vs))); y < Math.min(tim.height, Math.ceil(Math.max(...vs))); y++) {
        for (let x = Math.max(0, Math.floor(Math.min(...us))); x < Math.min(tim.width, Math.ceil(Math.max(...us))); x++) {
          const here = texelAt(tim, x, y)
          for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            if (nx < 0 || ny < 0 || nx >= tim.width || ny >= tim.height) continue
            const there = texelAt(tim, nx, ny)
            if (!wanted(here, there)) continue
            const from = at(x, y)
            const to = at(nx, ny)
            if (!from || !to) continue
            pairs.push({ record, texture: group.texture, texels: [[x, y], [nx, ny]], from, to, normal, a: here.rgb, b: there.rgb })
          }
        }
      }
    }
  }
  return pairs
}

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

const pixelsFrom = (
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

const fadedNow = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.props().faded
  })

/** A point through a column-major matrix. */
const through = (m: readonly number[], v: readonly number[]): number[] =>
  [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])

/** How far out from the face the eye stands, in lengths of the line: a texel
 * comes out about a hundred pixels across under the chase's lens (the ground's
 * check stands 120 over a 16-unit texel, e2e/002/ground-filter-paint.spec.ts). */
const OUT = 7.5
/** The fewest pixels between the two texel centres for the line to be read. */
const LEGIBLE = 40
/** A pixel this close to a texel's colour is that texel, unlit as a prop is. */
const SAME = 24

/** The line between a pair's two texel centres, read face on: its pixels as
 * drawn, and — if asked — with these records left out. */
async function readLine(
  page: Page,
  pair: Pair,
  without: readonly MapObject['id'][]
): Promise<{ count: number; drawn: Rgb[]; behind: Rgb[] } | null> {
  const half = (k: 0 | 1 | 2): number => (pair.from[k] + pair.to[k]) / 2
  const middle: Vector = [half(0), half(1), half(2)]
  const span = Math.hypot(...minus(pair.to, pair.from))
  const look: Look = {
    eye: {
      x: middle[0] + pair.normal[0] * span * OUT,
      y: middle[1] + pair.normal[1] * span * OUT,
      z: middle[2] + pair.normal[2] * span * OUT
    },
    at: { x: middle[0], y: middle[1], z: middle[2] }
  }
  const lens = await lensFrom(page, look)
  const screen = (world: Vector): [number, number] => {
    const clip = through(lens.projection, through(lens.view, [...world, 1]))
    return [((clip[0] / clip[3] + 1) / 2) * lens.width, ((1 - clip[1] / clip[3]) / 2) * lens.height]
  }
  const start = screen(pair.from)
  const end = screen(pair.to)
  const length = Math.hypot(end[0] - start[0], end[1] - start[1])
  if (length < LEGIBLE) return null
  const count = Math.floor(length)
  const spots: [number, number][] = []
  for (let i = 0; i <= count; i++) {
    const f = i / count
    spots.push([Math.floor(start[0] + (end[0] - start[0]) * f), Math.floor(start[1] + (end[1] - start[1]) * f)])
  }
  const drawn = await pixelsFrom(page, look, spots, [])
  const behind = without.length > 0 ? await pixelsFrom(page, look, spots, without) : drawn
  return { count, drawn, behind }
}

/** The largest change one pixel step makes, as a share of the whole change. */
function steepest(along: readonly number[]): number {
  let most = 0
  for (let i = 1; i < along.length; i++) most = Math.max(most, Math.abs(along[i] - along[i - 1]))
  return most
}

const describe = (pair: Pair, profile: readonly number[]): string =>
  `record ${pair.record.id} ${pair.record.name}, texture ${pair.texture}, texels ${pair.texels[0]} → ${pair.texels[1]}, ` +
  `${profile.length} pixels: ${profile.map((t) => t.toFixed(2)).join(' ')}`

/** How many candidates are tried, each a look or two, before the check gives up. */
const TRIES = 40

/** Where the pig is put out of the way, so nothing is faded and he stands in no look. */
const ASIDE = { x: 3000, z: 3000 }

async function ready(page: Page): Promise<void> {
  await openBattle(page)
  await warp(page, ASIDE.x, ASIDE.z, 0)
  await expect.poll(() => fadedNow(page), { message: 'nothing to be faded' }).toBe(0)
}

/** The least the two ends of a wall line differ on the screen, in luminance. */
const CONTRAST = 20
/** The middle of the line, as fractions of it: magnified NEAREST, the step at
 * the texel edge (the half) leaves these pixels at one end or the other… */
const MIDDLE: [number, number] = [0.3, 0.7]
/** …where a ramp's pixels lie this far inside the two ends. */
const INSIDE = 0.1
/** The most of the change one pixel step may carry: a step carries all of it. */
const STEEPEST = 0.35

test('R1 (#353) a texel edge of the house seen close up is drawn as a ramp, not a step', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await ready(page)
  const walls = CAMP.filter((record) => /^STW/.test(record.name))
  const pairs = walls
    .flatMap((record) => pairsOf(record, (a, b) => a.alpha === 255 && b.alpha === 255))
    .filter((pair) => Math.abs(luminance(pair.a) - luminance(pair.b)) >= 40)
    .sort((p, q) => Math.abs(luminance(q.a) - luminance(q.b)) - Math.abs(luminance(p.a) - luminance(p.b)))
  expect(pairs.length, 'the house has wall texels of contrast').toBeGreaterThan(0)

  let tried = 0
  for (const pair of pairs.slice(0, TRIES)) {
    tried++
    const line = await readLine(page, pair, [])
    // Seen: the two texel centres show the two texels. Anything else — a pair
    // behind another face, or out of the picture — is not this face.
    if (!line || apart(line.drawn[0], pair.a) > SAME || apart(line.drawn[line.count], pair.b) > SAME) continue
    const values = line.drawn.map(luminance)
    const first = values[0]
    const change = values[values.length - 1] - first
    const along = values.map((value) => (value - first) / change)
    const middleOut = along.filter((t, i) => {
      const f = i / line.count
      return f >= MIDDLE[0] && f <= MIDDLE[1] && (t <= INSIDE || t >= 1 - INSIDE)
    })
    const profile = describe(pair, along)
    test.info().annotations.push({ type: 'texel edge', description: `${profile} (candidate ${tried})` })
    // Measured on STW07PWW (record 36), texture 37, texels (15, 8) → (15, 9), 95
    // pixels: magnified LINEAR the steepest step is 0.05 and the middle runs
    // 0.53..0.83; magnified NEAREST it was one step of 1.00 at the half (#353).
    expect(Math.abs(change), `the two texels differ on the screen: ${profile}`).toBeGreaterThanOrEqual(CONTRAST)
    // exe: objects/prop-texturing.md, dll 0x10006521 — MAGFILTER LINEAR: the
    // colour ramps between the texel centres, so no pixel step is the whole edge…
    expect(steepest(along), `no pixel step carries the texel edge: ${profile}`).toBeLessThanOrEqual(STEEPEST)
    // …and the middle of the line is drawn in colours between the two texels'.
    expect(middleOut, `the middle of the line lies between its ends: ${profile}`).toEqual([])
    expect(app.errors()).toEqual([])
    return
  }
  throw new Error(`none of the house's ${tried} sharpest texel pairs could be seen face on`)
})

/** How much brighter what stands behind the leaf must be than the leaf, in
 * luminance: against a brighter background an unblended edge, cut at 0.5 or at
 * 8, steps by more than the whole change. */
const BEHIND_BRIGHTER = 40
/** Past the half of the line, where a cut at 0.5 leaves nothing of the leaf… */
const PAST_HALF: [number, number] = [0.55, 0.9]
/** …the most any channel of a blended pixel may still differ from what is behind. */
const STILL_THERE = 4

test('R2 (#353) a fir\'s see-through edge fades into what is behind it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await ready(page)
  // Firs well away from the pig, in the map's own order.
  const firs = CAMP.filter((record) => record.name === 'TREEP' && Math.hypot(record.x - ASIDE.x, record.z - ASIDE.z) > 2500).slice(0, 4)
  expect(firs.length, 'CAMP has its firs').toBe(4)
  const pairs = firs.flatMap((record) =>
    pairsOf(record, (a, b) => a.alpha === 255 && b.alpha === 0)
      // Dark leaves first: what stands behind is likelier the brighter.
      .sort((p, q) => luminance(p.a) - luminance(q.a))
      .slice(0, TRIES / firs.length)
  )
  expect(pairs.length, 'the firs have see-through edges').toBeGreaterThan(0)

  let tried = 0
  for (const pair of pairs) {
    tried++
    const line = await readLine(page, pair, [pair.record.id])
    if (!line) continue
    const { count, drawn, behind } = line
    // Seen: the leaf texel's centre shows the leaf, and the see-through one's
    // what stands behind — nothing else of the fir is in the way there.
    if (apart(drawn[0], pair.a) > SAME || apart(drawn[count], behind[count]) > SAME) continue
    if (luminance(behind[0]) - luminance(drawn[0]) < BEHIND_BRIGHTER) continue
    // What the leaf adds over what stands behind it, as a share of its whole.
    const share = drawn.map((pixel, i) => luminance(pixel) - luminance(behind[i]))
    const along = share.map((value) => value / share[0])
    const stillThere = drawn.filter((pixel, i) => {
      const f = i / count
      return f >= PAST_HALF[0] && f <= PAST_HALF[1] && apart(pixel, behind[i]) >= STILL_THERE
    })
    const profile = describe(pair, along)
    test.info().annotations.push({
      type: 'see-through edge',
      description: `${profile}; past the half ${stillThere.length} pixels still show the leaf (candidate ${tried})`
    })
    // Measured on TREEP (record 28), texture 84, texels (6, 49) → (5, 49), 95
    // pixels: blended, the leaf's share falls 1.00 → 0.07 with no step over 0.07,
    // 33 pixels past the half still showing it, and is cut in the last four.
    // Cut at 0.5 unblended it dropped from 1.04 to 0 in one step at the half;
    // LINEAR and cut at 8 but unblended, one step of 1.38; NEAREST and blended,
    // one step of 1.04 (#353).
    // exe: dll 0x10004831 ALPHABLENDENABLE with SRCALPHA / INVSRCALPHA, and the
    // filter's smooth alpha (0x10006521): the leaf's share fades, no pixel step
    // carries the edge…
    expect(steepest(along), `no pixel step carries the leaf's edge: ${profile}`).toBeLessThanOrEqual(STEEPEST)
    // …and it is still blended in past the half: the cut is at alpha 8 of 255
    // (0x10006556, 0x10006565), not where the alpha crosses one half.
    expect(stillThere.length, `the leaf still shows past the half: ${profile}`).toBeGreaterThan(0)
    expect(app.errors()).toEqual([])
    return
  }
  throw new Error(`none of ${tried} see-through edges of the firs could be seen face on against a brighter background`)
})

// ---------------------------------------------------------------------------
// R3 and R4 (#353, round 1): WHAT IS BLENDED AND WRITES NO DEPTH STILL LANDS
// OVER A SEE-THROUGH MODEL IN FRONT OF IT.
//
// `[exe]` The library draws one model whole, its opaque faces and then its
// keyed ones (library/coplanar-faces.md, dll 0x1000D6C7..0x1000D797), and the
// flush walks its depth buckets far to near, the models, the sprites and the
// particles among each other (weapons/fire/mark-over-projectile.md § The
// order, dll 0x10003BEF..0x10003C24). So a puff in front of a fir is drawn
// after it and lands on it. The remake draws every model's faces first,
// blended where the texture is see-through, and everything blended that
// writes no depth after them (three/drawOrder.ts): the same picture for a
// thing in front of the fir. These two checks fail if a fir's see-through
// faces are drawn after such a thing — they would cover it.

/** Every corner of a model, as three/props.ts places this record: world space. */
function cornersOf(record: MapObject): Vector[] {
  const model = modelOf(record.name)
  const toWorld = toWorldOf(record)
  const out: Vector[] = []
  for (let c = 0; c * 3 < model.positions.length; c++) {
    out.push(toWorld([model.positions[c * 3], model.positions[c * 3 + 1], model.positions[c * 3 + 2]]))
  }
  return out
}

/** Where a record stands, world space: its origin, which the POG puts at the
 * model's centre (three/props.ts). */
const originOf = (record: MapObject): Vector => [record.x, record.y * HEIGHT_SCALE, -record.z]

/** How far a pixel must move to count, summed over the channels; two draws of
 * the same frozen world are otherwise the same to the last bit
 * (e2e/002/droplet-flame.spec.ts). */
const MOVED = 15
const moved = (a: Rgb, b: Rgb): boolean => apart(a, b) >= MOVED
/** At least this many pixels must have the fir behind and the thing in front. */
const BOTH_FLOOR = 8
/** Of those, at most this share may show the fir alone: the thing is drawn on
 * every one of them (an added flame adds the same over the fir as over what
 * stands behind it). */
const HIDDEN_SHARE = 0.05

/** Sown this far beyond the fir's own reach toward the eye: a flame puff is
 * laid on the droplet and shaken up to 30 a frame for twelve frames (exe:
 * effects/fire-rain-flame.md, 0x48A6D6..0x48A735), so every puff stays in
 * front of every face of the fir. */
const SOW_CLEAR = 500
/** The eye, this far out past the flame, world units, and this far up: puffs
 * swell past a thousand across (e2e/002/droplet-flame.spec.ts). */
const FLAME_EYE_OUT = 1500
const FLAME_EYE_UP = 200
/** As e2e/002/droplet-flame.spec.ts: down within this, then frozen once this
 * many puffs are up. */
const LANDED_MS = 1000
const FROZEN_COUNT = 8
/** Each puff's square is read on a grid this many a side, over its middle half. */
const PUFF_GRID = 5

const sowAndFreeze = (page: Page, x: number, z: number): Promise<string> =>
  page.evaluate(
    ({ x, z, landed, frozenCount }) => {
      const { pow } = window
      if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
      const { debug, battle } = pow
      if (debug.sowDroplet(x, z) === null) return 'no droplet row'
      return new Promise<string>((resolve) => {
        const sown = performance.now()
        const sample = (): void => {
          const up = debug.dropletFlame().length
          if (debug.grenades().length === 0) resolve(`the droplet ended with ${up} puffs up`)
          else if (performance.now() - sown >= landed && up >= frozenCount) {
            battle.pause(true)
            resolve('burning')
          } else if (performance.now() - sown >= 15_000) resolve(`no flame in fifteen seconds: ${up} puffs up`)
          else requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
    },
    { x, z, landed: LANDED_MS, frozenCount: FROZEN_COUNT }
  )

/** The frozen flame from `eye`: a grid over each puff's middle, and the four
 * draws — with and without the flame, with and without the fir. */
const flameReads = (
  page: Page,
  away: Vector,
  fir: MapObject['id']
): Promise<{ lit: Rgb[]; bare: Rgb[]; litNoFir: Rgb[]; bareNoFir: Rgb[] }> =>
  page.evaluate(
    ({ away, fir, out, up, grid }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      const { debug } = pow
      const shown = debug.dropletFlame().filter((one) => one.width > 0)
      if (shown.length === 0) throw new Error('the frozen flame has gone')
      const mean = (k: 'x' | 'y' | 'z'): number => shown.reduce((sum, one) => sum + one[k], 0) / shown.length
      const at = { x: mean('x'), y: mean('y'), z: mean('z') }
      const eye = { x: at.x + away[0] * out, y: at.y + up, z: at.z + away[2] * out }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const toPixel = (point: number[]): [number, number] | null => {
        const clip = through(projection, through(view, [...point, 1]))
        if (clip[3] <= 0) return null
        return [((clip[0] / clip[3] + 1) / 2) * width, ((1 - clip[1] / clip[3]) / 2) * height]
      }
      const spots: [number, number][] = []
      const seen = new Set<string>()
      for (const one of shown) {
        const centre = toPixel([one.x, one.y, one.z])
        const top = toPixel([one.x, one.y + one.width / 2, one.z])
        if (centre === null || top === null) continue
        const reach = Math.abs(centre[1] - top[1]) / 2
        for (let row = 0; row < grid; row++) {
          for (let col = 0; col < grid; col++) {
            const x = Math.round(centre[0] + ((col / (grid - 1)) * 2 - 1) * reach)
            const y = Math.round(centre[1] + ((row / (grid - 1)) * 2 - 1) * reach)
            const key = `${x},${y}`
            if (x < 0 || y < 0 || x >= width || y >= height || seen.has(key)) continue
            seen.add(key)
            spots.push([x, y])
          }
        }
      }
      debug.paintPigs(false)
      debug.paintDropletFlame(true)
      const lit = debug.pixelsFrom(eye, at, spots, [])
      const litNoFir = debug.pixelsFrom(eye, at, spots, [fir])
      debug.paintDropletFlame(false)
      const bare = debug.pixelsFrom(eye, at, spots, [])
      const bareNoFir = debug.pixelsFrom(eye, at, spots, [fir])
      debug.paintDropletFlame(true)
      debug.paintPigs(true)
      return { lit, bare, litNoFir, bareNoFir }
    },
    { away, fir, out: FLAME_EYE_OUT, up: FLAME_EYE_UP, grid: PUFF_GRID }
  )

const pause = (page: Page, wanted: boolean): Promise<void> =>
  page.evaluate((wanted) => {
    const { pow } = window
    if (!pow || !pow.battle) throw new Error('no battle scene is up')
    pow.battle.pause(wanted)
  }, wanted)

const burning = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const { pow } = window
    if (!pow || !pow.debug) throw new Error('no battle scene is up')
    return pow.debug.grenades().length + pow.debug.dropletFlame().length
  })

test('R3 (#353) a flame in front of a fir is drawn over it', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await ready(page)
  const fir = CAMP.find((record) => record.name === 'TREEP' && Math.hypot(record.x - ASIDE.x, record.z - ASIDE.z) > 2500)
  if (!fir) throw new Error('CAMP has its firs')
  const origin = originOf(fir)
  const reach = Math.max(...cornersOf(fir).map((at) => Math.hypot(at[0] - origin[0], at[2] - origin[2])))

  // Four sides of the fir, world space; the first with enough of the fir behind
  // the flame is the one judged.
  const sides: Vector[] = [[1, 0, 0], [0, 0, 1], [-1, 0, 0], [0, 0, -1]]
  let tried = 0
  for (const away of sides) {
    tried++
    // World (x, z) is game (x, −z).
    const sowX = origin[0] + away[0] * (reach + SOW_CLEAR)
    const sowZ = -(origin[2] + away[2] * (reach + SOW_CLEAR))
    const outcome = await sowAndFreeze(page, sowX, sowZ)
    expect(outcome, `the droplet sown ${reach + SOW_CLEAR} from record ${fir.id}`).toBe('burning')
    const { lit, bare, litNoFir, bareNoFir } = await flameReads(page, away, fir.id)
    // The fir behind: it changes the pixel when the flame is not drawn. The
    // flame in front: it changes the pixel when the fir is not drawn.
    const both = lit.flatMap((_, i) => (moved(bare[i], bareNoFir[i]) && moved(litNoFir[i], bareNoFir[i]) ? [i] : []))
    const hidden = both.filter((i) => !moved(lit[i], bare[i]))
    test.info().annotations.push({
      type: 'flame over a fir',
      description: `record ${fir.id}, side ${away}: ${lit.length} pixels over the puffs, ${both.length} with the fir behind, ${hidden.length} of them showing the fir alone`
    })
    await pause(page, false)
    if (both.length >= BOTH_FLOOR) {
      // exe: weapons/fire/mark-over-projectile.md, dll 0x10003BEF — the flush
      // draws far to near, so the flame nearer than the fir lands on it…
      // library/coplanar-faces.md, 0x1000D730 — …the fir's keyed faces drawn
      // within its own model, before the flame, never after it.
      expect(hidden.length, `the flame is drawn over the fir: ${hidden.length} of ${both.length} pixels show the fir alone`)
        .toBeLessThanOrEqual(both.length * HIDDEN_SHARE)
      expect(app.errors()).toEqual([])
      return
    }
    // The next side's flame with this one burnt out, so only one is up.
    await expect.poll(() => burning(page), { timeout: 15_000, message: 'the flame burns out' }).toBe(0)
  }
  throw new Error(`from none of ${tried} sides did the flame stand in front of enough of the fir`)
})

/** The fir stands with its centre at the surface, so its lower half is under
 * the water, and — for the look without water in front — this much higher,
 * all of it over the surface. */
const DRY_LIFT = 1000
/** The eye: this far out from the fir along the water, and this far over the
 * surface; it looks at the fir this far under the surface. */
const WATER_EYE_OUT = 700
const WATER_EYE_UP = 150
const UNDER = 400
/** The look's square, world units either way of where it looks, read on a grid
 * this many a side. */
const SQUARE = 150
const SQUARE_GRID = 9
/** At least this many pixels of the grid must be the fir. */
const FIR_FLOOR = 20

/** CAMP's open water, from the map's own ground: the cell farthest inside it,
 * game space, and the level of its region (lib/game/terrain.ts). */
function widestWater(): { x: number; z: number; level: number; reach: number } {
  const blocks = parsePmg(mapFile('CAMP.PMG'))
  const open = openWaterMask(blocks)
  const levels = waterLevelGrid(blocks)
  const minX = Math.min(...blocks.map((block) => block.x))
  const minZ = Math.min(...blocks.map((block) => block.z))
  let best = { x: 0, z: 0, level: 0, reach: -1 }
  for (let row = 0; row < open.length; row++) {
    for (let col = 0; col < open[row].length; col++) {
      const level = levels[row][col]
      if (!open[row][col] || level === null) continue
      let reach = 0
      const ring = (r: number): boolean => {
        for (let dr = -r; dr <= r; dr++) for (let dc = -r; dc <= r; dc++) if (!open[row + dr]?.[col + dc]) return false
        return true
      }
      while (ring(reach + 1)) reach++
      if (reach > best.reach) best = { x: minX + (col + 0.5) * TILE_STEP, z: minZ + (row + 0.5) * TILE_STEP, level, reach }
    }
  }
  return best
}

const placeProp = (page: Page, id: MapObject['id'], at: { x: number; y: number; z: number }): Promise<void> =>
  page.evaluate(
    ({ id, at }) => {
      const { pow } = window
      if (!pow || !pow.debug) throw new Error('no battle scene is up')
      pow.debug.placeProp(id, at)
    },
    { id, at }
  )

test('R4 (#353) the water over a fir\'s lower half is drawn over it', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await ready(page)
  const fir = CAMP.find((record) => record.name === 'TREEP')
  if (!fir) throw new Error('CAMP has its firs')
  // CAMP's firs all stand on dry ground, so one is stood in the pond for the
  // look: what is judged is the draw order, not where the map puts the fir.
  const water = widestWater()
  expect(water.reach, 'CAMP has open water two tiles in every way').toBeGreaterThanOrEqual(2)

  /** One look at the fir, its centre this far over the surface: the eye and
   * the square move with it, so only what stands between them changes. */
  const lookAt = async (lift: number, without: readonly MapObject['id'][]): Promise<Rgb[]> => {
    const elevation = water.level + lift
    // Game space is Y-down; world is (x, −y, −z) of it.
    await placeProp(page, fir.id, { x: water.x, y: -elevation, z: water.z })
    const look: Look = {
      eye: { x: water.x + WATER_EYE_OUT, y: elevation + WATER_EYE_UP, z: -water.z },
      at: { x: water.x, y: elevation - UNDER, z: -water.z }
    }
    const lens = await lensFrom(page, look)
    const screen = (world: Vector): [number, number] => {
      const clip = through(lens.projection, through(lens.view, [...world, 1]))
      return [((clip[0] / clip[3] + 1) / 2) * lens.width, ((1 - clip[1] / clip[3]) / 2) * lens.height]
    }
    const centre = screen([look.at.x, look.at.y, look.at.z])
    const top = screen([look.at.x, look.at.y + SQUARE, look.at.z])
    const half = Math.abs(centre[1] - top[1])
    const spots: [number, number][] = []
    for (let row = 0; row < SQUARE_GRID; row++) {
      for (let col = 0; col < SQUARE_GRID; col++) {
        const f = (k: number): number => (k / (SQUARE_GRID - 1)) * 2 - 1
        spots.push([Math.round(centre[0] + f(col) * half), Math.round(centre[1] + f(row) * half)])
      }
    }
    return pixelsFrom(page, look, spots, without)
  }

  const dry = await lookAt(DRY_LIFT, [])
  const dryBare = await lookAt(DRY_LIFT, [fir.id])
  const wet = await lookAt(0, [])
  // The fir: it changes the pixel over the surface. Under it, the same pixels
  // with the water in front.
  const firThere = dry.flatMap((pixel, i) => (moved(pixel, dryBare[i]) ? [i] : []))
  const untinted = firThere.filter((i) => !moved(wet[i], dry[i]))
  test.info().annotations.push({
    type: 'water over a fir',
    description: `record ${fir.id} in CAMP's water at (${water.x}, ${water.z}), level ${water.level}: ${firThere.length} pixels of the fir, ${untinted.length} of them untinted under the surface`
  })
  expect(firThere.length, 'the look takes in the fir').toBeGreaterThanOrEqual(FIR_FLOOR)
  // The water sheet is blended and writes no depth (three/terrain.ts); drawn
  // after every model's faces (three/drawOrder.ts), it tints what lies under
  // it, a see-through fir's faces as much as the ground's.
  expect(untinted.length, `the water is drawn over the fir: ${untinted.length} of ${firThere.length} pixels untinted`)
    .toBeLessThanOrEqual(firThere.length * HIDDEN_SHARE)
  expect(app.errors()).toEqual([])
})
