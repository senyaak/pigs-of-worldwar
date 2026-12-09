// PHASE 002 (app) — A VEHICLE'S ART IS DRAWN AT ITS BODY'S CENTRE.
//
// `[exe]` objects/vehicle-art.md: the frame's object loop sends every vehicle
// to the generic draw (the table 0x44E5E8, entry 1), and 0x45E110 hands the
// renderer the body's own position (0x45E122) and 3×3 with no offset. The
// set-down 0x49E720 puts that body 96 over flat ground, so a hull stands sunk
// into it by about a quarter of its height: a TANK's lowest 102 under the
// ground and its top 291.5 over it; an AM_TANK, an AMLAUNCH and a CARRY sink by
// 94 to 96.5 the same way. Where the point is is pinned headless
// (unit/mountCentre.spec.ts); this is the art itself, out of the map archives,
// and a TANK on OASIS read off the DRAWN node and checked on the canvas
// (docs/testing.md § A debug read is not a paint check).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

import { parseArchive } from '../../src/lib/formats/mad'
import { parseModel } from '../../src/lib/formats/model'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { HULL_SHAPES } from '../../src/lib/game/vehicles'
import { leanBasis } from '../../src/lib/game/hullFrame'
import { levelLean } from '../../src/lib/game/hullLean'
import { hullProbes } from '../../src/lib/game/hullProbes'
import { bodyOf, setDownBody, setDownGround, setDownInPlace } from '../../src/lib/game/hullSetDown'
import { cellsOf } from '../../src/lib/game/mapCells'
import { mountCentre } from '../../src/lib/game/mountCentre'
import { boxOf } from '../../src/lib/game/obstacles'
import { MODEL_SCALE } from '../../src/lib/game/scale'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { VEHICLE_NAMES } from '../../src/lib/game/vehicles'
import { expect, test } from '../app'
import { swapMap } from '../controller'
import { GAME_DIR, PHASE_ENV } from '../launch'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page
type Rgb = [number, number, number]

interface Spot {
  x: number
  y: number
  z: number
}

/** A hull as the scene draws it (three/debug.ts, `DrawnHull`). */
interface Drawn {
  centre: Spot
  alongWorld: Spot
  centreWorld: Spot
  art: { top: number; bottom: number }
}

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface HullDebug {
  hull(id: number): Drawn | null
  paintHull(id: number, live: boolean): void
  paintBarrels(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { view: number[]; projection: number[]; width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

const MAPS = path.join(GAME_DIR, 'Maps')

/** One entry of a map archive, by its file name (`TANK.VTX`). */
const entryOf = (map: string, name: string): Uint8Array => {
  const data = readFileSync(path.join(MAPS, `${map}.MAD`))
  const entry = parseArchive(data).entries.find((one) => one.name.toUpperCase() === name)
  if (!entry) throw new Error(`${name} is not in ${map}.MAD`)
  return data.subarray(entry.offset, entry.offset + entry.size)
}

/** The highest and lowest corner of a model as the repo's own reader builds
 * it, in the file's units: y DOWN, twice the drawn size. */
const heightOf = (map: string, model: string): { min: number; max: number } => {
  const { positions } = parseModel(entryOf(map, `${model}.VTX`), entryOf(map, `${model}.NO2`), entryOf(map, `${model}.FAC`))
  let min = Infinity
  let max = -Infinity
  for (let i = 1; i < positions.length; i += 3) {
    min = Math.min(min, positions[i])
    max = Math.max(max, positions[i])
  }
  return { min, max }
}

/** This map's records of one name. */
const recordsOf = (map: string, name: string): ReturnType<typeof parsePog> =>
  parsePog(readFileSync(path.join(MAPS, `${map}.POG`))).filter((one) => one.name.toUpperCase() === name)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test("each ground kind's art, drawn at its body on flat ground, sinks into it by the note's amount", () => {
  // exe: objects/vehicle-art.md § Where a set-down hull's art stands on flat
  // ground — the body 96 over it (0x49E720), the art drawn about the body with
  // no offset (0x45E122), at half its stored size (0x45E443) and y up
  // (afCreateObj2's flipY, 0x45E3F5; the remake's game space is y down, as the
  // file is). The lowest drawn point under the ground, and the top over it:
  const want = [
    // [kind, a map whose archive holds it and places it, under, over]
    ['AMLAUNCH', 'BAY', 96.5, 287],
    ['AM_TANK', 'GENSNOW', 95.5, 285.5],
    ['TANK', 'OASIS', 102, 291.5],
    ['CARRY', 'SNAKE', 94, 286]
  ] as const
  for (const [name, map, under, over] of want) {
    const kind = VEHICLE_NAMES.indexOf(name)
    const record = recordsOf(map, name)[0]
    expect(record, `${map} places no ${name}`).toBeDefined()
    // Set down on flat ground at 0, the way the engine builds it.
    const flat = (): number => 0
    const one = { mount: 'vehicle' as const, kind, box: boxOf(record), lean: levelLean() }
    one.box = { ...one.box, ...setDownInPlace(one, flat) }
    const centre = mountCentre(one).y
    const art = heightOf(map, name)
    // Y-down: the lowest point is the largest y, under the ground at 0.
    expect(centre + art.max * MODEL_SCALE, `${name} under`).toBeCloseTo(under, 6)
    expect(-(centre + art.min * MODEL_SCALE), `${name} over`).toBeCloseTo(over, 6)
  }
})

/** OASIS's TANKs on flat ground, as the engine builds them — the same height
 * under all five probes, so nothing leans them. */
const flatTanks = (): { id: number; ground: number; body: number }[] => {
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(MAPS, 'OASIS.PMG'))))
  const ground = (x: number, z: number): number => query.height(x, z)
  // The set-down's probes stand on the exe's whole ground, the sampler's
  // (exe: objects/vehicle-collision.md, 0x49E529, 0x49E52E); the leans ask the
  // plane (lib/game/hullSetDown.ts, `setDownGround`).
  const probed = setDownGround(cellsOf(query))
  const shape = HULL_SHAPES[VEHICLE_NAMES.indexOf('TANK')]
  return recordsOf('OASIS', 'TANK').flatMap((one) => {
    const box = boxOf(one)
    const level = leanBasis(box.turn, levelLean())
    const under = hullProbes(shape).map((local) => {
      const p = level(local)
      return ground(box.x + p.x, box.z + p.z)
    })
    if (under.some((height) => Math.abs(height - under[0]) > 1e-9)) return []
    return [{ id: one.id, ground: under[0], body: setDownBody(box, levelLean(), shape, probed, bodyOf(box, shape)) }]
  })
}

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

/** How many of two frames' spots show something else. */
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length

interface Band {
  /** Heights over the ground, world units, of the points looked at. */
  from: number
  to: number
}

/** Where the hull is painted, side on: a grid of points on the upright plane
 * down the hull's length through its centre, at the band's heights over the
 * ground, looked at level from 1500 out to one side — drawn with the hull and
 * without it, and with it again as the control. Barrels are off throughout:
 * this is the hull's own art. */
const sideOn = (
  page: Page,
  id: number,
  drawn: Drawn,
  groundWorld: number,
  side: 1 | -1,
  bands: readonly Band[]
): Promise<{ shown: Rgb[]; hidden: Rgb[]; again: Rgb[]; band: number[] }> =>
  page.evaluate(
    ({ id, drawn, groundWorld, side, bands }) => {
      const { debug } = (window as unknown as { pow: { debug: HullDebug } }).pow
      const c = drawn.centreWorld
      const along = drawn.alongWorld
      // Level, a quarter turn from its length.
      const across = { x: -along.z * side, y: 0, z: along.x * side }
      const at = { x: c.x, y: groundWorld + 300, z: c.z }
      const eye = { x: at.x + across.x * 1500, y: at.y, z: at.z + across.z * 1500 }
      const { view, projection, width, height } = debug.lensFrom(eye, at)
      const through = (m: number[], v: number[]): number[] =>
        [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
      const spots: [number, number][] = []
      const band: number[] = []
      bands.forEach((one, index) => {
        for (let h = one.from; h <= one.to; h += 5) {
          for (let d = -280; d <= 280; d += 10) {
            const point = [c.x + along.x * d, groundWorld + h, c.z + along.z * d, 1]
            const clip = through(projection, through(view, point))
            if (clip[3] <= 0) continue
            const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
            const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
            if (x < 0 || y < 0 || x >= width || y >= height) continue
            spots.push([x, y])
            band.push(index)
          }
        }
      })
      debug.paintBarrels(false)
      const shown = debug.pixelsFrom(eye, at, spots)
      debug.paintHull(id, false)
      const hidden = debug.pixelsFrom(eye, at, spots)
      debug.paintHull(id, true)
      const again = debug.pixelsFrom(eye, at, spots)
      debug.paintBarrels(true)
      return { shown, hidden, again, band }
    },
    { id, drawn, groundWorld, side, bands }
  )

test('a TANK on flat ground is drawn with its lowest 102 under the ground and its top 291.5 over it', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'OASIS')).toBe(true)

  // measured: three of OASIS's six TANKs stand on flat ground (the hull-lean
  // spec counts the shipped flat placements).
  const tanks = flatTanks()
  expect(tanks.length).toBeGreaterThan(0)
  for (const tank of tanks) {
    const drawn = await page.evaluate(
      (id) => (window as unknown as { pow: { debug: HullDebug } }).pow.debug.hull(id),
      tank.id
    )
    expect(drawn, `TANK #${tank.id} is not drawn`).not.toBeNull()
    if (!drawn) continue
    // exe: objects/vehicle-art.md, 0x45E122 — drawn at the body, which
    // 0x49E720 sets 96 over flat ground.
    // Soft, so the canvas below is looked at whatever these read.
    expect.soft(Math.abs(drawn.centre.y - tank.body), `TANK #${tank.id} centre`).toBeLessThan(1e-3)
    expect(tank.ground - tank.body).toBeCloseTo(96, 6)
    // exe: objects/vehicle-art.md § Where a set-down hull's art stands — a
    // TANK's lowest drawn point 102 under the ground, its top 291.5 over it
    // (Y-down: under is the larger y).
    expect.soft(drawn.art.bottom - tank.ground, `TANK #${tank.id} under`).toBeCloseTo(102, 3)
    expect.soft(tank.ground - drawn.art.top, `TANK #${tank.id} over`).toBeCloseTo(291.5, 3)
  }

  // On the canvas: side on, the hull is painted up to its top and not past
  // it. Heights over the ground: up to 280 is under its 291.5 top; from 315 is
  // over it, where a hull drawn at its box's middle, 96 higher, still reached
  // (its top at 387.5).
  const tank = tanks[0]
  const drawn = await page.evaluate(
    (id) => (window as unknown as { pow: { debug: HullDebug } }).pow.debug.hull(id),
    tank.id
  )
  if (!drawn) throw new Error(`TANK #${tank.id} is not drawn`)
  // Game space is y down and the world y up (three/battle.ts, the root's turn).
  const groundWorld = -tank.ground
  const bands: Band[] = [
    { from: 160, to: 280 },
    { from: 315, to: 385 }
  ]
  // Whichever side has nothing standing between the lens and the hull.
  const looks = [
    await sideOn(page, tank.id, drawn, groundWorld, 1, bands),
    await sideOn(page, tank.id, drawn, groundWorld, -1, bands)
  ]
  const inBand = (look: (typeof looks)[number], index: number, frame: Rgb[]): Rgb[] =>
    frame.filter((_, i) => look.band[i] === index)
  const painted = (look: (typeof looks)[number], index: number): number =>
    differing(inBand(look, index, look.shown), inBand(look, index, look.hidden))
  const look = painted(looks[0], 0) >= painted(looks[1], 0) ? looks[0] : looks[1]
  expect(differing(look.shown, look.again), 'the look is not still').toBe(0)
  expect(painted(look, 0), 'the hull is not on the canvas under its top').toBeGreaterThan(50)
  expect(painted(look, 1), 'the hull is painted over its 291.5 top').toBe(0)

  expect(app.errors()).toEqual([])
})
