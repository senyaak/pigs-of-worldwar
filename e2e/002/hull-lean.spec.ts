// PHASE 002 (app) — A HULL ON A SLOPE IS DRAWN LEANING WITH THE GROUND.
//
// `[exe]` objects/vehicle-collision.md § Setting the hull down: 0x49E610 turns
// a hull toward the ground under four corner probes, and the constructor runs
// it four times as the hull is built (0x49E200), then sets it down on its
// probes (0x49E241). The numbers are pinned headless (unit/hullLean.spec.ts,
// unit/hullSetDown.spec.ts); this is what the player sees: OASIS's
// parked TANKs, the first a campaign puts in reach (mission 8), read off the
// DRAWN nodes and checked on the canvas (docs/testing.md § A debug read is not
// a paint check).

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { hullBlocked } from '../../src/lib/game/hullBody'
import { HULL_SHAPES } from '../../src/lib/game/vehicles'
import type { HullOthers } from '../../src/lib/game/hullBody'
import { colliderBox, colliderPose } from '../../src/lib/game/hullCollider'
import { leanBasis } from '../../src/lib/game/hullFrame'
import { leanAtBuild, leansWithGround, levelLean } from '../../src/lib/game/hullLean'
import { hullProbes } from '../../src/lib/game/hullProbes'
import { bodyOf, probesBody, setDownBody, setDownGround, setDownInPlace } from '../../src/lib/game/hullSetDown'
import { cellsOf } from '../../src/lib/game/mapCells'
import type { HullLean } from '../../src/lib/game/hullLean'
import { ObstacleField, boxOf, isPickup } from '../../src/lib/game/obstacles'
import type { Obstacle } from '../../src/lib/game/obstacles'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { VEHICLE_NAMES, vehicleKind } from '../../src/lib/game/vehicles'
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
  along: Spot
  across: Spot
  centre: Spot
  alongWorld: Spot
  centreWorld: Spot
}

/** What this spec asks of the debug surface: the app's own `pow.debug`. */
interface HullDebug {
  hull(id: number): Drawn | null
  paintLean(live: boolean): void
  lensFrom(eye: Spot, at: Spot): { width: number; height: number }
  pixelsFrom(eye: Spot, at: Spot, spots: readonly (readonly [number, number])[]): Rgb[]
}

const MAP = 'OASIS'
const TANK = VEHICLE_NAMES.indexOf('TANK')

/** One of OASIS's tanks, with the lean the engine gives it as it is built —
 * worked out here from the map's own files, not read back from the app. */
interface Parked {
  id: number
  box: Obstacle
  lean: HullLean
  /** Its body once it is set down after those leans, Y-down: where its art is
   * drawn (exe: objects/vehicle-art.md, 0x45E122; 0x49E720). */
  standsAt: number
  /** How much higher the ground is under its +z side than under its −z side,
   * and under its nose than its tail, at its corner probes (Y-down, so a
   * positive rise is a smaller height). */
  rise: { across: number; along: number }
}

const parked = (): Parked[] => {
  const maps = path.join(GAME_DIR, 'Maps')
  const query = new TerrainQuery(parsePmg(readFileSync(path.join(maps, `${MAP}.PMG`))))
  const ground = (x: number, z: number): number => query.height(x, z)
  // The set-down's probes stand on the exe's whole ground, the sampler's
  // (exe: objects/vehicle-collision.md, 0x49E529, 0x49E52E); the leans ask the
  // plane (lib/game/hullSetDown.ts, `setDownGround`).
  const probed = setDownGround(cellsOf(query))
  const shape = HULL_SHAPES[TANK]
  return parsePog(readFileSync(path.join(maps, `${MAP}.POG`)))
    .filter((one) => one.name.toUpperCase() === 'TANK')
    .map((one) => {
      const box = boxOf(one)
      const lean = levelLean()
      leanAtBuild(lean, box, shape, ground)
      const level = leanBasis(box.turn, levelLean())
      const at = (local: Spot): number => {
        const p = level(local)
        return ground(box.x + p.x, box.z + p.z)
      }
      return {
        id: one.id,
        box,
        lean,
        // Set down from where its record stands it (0x49E241), written back
        // whole (0x49E767..0x49E788).
        standsAt: setDownBody(box, lean, shape, probed, bodyOf(box, shape)),
        rise: {
          across: at({ x: 0, y: 0, z: -shape.along / 2 }) - at({ x: 0, y: 0, z: shape.along / 2 }),
          along: at({ x: -shape.across / 2, y: 0, z: 0 }) - at({ x: shape.across / 2, y: 0, z: 0 })
        }
      }
    })
}

const drawnHull = (page: Page, id: number): Promise<Drawn | null> =>
  page.evaluate((id) => (window as unknown as { pow: { debug: HullDebug } }).pow.debug.hull(id), id)

/**
 * What a lens 1300 out along the hull's length and 400 above it sees, looking
 * back at its middle: a grid over the middle of the frame, drawn leaning, drawn
 * level, and drawn leaning again — the last is the control, the same look with
 * nothing changed.
 */
const leaningAndLevel = (page: Page, drawn: Drawn): Promise<{ leaning: Rgb[]; level: Rgb[]; again: Rgb[] }> =>
  page.evaluate(
    (drawn) => {
      const { debug } = (window as unknown as { pow: { debug: HullDebug } }).pow
      const at = drawn.centreWorld
      const eye = {
        x: at.x + drawn.alongWorld.x * 1300,
        y: at.y + drawn.alongWorld.y * 1300 + 400,
        z: at.z + drawn.alongWorld.z * 1300
      }
      const { width, height } = debug.lensFrom(eye, at)
      const spots: [number, number][] = []
      for (let across = -30; across <= 30; across++) {
        for (let down = -30; down <= 30; down++) {
          spots.push([
            Math.floor(width / 2 + (across * width) / 150),
            Math.floor(height / 2 + (down * height) / 150)
          ])
        }
      }
      const leaning = debug.pixelsFrom(eye, at, spots)
      debug.paintLean(false)
      const level = debug.pixelsFrom(eye, at, spots)
      debug.paintLean(true)
      const again = debug.pixelsFrom(eye, at, spots)
      return { leaning, level, again }
    },
    drawn
  )

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24

/** How many of two frames' spots show something else. */
const differing = (a: readonly Rgb[], b: readonly Rgb[]): number =>
  a.filter(
    (pixel, index) =>
      Math.abs(pixel[0] - b[index][0]) + Math.abs(pixel[1] - b[index][1]) + Math.abs(pixel[2] - b[index][2]) > SAME
  ).length

/** The two axes a lean gives, in game space. */
const axes = (box: Obstacle, lean: HullLean): { along: Spot; across: Spot } => {
  const basis = leanBasis(box.turn, lean)
  return { along: basis({ x: 1, y: 0, z: 0 }), across: basis({ x: 0, y: 0, z: 1 }) }
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('every shipped hull on flat ground has its box’s bottom at the probes’ depth, and none is built touching a solid', () => {
  // measured: the remake stands the box with its bottom at the probes' depth
  // under the set-down body (lib/game/hullSetDown.ts). This is the measurement
  // that says so: over the 61 shipped POGs, every ground vehicle placed on flat
  // ground has its record's box bottom on that ground, and the build leaves it
  // where the map put it. (The art is drawn at the body, not the box:
  // e2e/002/hull-art.spec.ts.)
  const maps = path.join(GAME_DIR, 'Maps')
  const pogs = readdirSync(maps).filter((name) => /\.pog$/i.test(name))
  expect(pogs).toHaveLength(61)
  const hulls: string[] = []
  const flat: string[] = []
  const touching: string[] = []
  /** How far each one's box moves as it is built, Y-down. */
  const moved = new Map<string, number>()
  /** The highest ground on those maps, in the exe's units. */
  let highest = 0
  for (const file of pogs) {
    const records = parsePog(readFileSync(path.join(maps, file)))
    const vehicles = records.filter((one) => {
      const kind = vehicleKind(one.name)
      return kind !== null && leansWithGround(kind)
    })
    if (vehicles.length === 0) continue
    const query = new TerrainQuery(parsePmg(readFileSync(path.join(maps, file.replace(/\.pog$/i, '.PMG')))))
    const ground = (x: number, z: number): number => query.height(x, z)
    // The set-down's probes stand on the exe's whole ground, the sampler's
    // (exe: objects/vehicle-collision.md, 0x49E529, 0x49E52E); the leans ask the
    // plane (lib/game/hullSetDown.ts, `setDownGround`).
    const probed = setDownGround(cellsOf(query))
    // The sampler's answer is read as a signed 16-bit word (exe: 0x49E52E):
    // the highest of these maps' vertices, doubled (terrain/height.md, 0x4A5140).
    const cells = cellsOf(query)
    for (let tx = 0; tx < 64; tx++) {
      for (let tz = 0; tz < 64; tz++) highest = Math.max(highest, Math.abs(2 * cells.height(tx, tz)))
    }
    const field = new ObstacleField(records)
    // Every hull built as the engine builds it: four leans, then set down
    // (exe: objects/vehicle-collision.md, 0x49E200, the set-down 0x49E241).
    const built = vehicles.flatMap((one) => {
      const kind = vehicleKind(one.name)
      if (kind === null) return []
      const shape = HULL_SHAPES[kind]
      const box = boxOf(one)
      const lean = levelLean()
      leanAtBuild(lean, box, shape, ground)
      const set = setDownInPlace({ box, kind, lean }, probed)
      // Its collider centred on the body the set-down gives it, as the engine
      // files it (exe: objects/vehicle-collision.md, 0x49E720;
      // lib/game/hullCollider.ts).
      const stood = { box: { ...box, ...set }, mount: 'vehicle' as const, kind, lean }
      field.moveTo(one.id, colliderBox(stood))
      const pose = colliderPose(stood)
      return [{ one, kind, shape, box, lean, set, pose }]
    })
    // What else a hull meets: the other hulls' own boxes and the crates
    // (lib/game/hullBody.ts); the pigs are not placed yet.
    const others: HullOthers = {
      hulls: built.map(({ one, shape, pose }) => ({ id: one.id, shape, pose })),
      crates: records.filter(isPickup).map(boxOf),
      pigs: []
    }
    for (const { one, kind, shape, box, lean, set, pose } of built) {
      const name = `${file} ${one.name} #${one.id}`
      hulls.push(name)
      moved.set(name, set.bottom - box.bottom)
      // Not touching anything solid once it stands there, its box leaned as
      // it was built.
      if (hullBlocked(field, others, one.id, shape, pose)) touching.push(name)
      // On flat ground: the same height under all five probes, level.
      const level = leanBasis(box.turn, levelLean())
      const under = hullProbes(shape).map((local) => {
        const p = level(local)
        return ground(box.x + p.x, box.z + p.z)
      })
      if (under.some((height) => Math.abs(height - under[0]) > 1e-9)) continue
      flat.push(name)
      // The record's box bottom is ON the ground…
      expect(box.bottom, `${name} bottom`).toBeCloseTo(under[0], 6)
      // …which is the probes' depth, half the body's height, under the body
      // the set-down gives it (exe: 0x49E720) — 96 for every ground kind.
      expect(box.bottom - probesBody(box, levelLean(), shape, probed), `${name} depth`).toBeCloseTo(shape.up / 2, 6)
      expect(shape.up / 2).toBe(96)
      // …so the build leaves it exactly where the map put it.
      expect(lean, `${name} lean`).toEqual(levelLean())
      expect(set.bottom, `${name} built`).toBeCloseTo(box.bottom, 6)
      expect(set.top, `${name} built`).toBeCloseTo(box.top, 6)
    }
  }
  // 21 ground vehicles in all, 12 of them on flat ground; the six on OASIS,
  // two on SNAKE and one on BAY are among them (lib/game/vehicles.ts).
  expect(hulls).toHaveLength(21)
  expect(flat).toHaveLength(12)
  expect(touching).toEqual([])
  // measured: no ground a hull stands on reaches past that word, so it never
  // wraps on a shipped map (lib/game/hullSetDown.ts, `setDownGround`).
  expect(highest).toBeLessThan(0x8000)
  // The placements on a slope move as they are built: OASIS's TANK #11 rises
  // 46.5 (Y-down, so its bottom goes up by that), #9 sinks 17 — the probes,
  // asking the ground at whole x and z (0x49E50F, 0x49E51D) and taking the
  // sampler's whole answer there (0x49E529, 0x49E52E), ask for 46.979 and
  // 17.094 (the exe's 93.958 and 34.188, twice ours: lib/game/terrain.ts,
  // `toExeY`; the fraction is the leaned probes' own drop), and the height is
  // written back whole in the exe's units, the fraction cut off on the side it
  // came from: 93 and 34 of the exe's, 46.5 and 17 of ours (exe:
  // objects/vehicle-collision.md, 0x49E767..0x49E788).
  expect(moved.get('OASIS.POG TANK #11')).toBe(-46.5)
  expect(moved.get('OASIS.POG TANK #9')).toBe(17)
})

test("OASIS's tanks are drawn leaning the way the ground under them does", async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, MAP)).toBe(true)

  // Six TANKs on OASIS (lib/game/vehicles.ts, measured over the 61 POGs).
  const tanks = parked()
  expect(tanks.length).toBe(6)

  for (const tank of tanks) {
    const drawn = await drawnHull(page, tank.id)
    expect(drawn, `TANK #${tank.id} is not drawn`).not.toBeNull()
    if (!drawn) continue
    // The drawn node wears the lean four builds give it.
    // exe: objects/vehicle-collision.md, 0x49E200 — four leans as it is built.
    const want = axes(tank.box, tank.lean)
    for (const [name, got, expected] of [
      ['along', drawn.along, want.along],
      ['across', drawn.across, want.across]
    ] as const) {
      expect(Math.abs(got.x - expected.x), `TANK #${tank.id} ${name} x`).toBeLessThan(1e-3)
      expect(Math.abs(got.y - expected.y), `TANK #${tank.id} ${name} y`).toBeLessThan(1e-3)
      expect(Math.abs(got.z - expected.z), `TANK #${tank.id} ${name} z`).toBeLessThan(1e-3)
    }
    // …and it leans TOWARD the higher ground, never away: the side over the
    // higher ground is drawn higher (Y-down, so its y is smaller).
    // exe: 0x49E610 turns away what is left between the hull and the ground.
    if (tank.lean.roll !== 0) expect(Math.sign(-drawn.across.y)).toBe(Math.sign(tank.rise.across))
    if (tank.lean.pitch !== 0) expect(Math.sign(-drawn.along.y)).toBe(Math.sign(tank.rise.along))
    // …and it is drawn where it was SET DOWN after those leans: at its body,
    // half its depth over the highest ground under its five probes.
    // exe: objects/vehicle-collision.md, 0x49E241 — the build sets it down
    // (0x49E720) after the four leans; objects/vehicle-art.md, 0x45E122 — the
    // art is drawn at the body.
    expect(Math.abs(drawn.centre.x - tank.box.x), `TANK #${tank.id} x`).toBeLessThan(1e-3)
    expect(Math.abs(drawn.centre.z - tank.box.z), `TANK #${tank.id} z`).toBeLessThan(1e-3)
    expect(Math.abs(drawn.centre.y - tank.standsAt), `TANK #${tank.id} height`).toBeLessThan(1e-3)
  }

  // At least one of them stands on a slope it leans on — the one this map is
  // in the spec for.
  const steepest = [...tanks].sort(
    (a, b) => Math.hypot(b.lean.pitch, b.lean.roll) - Math.hypot(a.lean.pitch, a.lean.roll)
  )[0]
  expect(Math.hypot(steepest.lean.pitch, steepest.lean.roll), 'no OASIS tank leans').toBeGreaterThan(16)

  // On the canvas: looked at down its length, the leaning hull and the same
  // hull drawn level cover different pixels; the same look twice does not.
  const drawn = await drawnHull(page, steepest.id)
  if (!drawn) throw new Error('the steepest tank is not drawn')
  const frames = await leaningAndLevel(page, drawn)
  expect(differing(frames.leaning, frames.again), 'the look is not still').toBe(0)
  expect(differing(frames.leaning, frames.level), 'the lean is not on the canvas').toBeGreaterThan(100)

  expect(app.errors()).toEqual([])
})
