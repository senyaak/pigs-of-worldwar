// PHASE 002 (domain) — THE LINE HOLDS THE WALK, AND A THROWN PIG WALKS HOME.
//
// Play, 2026-08-26: "там можно чтобы взрывом отбросило за проходимую границу вроде
// - но потом обратно свин сам бежит." The exe's whole of it is `terrain/boundary.md`
// in the disasm repo, and every number below is cited beside its assertion.
//
// The worlds are built to order (unit/fixture.ts). The whole chain on a shipped map,
// the turn's wait included, is e2e/002/walk-home.spec.ts.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import type { Anim } from '../src/lib/game/anim'
import type { BattleCore } from '../src/lib/game/battle/core'
import { listen } from '../src/lib/game/battle/listeners'
import { createState } from '../src/lib/game/battle/state'
import { DeathKind, createCorpses, dispatchedAtOnce } from '../src/lib/game/corpses'
import { createDrowning } from '../src/lib/game/drowning'
import { createBus, handling } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { die, isDead } from '../src/lib/game/health'
import {
  ANIM,
  TURN_SPEED,
  WOUND_SPEED,
  createLocomotion,
  heightWord,
  updateLocomotion
} from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { walkSpeed } from '../src/lib/game/movement'
import { GRUNT_WALK_GRANT } from '../src/lib/game/walkGrant'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { NO_STREAM } from '../src/lib/game/random'
import { GRID_STEP, SIDE } from '../src/lib/game/pathgrid'
import { THROWN_LIMIT, WORLD_LIMIT } from '../src/lib/game/terrain'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { createTumbles, flingVelocity } from '../src/lib/game/tumble'
import { createWalkHome, homeFrom, insideTheBox, pastTheBound } from '../src/lib/game/walkHome'
import { createStepMemory } from '../src/lib/game/sidestep'
import { terrain } from './fixture'

/** The pig under test is a grunt: its record grants 13 (lib/game/walkGrant.ts). */
const WALK_SPEED = walkSpeed(GRUNT_WALK_GRANT)

/** Steps of the engine in one of the exe's frames: 2.4, a frame of 1/25 s cut into
 * the engine's 1/60 (lib/game/engine.ts), so whole frames are counted in steps with
 * the fraction carried, never rounded per frame. */
const STEPS_PER_FRAME = FRAME_SECONDS / STEP_SECONDS

/** The engine steps that make up this many of the exe's frames, to the nearest step. */
const stepsIn = (frames: number): number => Math.round(frames * STEPS_PER_FRAME)

const TILE = 512
/** The column or row a world coordinate is on: (x + 0x4000) >> 9 (0x472DD0). */
const tileOf = (at: number): number => Math.floor((at + 16384) / TILE)
/** …and its centre: (col << 9) − 0x3F00 (0x4732B0). */
const centreOf = (tile: number): number => tile * TILE - 0x3f00

/** The middle of the row z = 0 is on, so the walk from there runs straight along x. */
const ROW = centreOf(tileOf(0))

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    steps: createStepMemory(),
    gone: false,
    drop: null
  }) as unknown as Pig

const flat = (): TerrainQuery => terrain(() => 0)

/** What the walk home is handed of the map's objects: the walking world, and the boxes
 * still in it that the search's probe meets (lib/game/homeProbe.ts). */
type Field = Obstruction & Pick<ObstacleField, 'live'>

/** A map with no objects on it. */
const OPEN: Field = { ...NO_OBSTACLES, live: () => [] }

/** Terrain whose tiles are told apart by column. */
const columns = (type: (col: number) => number, shape: (x: number, z: number) => number = () => 0): TerrainQuery =>
  terrain(shape, (x) => ({ type: type(tileOf(x)) }))

const everywhere = (): boolean => true

/** An acting pig's own state, on the ground where it stands. */
const groundState = (query: TerrainQuery, pig: Pig): LocomotionState => {
  const state = createLocomotion(query, pig.position.x, pig.position.z, pig.heading)
  state.y = pig.position.y
  return state
}

/** The deaths it announced, as (pig, gibbed). */
const deaths = (heard: BattleEvent[]): { pig: number; gibbed: boolean }[] =>
  heard.flatMap((event) => (event.kind === 'killed' ? [{ pig: event.pig, gibbed: event.gibbed === true }] : []))

/**
 * A blast's flight and the line's update together, in the engine's own order: the
 * battle's frame (where the update runs) first, then the tumbles (lib/game/engine.ts).
 * Steps until the pig is dead or has landed. `cell` is where the update last filed it:
 * where it stood when the step before the last one began, since the update runs
 * before the flight moves it.
 */
const thrown = (
  pig: Pig,
  speed: number,
  { training = false, others = [] }: { training?: boolean; others?: Pig[] } = {}
): { heard: BattleEvent[]; tumbles: ReturnType<typeof createTumbles>; cell: { x: number; z: number }; furthest: number } => {
  const query = flat()
  const pigs = [pig, ...others]
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const tumbles = createTumbles({ query, pigs: () => pigs, obstacles: NO_OBSTACLES, mines: { tread: () => false }, training, random: NO_STREAM }, emit)
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => pigs,
    query,
    obstacles: OPEN,
    training,
    riding: () => false,
    tumbles,
    wear: () => {},
    worn: () => null,
    soaked: () => 0,
    mad: () => false,
    asks: () => null,
    emit
  })
  tumbles.fling(pig, flingVelocity(speed, Math.PI / 2))
  let cell = { x: pig.position.x, z: pig.position.z }
  let now = cell
  let furthest = pig.position.x
  for (let step = 0; step < 600 && deaths(heard).length === 0 && tumbles.has(pig); step++) {
    cell = now
    now = { x: pig.position.x, z: pig.position.z }
    home.update(STEP_SECONDS, { acting: null, walkAway: false, loco: createLocomotion(query, 0, 0, 0), fall: () => {}, stepsTo: () => {} })
    tumbles.update(STEP_SECONDS)
    furthest = Math.max(furthest, pig.position.x)
  }
  return { heard, tumbles, cell, furthest }
}

interface Rig {
  home: ReturnType<typeof createWalkHome>
  worn: Map<number, number>
  adopted: LocomotionState[]
  /** What it announced. */
  heard: BattleEvent[]
  /** Run this many of the exe's frames. */
  frames(count: number, where?: { acting?: Pig; walkAway?: boolean }): void
  /** …or of the engine's steps, 2.4 to a frame. */
  steps(count: number, where?: { acting?: Pig; walkAway?: boolean }): void
}

/**
 * The walk home over a world built to order. With `water`, the battle's own drowning
 * runs before it every step, as battle.ts orders the two: its count of frames in the
 * water is what the water's search waits on, and its bite is a hurt that restarts the
 * counter (lib/game/battle/listeners.ts).
 */
const rig = (
  query: TerrainQuery,
  pigs: Pig[],
  {
    obstacles = OPEN,
    training = false,
    water = false,
    mad = false
  }: { obstacles?: Field; training?: boolean; water?: boolean; mad?: boolean } = {}
): Rig => {
  const worn = new Map<number, number>()
  const adopted: LocomotionState[] = []
  const heard: BattleEvent[] = []
  const flying = new Map<number, LocomotionState>()
  const emit = (event: BattleEvent): void => {
    heard.push(event)
    if (event.kind === 'hurt') home.hurt(event.pig)
    // A gibbed body is off the map on the spot, the corpse list's `finish`
    // (lib/game/corpses.ts): the exe's state 8, which the bound lets out (0x46CEB6).
    if (event.kind === 'killed' && event.gibbed === true) {
      const gone = pigs.find((one) => one.id === event.pig)
      if (gone !== undefined) gone.gone = true
    }
  }
  const drowning = createDrowning({ pigs: () => pigs, query, training, poison: { afflict: () => {} }, players: 1 }, emit)
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => pigs,
    query,
    obstacles,
    training,
    riding: () => false,
    tumbles: {
      has: (pig) => flying.has(pig.id),
      aloft: (pig) => flying.has(pig.id),
      adopt: (pig, loco) => {
        flying.set(pig.id, loco)
        adopted.push(loco)
      },
      flight: (pig) => flying.get(pig.id),
      drop: (pig) => flying.delete(pig.id)
    },
    wear: (pig, clip) => worn.set(pig.id, clip),
    worn: (pig) => worn.get(pig.id) ?? null,
    soaked: (pig) => drowning.soaked(pig),
    mad: () => mad,
    asks: () => null,
    emit
  })
  // The engine's steps taken, and the time asked for so far in steps: a frame is not a
  // whole number of steps, so `frames` runs up to the nearest step of the total.
  let taken = 0
  let asked = 0
  const run = (where: { acting?: Pig; walkAway?: boolean }): void => {
    const { acting, walkAway = false } = where
    for (; taken < Math.round(asked); taken++) {
      if (water) drowning.update(STEP_SECONDS, { acting: acting ?? null, walkAway, aloft: () => false, attacking: () => false, riding: () => false })
      home.update(STEP_SECONDS, {
        acting: acting ?? null,
        walkAway,
        loco: acting === undefined ? createLocomotion(query, 0, 0, 0) : groundState(query, acting),
        fall: (loco) => adopted.push(loco),
        stepsTo: () => {}
      })
    }
  }
  const steps: Rig['steps'] = (count, where = {}) => {
    asked += count
    run(where)
  }
  return {
    home,
    worn,
    adopted,
    heard,
    steps,
    frames: (count, where = {}) => {
      asked += count * STEPS_PER_FRAME
      run(where)
    }
  }
}

// ---- the line ----

test('the walk stops at the line', { tag: '@nodata' }, () => {
  const query = flat()
  const state = createLocomotion(query, WORLD_LIMIT - 200, 0, Math.PI / 2)
  for (let step = 0; step < 120; step++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS)
    // exe: terrain/boundary.md, 0x478D32 — ±0x3000, the acting pig's candidate.
    expect(state.x).toBeLessThanOrEqual(0x3000)
  }
  expect(state.x).toBeGreaterThan(WORLD_LIMIT - 40)
})

test('a jump past the line is put at 12256 and stilled', { tag: '@nodata' }, () => {
  const query = flat()
  const state = createLocomotion(query, WORLD_LIMIT - 5, 0, Math.PI / 2)
  state.y = -500
  state.airborne = { vx: 900, vy: -200, vz: 300, bouncing: false, pushIn: null }
  updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
  // exe: terrain/boundary.md, 0x46D5FB and 0x46D60B — x = 0x463F8000 = 12256, then
  // 0x4A9EE0 stills the body.
  expect(state.x).toBe(12256)
  expect(state.airborne?.vx).toBe(0)
  expect(state.airborne?.vz).toBe(0)
  // The hold is the pig's update, after the world's step (0x4A8945): stilled whole, and
  // the pull is the next frame's.
  expect(state.airborne?.vy).toBe(0)
})

/** A flight of one step from soles at `y`, falling from rest or as given. */
const flightFrom = (y: number, held = true): LocomotionState => {
  const query = flat()
  const state = createLocomotion(query, 0, 0, 0)
  state.heldAtLimit = held
  state.y = y
  state.airborne = { vx: 300, vy: 0, vz: 0, bouncing: false, pushIn: null }
  updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
  return state
}

/** The soles under a body at this exe height: its body is 160 over them
 * (`BODY_OVER_FEET`, 0x479878) and the exe's height is up-positive. */
const solesUnder = (height: number): number => 160 - height

test('a flight under the line’s height is put at −14968 and stilled', { tag: '@nodata' }, () => {
  const state = flightFrom(solesUnder(-15040))
  // exe: terrain/boundary.md, 0x46D638 — a word under 0xC568 (−15000) is put at
  // 0xC669E000 = −14968 (0x46D63E), then 0x4A9EE0 stills the body (0x46D64F).
  expect(state.y).toBe(solesUnder(-14968))
  expect(state.airborne?.vx).toBe(0)
  expect(state.airborne?.vy).toBe(0)
  expect(state.airborne?.vz).toBe(0)
})

test('a flight over the line’s height is put at 32734 and stilled', { tag: '@nodata' }, () => {
  const state = flightFrom(solesUnder(32767.5))
  // exe: terrain/boundary.md, 0x46D67C — a word over 0x7FFE is put at 0x46FFBC00 =
  // 32734 (0x46D682), stilled (0x46D693). `ftol` 0x4AE390 truncates: 32767.5 reads 32767.
  expect(state.y).toBe(solesUnder(32734))
  expect(state.airborne?.vy).toBe(0)
})

test('a flight past 32767 reads as a low word and is put under the map', { tag: '@nodata' }, () => {
  const state = flightFrom(solesUnder(40000))
  // exe: terrain/boundary.md, 0x46D638 — `cmp ax`, a 16-bit word: 40000 reads −25536,
  // under −15000, so it is put at −14968 (docs/facts/exe-fixes.md).
  expect(heightWord(state.y)).toBe(-14968)
  expect(state.y).toBe(solesUnder(-14968))
})

test('in mode 13 the height holds nobody either', { tag: '@nodata' }, () => {
  const state = flightFrom(solesUnder(40000), false)
  // exe: terrain/boundary.md, 0x46D574 — mode 13 jumps past the whole hold.
  expect(state.y).toBeLessThan(solesUnder(39990))
  expect(state.airborne?.vx).toBeGreaterThan(0)
})

test('the box and the bound read the height as a word', { tag: '@nodata' }, () => {
  const at = (y: number): Pig['position'] => ({ x: 0, y, z: 0 })
  // exe: terrain/boundary.md, 0x46CDA0 and 0x46CDCC — inside 0x8002..0x7FFE, the body's
  // height made whole (`ftol` 0x4AE390) and compared as a word (`cmp ax`).
  expect(insideTheBox(at(0))).toBe(true)
  expect(insideTheBox(at(solesUnder(32766)))).toBe(true)
  expect(insideTheBox(at(solesUnder(32767.5)))).toBe(false)
  expect(insideTheBox(at(solesUnder(-32766)))).toBe(true)
  expect(insideTheBox(at(solesUnder(-32767)))).toBe(false)
  // 40000 reads −25536: inside.
  expect(insideTheBox(at(solesUnder(40000)))).toBe(true)
  // exe: terrain/boundary.md, 0x46CF68 and 0x46CF94 — the bound's height is the same.
  expect(pastTheBound(at(solesUnder(32767.5)))).toBe(true)
  expect(pastTheBound(at(solesUnder(-32767)))).toBe(true)
  expect(pastTheBound(at(0))).toBe(false)
})

test('standing past the bound’s height it dies at once', { tag: '@nodata' }, () => {
  const pig = pigAt(0, 0)
  pig.position.y = solesUnder(32767.5)
  const { frames, heard } = rig(flat(), [pig])
  frames(1)
  // exe: terrain/boundary.md, 0x46CF94 -> 0x46CFF2..0x46D076 — the bound's arm.
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
})

test('a throw carries past the line', { tag: '@nodata' }, () => {
  const query = flat()
  const pig = pigAt(WORLD_LIMIT - 100, 0)
  const tumbles = createTumbles(
    { query, pigs: () => [pig], obstacles: NO_OBSTACLES, mines: { tread: () => false }, training: false, random: NO_STREAM },
    createBus().emit
  )
  tumbles.fling(pig, flingVelocity(1800, Math.PI / 2))
  let furthest = 0
  for (let step = 0; step < 300; step++) {
    tumbles.update(STEP_SECONDS)
    furthest = Math.max(furthest, pig.position.x)
  }
  // [play] 2026-08-26, and exe: terrain/boundary.md — no pig but the acting one is
  // ever held at ±0x3000.
  expect(furthest).toBeGreaterThan(0x3000)
  expect(pig.position.x).toBeGreaterThan(0x3000)
})

test('the acting pig, thrown once its turn is over, goes past too', { tag: '@nodata' }, () => {
  const query = flat()
  const state = createLocomotion(query, WORLD_LIMIT - 5, 0, 0)
  // exe: terrain/boundary.md, 0x46D574 — the air's clamp is skipped in mode 13, and
  // the blow (0x467C6B -> 0x494430) has written mode 13.
  state.heldAtLimit = false
  state.y = -500
  state.airborne = { vx: 900, vy: -200, vz: 0, bouncing: true, pushIn: null, hurled: true }
  updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
  expect(state.x).toBeGreaterThan(0x3000)
  expect(state.airborne?.vx).toBeGreaterThan(0)
})

test('the flight itself does not stop at 15871: the pig update does', { tag: '@nodata' }, () => {
  const query = flat()
  const state = createLocomotion(query, THROWN_LIMIT - 5, 200, 0)
  state.heldAtLimit = false
  state.y = -500
  state.airborne = { vx: 900, vy: 0, vz: 0, bouncing: true, pushIn: null, hurled: true }
  updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
  // exe: terrain/boundary.md — the ±0x3DFF test is 0x46CF10, in `Pig::Update`'s arm
  // before the state switch, not in the flight.
  expect(THROWN_LIMIT).toBe(15871)
  expect(state.x).toBeGreaterThan(THROWN_LIMIT)
  expect(state.airborne?.vx).toBeGreaterThan(0)
})

// ---- the search ----

test('the search skips what is outside the box and takes the first tile inside', { tag: '@nodata' }, () => {
  const x = -13000
  const col = tileOf(x)
  const row = tileOf(0)
  const target = homeFrom(flat(), x, 0, everywhere, false)
  // exe: water/notes.md, 0x472EC9 skips tiles outside 8..0x37; 0x4732B0 the centre.
  expect(target).toEqual({ x: centreOf(8), z: centreOf(row) })
  expect(col).toBeLessThan(8)
})

test('a wall ring outside the box is never read', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md, 0x472EC9..0x472EE7 runs before the wall test.
  const query = columns((col) => (col === 7 ? 0x80 : 0))
  expect(homeFrom(query, -13000, 0, everywhere, false)).toEqual({ x: centreOf(8), z: centreOf(tileOf(0)) })
})

test('a wall inside the box ends the ray', { tag: '@nodata' }, () => {
  // exe: water/notes.md, 0x472F3E -> 0x473092. Every ray from out here meets column 8,
  // so nothing is left.
  const query = columns((col) => (col === 8 ? 0x80 : 0))
  expect(homeFrom(query, -13000, 0, everywhere, false)).toBeNull()
})

test('on the training ground a wall is a candidate like any other', { tag: '@nodata' }, () => {
  // exe: water/notes.md, 0x472F40 — the wall ends the ray only for clips 5, 6 and 0x4A
  // (0x470160), the swim and the drowning; a pig on dry land wears none.
  const query = columns((col) => (col === 8 ? 0x80 : 0))
  expect(homeFrom(query, -13000, 0, everywhere, true)).toEqual({ x: centreOf(8), z: centreOf(tileOf(0)) })
})

test('water of type 4 or 11 is passed over', { tag: '@nodata' }, () => {
  // exe: water/notes.md, 0x472F6F — bit 5 on those two types.
  const lake = columns((col) => (col === 8 ? 0x24 : col === 9 ? 0x2b : 0))
  expect(homeFrom(lake, -13000, 0, everywhere, false)).toEqual({ x: centreOf(10), z: centreOf(tileOf(0)) })
  // …and on those two only, with the flag.
  const other = columns((col) => (col === 8 ? 0x21 : 0))
  expect(homeFrom(other, -13000, 0, everywhere, false)).toEqual({ x: centreOf(8), z: centreOf(tileOf(0)) })
})

test('a refused tile lets the ray go on', { tag: '@nodata' }, () => {
  // exe: water/notes.md, 0x473007..0x473031 — only success ends the ray.
  const refused = (x: number): boolean => tileOf(x) !== 8
  expect(homeFrom(flat(), -13000, 0, refused, false)).toEqual({ x: centreOf(9), z: centreOf(tileOf(0)) })
})

/** A rock standing on flat ground at (x, z), its box 100 across and deep and 200 tall:
 * a .POG record with only the fields collision reads (formats/pog.ts). */
const rockAt = (x: number, z: number): ObstacleField =>
  new ObstacleField([
    {
      name: 'ROCK',
      id: 1,
      type: 0,
      x,
      y: 100,
      z,
      yaw: Math.PI / 2,
      pitch: 0,
      roll: 0,
      shape: 0,
      box: { x: 100, y: 200, z: 100 },
      flags: 0x13f,
      contents: null,
      fields: new Int16Array(31)
    }
  ])

test('#646 R1 a rock in the probe’s box refuses the tile, though the pig’s own body misses it', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  // 170 east of column 8's centre: its face 120 from the centre, inside the probe's 128
  // and outside the walking pig's own side (80).
  const { home, frames } = rig(flat(), [pig], { obstacles: rockAt(centreOf(8) + 170, ROW) })
  frames(300)
  // exe: terrain/boundary.md, 0x472FA6..0x472FFA — the probe 256 across refuses (8, row),
  // so ray 2 goes on (0x47300E -> 0x473039) to (9, row) at 3² = 9, and ray 1's
  // (8, row + 2) at 2² + 2² = 8 wins (0x47322D..0x473244): it walks home on the diagonal,
  // and is out on the first step inside (0x46E0CB), short of that tile's centre.
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(pig.position.z).toBeGreaterThan(ROW + 512)
  expect(pig.position.z).toBeLessThan(centreOf(tileOf(ROW) + 2))
})

test('#646 R1 another pig in the probe’s box refuses the tile too', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  // 200 east of column 8's centre, its side 120 from it: in the probe, and further than
  // two walking pigs' sides (160).
  const there = pigAt(centreOf(8) + 200, ROW, 2)
  const { home, frames } = rig(flat(), [pig, there])
  frames(300)
  // exe: movement/walk-off.md, 0x478B80 — another pig in the box is an answer of 0.
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(pig.position.z).toBeGreaterThan(ROW + 512)
})

test('#646 R2 a rock clear of the probe leaves the tile its candidate', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  // 200 east of column 8's centre, its face 150 from it: past the probe's 128.
  const { home, frames } = rig(flat(), [pig], { obstacles: rockAt(centreOf(8) + 200, ROW) })
  frames(300)
  // exe: terrain/boundary.md, 0x47300C — accepted, (8, row) is ray 2's at 2² = 4, the
  // nearest: straight home along the row.
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(pig.position.z).toBeCloseTo(ROW, 6)
})

test('the nearest wins, and the lower ray a tie', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md, 0x47322D..0x473244, over the table at 0x4D1010, whose
  // first entry is (0, 1). From the middle of the map rays 0, 2, 4 and 6 all find a
  // tile one away.
  expect(homeFrom(flat(), 256, 256, everywhere, false)).toEqual({ x: 256, z: 768 })
})

test('a ray that found nothing still competes: home in hops that double', { tag: '@nodata' }, () => {
  // exe: terrain/boundary.md, 0x472E49 — every record starts as the pig's own col and
  // row, and the compare does not ask. At tile (2, 2) ray 0 finds nothing and holds
  // 2² + 2² = 8; the real candidate, (8, 8), is 6² + 6² = 72.
  const first = homeFrom(flat(), centreOf(2), centreOf(2), everywhere, false)
  expect(first).toEqual({ x: centreOf(4), z: centreOf(4) })
  // From (4, 4) that is 32 against the real one's 32, and the failed ray comes first:
  // the same tile, as it happens, (8, 8).
  const second = homeFrom(flat(), centreOf(4), centreOf(4), everywhere, false)
  expect(second).toEqual({ x: centreOf(8), z: centreOf(8) })
})

// ---- the walk ----

test('it stands fifty frames, then turns on the spot, then walks', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 0)
  const { home, frames, worn } = rig(flat(), [pig])
  frames(50)
  // exe: terrain/boundary.md, 0x46CE84 — `cmp [pig+0x1A8],0x32`, and `jle`.
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBe(-13000)
  // exe: 0x46CE4C — [0x537FC0] goes up on every frame of it.
  expect(home.waiting()).toBe(1)

  frames(1)
  expect(home.walking(pig)).toBe(true)

  // exe: 0x46DE60..0x46DEC8 — standing to turn, and that is the frame.
  const headingBefore = pig.heading
  frames(5)
  expect(pig.position.x).toBe(-13000)
  expect(pig.heading).toBeCloseTo(headingBefore + 5 * FRAME_SECONDS * TURN_SPEED, 5)
  expect(worn.get(pig.id)).toBe(ANIM.TURN)

  // The bearing is 75 degrees off, 853 of 4096, and it sets off within 0x40 of it, at
  // 0x20 a frame (0x46DEBB): about twenty more, and a little walk.
  frames(22)
  expect(pig.position.x).toBeGreaterThan(-13000)
  expect(worn.get(pig.id)).toBe(ANIM.RUN)
})

test('it runs at its own speed, wounds and all', { tag: '@nodata' }, () => {
  for (const [health, band, clip] of [
    [100, 0, ANIM.RUN],
    [20, 1, ANIM.RUN_WOUNDED],
    [5, 2, ANIM.RUN_HURT]
  ] as const) {
    const pig = pigAt(-15000, ROW)
    pig.health = health
    pig.heading = Math.PI / 2
    const { frames, worn } = rig(flat(), [pig])
    // Fifty-one frames, and the frame that finds it facing already.
    frames(52)
    const from = pig.position.x
    frames(15)
    // exe: terrain/boundary.md, 0x46E10A — `Pig::Walk(0x40)`, the request everything
    // asks for, cut by wounds at 0x46AD38; the clip 0x46C4A5. Fifteen frames of it.
    expect(pig.position.x - from).toBeCloseTo(WALK_SPEED * WOUND_SPEED[band] * 15 * FRAME_SECONDS, -1)
    expect(worn.get(pig.id)).toBe(clip)
  }
})

test('it runs at its record’s grant: a commando at 15', { tag: '@nodata' }, () => {
  const pig = pigAt(-15000, ROW)
  pig.pigClass = 4
  pig.record = 4
  pig.heading = Math.PI / 2
  const { frames } = rig(flat(), [pig])
  frames(52)
  const from = pig.position.x
  frames(15)
  // exe: skills/class-records.md, 0x466AE8 — a campaign COMMANDO's record grants
  // 15, and `Pig::Walk` scales the walk home's 0x40 by it (0x46AD0D)
  expect(pig.position.x - from).toBeCloseTo(walkSpeed(15) * 15 * FRAME_SECONDS, -1)
  expect(walkSpeed(15) - WALK_SPEED).toBeGreaterThan(100)
})

test('it stops on the first step back on dry clear ground', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 0)
  pig.heading = Math.PI / 2
  const { home, frames, worn } = rig(flat(), [pig])
  frames(200)
  expect(home.walking(pig)).toBe(false)
  // exe: terrain/boundary.md, 0x46E0CB — out on the step that lands inside, well short
  // of the tile's centre at 0x4732B0.
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(pig.position.x).toBeLessThan(-WORLD_LIMIT + WALK_SPEED * FRAME_SECONDS + 1)
  expect(pig.position.x).toBeLessThan(centreOf(8))
  // exe: 0x46CD48 — the box test zeroes the counter, and nothing holds the turn now.
  expect(home.waiting()).toBe(0)
  expect(worn.get(pig.id)).toBe(ANIM.IDLE)
})

test('it walks on through water, at the swim, to the tile past it', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  pig.heading = Math.PI / 2
  const query = columns((col) => (col === 8 ? 0x24 : 0))
  const { home, frames, worn } = rig(query, [pig])
  frames(70)
  // exe: terrain/boundary.md, 0x46DFBC and 0x46ADF7: past the line, still wading.
  expect(home.walking(pig)).toBe(true)
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(worn.get(pig.id)).toBe(ANIM.SWIM)
  const from = pig.position.x
  frames(15)
  expect(pig.position.x - from).toBeCloseTo(fromExeSpeed(16) * 15 * FRAME_SECONDS, 0)
  frames(200)
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBeGreaterThanOrEqual(-WORLD_LIMIT + TILE)
})

test('a wall ring costs it only the crawl: never wedged, never refused', { tag: '@nodata' }, () => {
  // A steep rising band of wall in column 7, the ring the mapmakers build on.
  const shape = (x: number): number => (x <= -12800 ? 0 : x <= -12288 ? 700 : 0)
  const query = terrain(
    (x) => shape(x),
    (x) => ({ type: tileOf(x) === 7 ? 0x80 : 0 })
  )
  const pig = pigAt(-13000, ROW)
  pig.heading = Math.PI / 2
  const { home, frames, worn, adopted } = rig(query, [pig])
  frames(60)
  expect(pig.position.x).toBeGreaterThan(-12800)
  // exe: terrain/boundary.md — 0x46ACEE caps the step at 4 up a wall tile, and the
  // walk bit there is the Scramble (0x46C507).
  const from = pig.position.x
  frames(15)
  expect(pig.position.x - from).toBeCloseTo(fromExeSpeed(4) * 15 * FRAME_SECONDS, 0)
  expect(worn.get(pig.id)).toBe(ANIM.SCRAMBLE)
  // exe: 0x46FF91 — state 2 zeroes [pig+0x388], so the hop at 25 frames never fires.
  frames(80)
  expect(adopted).toEqual([])
  expect(home.walking(pig)).toBe(true)
})

test('walking off an object starts a fall, and the wait again', { tag: '@nodata' }, () => {
  const pig = pigAt(-13200, 0)
  pig.heading = Math.PI / 2
  // A deck 400 over flat ground across the walk, ending at x = -12950: the walk
  // home crosses its edge with the ground far more than 32 under the box.
  pig.position.y = -400
  const deck: Field = { ...NO_OBSTACLES, standOn: (x) => (x < -12950 ? -400 : null), live: () => [] }
  const { home, frames, adopted } = rig(flat(), [pig], { obstacles: deck })
  frames(120)
  // exe: terrain/boundary.md, 0x46B969 — TryMove's return of 2; movement/walk-off.md,
  // 0x4795B2 — reached walking off an object, never from the ground alone.
  expect(adopted).toHaveLength(1)
  expect(adopted[0].airborne).not.toBeNull()
  expect(adopted[0].goingHome).toBe(false)
  expect(adopted[0].heldAtLimit).toBe(false)
  expect(home.walking(pig)).toBe(false)
})

// ---- what restarts it ----

test('a hit restarts the wait', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 0)
  const { home, frames } = rig(flat(), [pig])
  frames(40)
  home.hurt(pig.id)
  frames(40)
  // exe: terrain/boundary.md, 0x467BF4 — any damage above zero zeroes the counter
  // (the battle's `hurt`, unit/hitCancelsShot.spec.ts).
  expect(home.walking(pig)).toBe(false)
  frames(12)
  expect(home.walking(pig)).toBe(true)
})

test('a blow stops the walk, and it stands the wait again', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 0)
  pig.heading = Math.PI / 2
  const { home, frames, worn } = rig(flat(), [pig])
  frames(55)
  expect(home.walking(pig)).toBe(true)
  // A blow is a hurt as well: the battle hears both (lib/game/battle/listeners.ts).
  home.hurt(pig.id)
  home.struck(pig.id)
  // exe: terrain/boundary.md, 0x467C47..0x467C50 — a hit of cause 0 drops state 2.
  expect(home.walking(pig)).toBe(false)
  expect(worn.get(pig.id)).toBe(ANIM.IDLE)
  const stood = pig.position.x
  frames(50)
  expect(pig.position.x).toBe(stood)
  frames(3)
  expect(home.walking(pig)).toBe(true)
})

test('the acting pig goes home only in mode 13', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 0)
  const { home, frames } = rig(flat(), [pig])
  frames(60, { acting: pig })
  // exe: terrain/boundary.md, 0x46CE8D..0x46CE9F.
  expect(home.walking(pig)).toBe(false)
  // This engine cashes a blow's mode 13 on the quiet after it, and that quiet must not
  // wait for a walk only the beat after it can start.
  expect(home.waiting()).toBe(0)
  // The counter has been running all the while (0x46CE4C), so it sets off at once.
  frames(1, { acting: pig, walkAway: true })
  expect(home.walking(pig)).toBe(true)
  expect(home.waiting()).toBe(1)
})

/** Water out to the box's first column, dry ground from it on. */
const lake = (): TerrainQuery => columns((col) => (col < 8 ? 0x24 : 0))

test('in the water out there it sets off after more than five frames', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  const { home, frames, heard } = rig(lake(), [pig], { water: true })
  frames(5)
  // exe: water/notes.md, 0x47004A — `[pig+0x384]` more than 5, so not yet…
  expect(home.walking(pig)).toBe(false)
  // exe: water/notes.md, 0x47000D — every frame in the water raises `[0x537FC0]`.
  expect(home.waiting()).toBe(1)
  frames(1)
  // …and on the sixth, for a pig not taking its turn, in any mode (0x470068 -> 0x472DD0).
  expect(home.walking(pig)).toBe(true)
  frames(250)
  // exe: terrain/boundary.md — the search's walk, state 2 (0x473302), out on the first
  // step on dry ground inside the box (0x46DFBC..0x46E0CD).
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(pig.position.x).toBeLessThan(-WORLD_LIMIT + 100)
  expect(home.walking(pig)).toBe(false)
  expect(home.waiting()).toBe(0)
  // The bite was paid all the way (0x4700E5), and it got out alive.
  expect(heard.some((event) => event.kind === 'hurt')).toBe(true)
  expect(isDead(pig)).toBe(false)
})

test('the acting pig in the water out there sets off only in mode 13', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  const { home, frames } = rig(lake(), [pig], { water: true })
  frames(20, { acting: pig })
  // exe: water/notes.md, 0x470072 — the acting pig only when the mode is 13; and the
  // bite keeps the counter's own search from it (0x467BF4).
  expect(home.walking(pig)).toBe(false)
  expect(home.waiting()).toBe(0)
  frames(1, { acting: pig, walkAway: true })
  expect(home.walking(pig)).toBe(true)
})

test('a mad pig in the water out there does not set off', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  const { home, frames } = rig(lake(), [pig], { water: true, mad: true })
  frames(60)
  // exe: water/notes.md, 0x470053 — `[pig+0x3AE]` must be 0; and the bite keeps the
  // counter's fifty frames from passing (0x467BF4).
  expect(home.walking(pig)).toBe(false)
  expect(isDead(pig)).toBe(false)
})

test('on the training ground a swimmer’s ray still ends at a wall', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 300)
  const query = columns((col) => (col < 8 ? 0x24 : col === 8 ? 0x80 : 0))
  const { worn, frames, heard } = rig(query, [pig], { training: true, water: true })
  worn.set(pig.id, ANIM.SWIM)
  frames(5)
  expect(isDead(pig)).toBe(false)
  frames(1)
  // exe: water/notes.md, 0x472F40 — on the training ground the wall ends the ray for
  // clips 5, 6 and 0x4A (0x470160): every ray in meets column 8, the rest skip tiles
  // outside the box, and no ray found anything (0x4730D5..0x47320F). Its kind is the
  // wrong tile's (damage/remains.md, 0x473170): x & 0x3F of −13000 is column 56, open
  // ground with no water bit, and the tile really under it, column 6, is type 4, not
  // 0x0B (0x4731E9) — the land death (0x4731F1; lib/game/noShore.ts).
  expect(isDead(pig)).toBe(true)
  expect(heard.filter((event) => event.kind === 'killed')).toEqual([
    { kind: 'killed', pig: pig.id, noShore: DeathKind.Land }
  ])
})

// ---- the same search inside the box (#1357; the whole battle is unit/swimAshore.spec.ts) ----

/** Water in the middle of the box, dry ground from column 30 on. */
const pond = (): TerrainQuery => columns((col) => (col < 30 ? 0x24 : 0))

test('#1357 R1 inside the box it sets off on the sixth frame, for the shore tile’s centre', { tag: '@nodata' }, () => {
  // Off its own tile's middle by 200, two tiles short of the shore.
  const pig = pigAt(centreOf(28), ROW + 200)
  pig.heading = Math.PI / 2
  const { home, frames, worn, heard } = rig(pond(), [pig], { water: true })
  frames(5)
  // exe: water/notes.md, 0x47004A, 0x47000D.
  expect(home.walking(pig)).toBe(false)
  expect(home.waiting()).toBe(1)
  frames(1)
  expect(home.walking(pig)).toBe(true)
  frames(15)
  expect(worn.get(pig.id)).toBe(ANIM.SWIM)
  expect(pig.position.x).toBeGreaterThan(centreOf(28))
  frames(100)
  // exe: 0x4732B0 the centre is the target; 0x46DFBC out on the first dry step, on
  // the line from where it started to it.
  expect(home.walking(pig)).toBe(false)
  expect(home.waiting()).toBe(0)
  const edge = centreOf(30) - TILE / 2
  expect(pig.position.x).toBeGreaterThanOrEqual(edge)
  expect(pig.position.x).toBeLessThan(edge + 20)
  expect(pig.position.z).toBeCloseTo(ROW + 200 * (1 - (pig.position.x - centreOf(28)) / (2 * TILE)), 0)
  // Inside the box the counter stands at zero, however long the swim (0x46CE26).
  expect(deaths(heard)).toEqual([])
})

test('#1357 R3 a mad pig inside the box is sent by neither, the wait held for it', { tag: '@nodata' }, () => {
  const other = pigAt(centreOf(28), ROW)
  const acting = pigAt(centreOf(28), ROW + 2000, 2)
  const { home, frames } = rig(pond(), [other, acting], { water: true, mad: true })
  frames(30, { acting })
  // exe: water/notes.md, 0x470053.
  expect(home.walking(other)).toBe(false)
  expect(home.waiting()).toBe(1)
  // Mode 13: the timer is asked of the acting pig as well (0x470053 before 0x470068).
  frames(30, { acting, walkAway: true })
  expect(home.walking(other)).toBe(false)
  expect(home.walking(acting)).toBe(false)
  expect(home.waiting()).toBe(2)
})

// ---- the three ways it never comes back ----

test('no ray finding a tile: it dies on the spot', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 300)
  const query = columns((col) => (col === 8 ? 0x80 : 0))
  const { home, frames, heard } = rig(query, [pig])
  frames(50)
  expect(deaths(heard)).toEqual([])
  frames(1)
  // exe: terrain/boundary.md, 0x4730D5..0x47320F — the drowning's arm: the kill
  // tallies (0x4730D5..0x47310D) and the death dispatcher (0x4731F5), where it stands.
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: false }])
  expect(pig.position).toEqual({ x: -13000, y: 0, z: 300 })
  expect(home.walking(pig)).toBe(false)
  frames(1)
  expect(home.waiting()).toBe(0)
  expect(deaths(heard)).toHaveLength(1)
})

test('no ray finding a tile kills on the training ground too', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, 300)
  // On the training ground a wall is a candidate (0x472F40), so nothing is found only
  // where the probe refuses every tile it reaches: one box over all of them.
  const slab = { id: 1, x: -12000, z: 0, top: -400, bottom: 0, halfX: 9000, halfZ: 9000, turn: 0, sloped: false }
  const obstacles: Field = { ...NO_OBSTACLES, live: () => [slab] }
  const { frames, heard } = rig(flat(), [pig], { obstacles, training: true })
  frames(51)
  // exe: terrain/boundary.md, 0x4730D5..0x47320F asks nothing of `[0x5207A8]`.
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: false }])
})

test('thrown past 15871 it dies at once, put back at its own cell', { tag: '@nodata' }, () => {
  const pig = pigAt(THROWN_LIMIT - 400, 300)
  pig.position.y = -400
  const { heard, tumbles, cell, furthest } = thrown(pig, 3000)
  // exe: terrain/boundary.md, 0x46CF10..0x46CFEC — past ±0x3DFF, in the air as well
  // (0x46CEB6 lets out states 8, 3 and 4 only).
  expect(furthest).toBeGreaterThan(THROWN_LIMIT)
  expect(isDead(pig)).toBe(true)
  // 0x46D049..0x46D06C the tallies, and 0x46D076 the death dispatcher's kind 3, the
  // gib's arm (damage/notes.md, 0x467CB1): it comes apart, no dying.
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
  // 0x46CFF2..0x46D023: x and z from [pig+0x2C], [pig+0x2E], which the world step
  // wrote after its last update (0x4A8AAA..0x4A8ACB): where it was a step ago.
  expect(pig.position.x).toBe(cell.x)
  expect(pig.position.z).toBe(cell.z)
  expect(pig.position.x).toBeLessThanOrEqual(THROWN_LIMIT)
  // …and nothing flies a body that has left the world.
  expect(tumbles.has(pig)).toBe(false)
})

test('standing past 15871 it dies at once too', { tag: '@nodata' }, () => {
  const pig = pigAt(THROWN_LIMIT + 100, 0)
  const { frames, heard } = rig(flat(), [pig])
  frames(1)
  // exe: terrain/boundary.md, 0x46CF3C — not after fifty frames, nor five hundred.
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
})

test('on the training ground past 15871 it is put on the line, alive, flying on', { tag: '@nodata' }, () => {
  const pig = pigAt(THROWN_LIMIT - 400, 300)
  pig.position.y = -400
  const query = flat()
  const pigs = [pig]
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const tumbles = createTumbles(
    { query, pigs: () => pigs, obstacles: NO_OBSTACLES, mines: { tread: () => false }, training: true, random: NO_STREAM },
    emit
  )
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => pigs,
    query,
    obstacles: OPEN,
    training: true,
    riding: () => false,
    tumbles,
    wear: () => {},
    worn: () => null,
    soaked: () => 0,
    mad: () => false,
    asks: () => null,
    emit
  })
  tumbles.fling(pig, flingVelocity(3000, Math.PI / 2))
  let put = false
  for (let step = 0; step < 600 && !put; step++) {
    const past = pig.position.x > THROWN_LIMIT
    home.update(STEP_SECONDS, { acting: null, walkAway: false, loco: createLocomotion(query, 0, 0, 0), fall: () => {}, stepsTo: () => {} })
    if (past) {
      // exe: terrain/boundary.md, 0x46D087..0x46D17C — on the training ground x and z
      // are clamped to ±12288 (0x46D0F1, 0x46400000), and nothing stills the body.
      expect(pig.position.x).toBe(WORLD_LIMIT)
      expect(pig.position.z).toBeCloseTo(300, 0)
      expect(tumbles.aloft(pig)).toBe(true)
      expect(tumbles.flight(pig)?.x).toBe(WORLD_LIMIT)
      expect(tumbles.flight(pig)?.airborne?.vx).toBeGreaterThan(0)
      put = true
    }
    tumbles.update(STEP_SECONDS)
  }
  expect(put).toBe(true)
  expect(isDead(pig)).toBe(false)
  expect(deaths(heard)).toEqual([])
})

test('the acting pig past 15871 dies, and its own flight ends', { tag: '@nodata' }, () => {
  const query = flat()
  const pig = pigAt(THROWN_LIMIT - 5, 300)
  pig.position.y = -400
  const other = pigAt(0, 0, 2)
  const loco = createLocomotion(query, pig.position.x, pig.position.z, 0)
  // exe: terrain/boundary.md, 0x467C6B — a blow has already ended its turn, so the
  // air's clamp is off (0x46D574).
  loco.heldAtLimit = false
  loco.y = pig.position.y
  loco.airborne = { vx: 3000, vy: 0, vz: 0, bouncing: true, pushIn: null, hurled: true }
  const { home, heard } = rig(query, [pig, other])
  const where = { acting: pig, walkAway: false, loco, fall: () => {}, stepsTo: () => {} }
  // Where the update last filed it: as it found it on the step before the last.
  let cell = { x: pig.position.x, z: pig.position.z }
  let now = cell
  for (let step = 0; step < 20 && !isDead(pig); step++) {
    cell = now
    now = { x: pig.position.x, z: pig.position.z }
    home.update(STEP_SECONDS, where)
    if (isDead(pig)) break
    // The battle's own flight, `flyOn` (lib/game/battle/flight.ts).
    updateLocomotion(loco, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS)
    pig.position = { x: loco.x, y: loco.y, z: loco.z }
  }
  // exe: terrain/boundary.md, 0x46D02F..0x46D039 — the acting pig: `Game::EndTurn`,
  // which the battle answers the moment its acting pig is dead (turnEnd.ts,
  // `clockBeat`); e2e/002/walk-home.spec.ts plays the handover.
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
  expect(loco.airborne).toBeNull()
  expect(loco.x).toBe(cell.x)
  expect(pig.position.x).toBe(cell.x)
  expect(isDead(other)).toBe(false)
})

test('another pig dying past 15871 leaves the acting pig alone', { tag: '@nodata' }, () => {
  const query = flat()
  const acting = pigAt(0, 0, 2)
  const pig = pigAt(THROWN_LIMIT + 100, 0)
  const loco = groundState(query, acting)
  const before = { x: loco.x, z: loco.z }
  const { home, heard } = rig(query, [pig, acting])
  home.update(STEP_SECONDS, { acting, walkAway: false, loco, fall: () => {}, stepsTo: () => {} })
  // exe: terrain/boundary.md, 0x46D02F..0x46D031 — `Game::EndTurn` only when the pig is
  // the acting one (`cmp ebp,esi`).
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
  expect(isDead(acting)).toBe(false)
  expect(loco.x).toBe(before.x)
  expect(loco.z).toBe(before.z)
})

// ---- a corpse past the bound ----

test('R1 a corpse thrown past 15871 comes apart at its own cell, killed again', { tag: '@nodata' }, () => {
  const pig = pigAt(THROWN_LIMIT - 400, 300)
  die(pig)
  pig.position.y = -400
  const { heard, tumbles, cell, furthest } = thrown(pig, 3000)
  // exe: terrain/boundary.md, 0x46CEB6 — the states let out are 8, 3 and 4, not a
  // corpse's 6 or 7, and the bound's test 0x46CF10..0x46CFEC asks no health.
  expect(furthest).toBeGreaterThan(THROWN_LIMIT)
  // exe: 0x46D044..0x46D06C the kill handler and the counters a second time, and
  // 0x46D076 the death dispatcher's kind 3, the gib.
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
  // exe: 0x46CFF2..0x46D023 — put back at [pig+0x2C], [pig+0x2E] first: where it was a
  // step ago.
  expect(pig.position.x).toBe(cell.x)
  expect(pig.position.z).toBe(cell.z)
  expect(pig.position.x).toBeLessThanOrEqual(THROWN_LIMIT)
  expect(tumbles.has(pig)).toBe(false)
})

test('R1 a corpse lying past 15871 on z comes apart too', { tag: '@nodata' }, () => {
  const pig = pigAt(0, -(THROWN_LIMIT + 100))
  die(pig)
  const { frames, heard } = rig(flat(), [pig])
  frames(1)
  // exe: terrain/boundary.md, 0x46CF10..0x46CFEC — x or z outside ±0x3DFF, whatever
  // the state 0x46CEB6 did not let out.
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
})

test('a corpse inside 15871 lies where it is, however long', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  die(pig)
  const { home, frames, heard } = rig(flat(), [pig])
  frames(600)
  // exe: terrain/boundary.md, 0x46CE66..0x46CEAA — states 6 and 7 zero the counter, so
  // 0x46CEDC never finds it past [game+0x4E0]'s 500 frames; and at 0x7F or under it
  // raises no wait (0x46CE46).
  expect(deaths(heard)).toEqual([])
  expect(pig.position.x).toBe(-13000)
  expect(home.walking(pig)).toBe(false)
  expect(home.waiting()).toBe(0)
})

test('on the training ground a corpse past 15871 is put on the line, still a corpse', { tag: '@nodata' }, () => {
  const pig = pigAt(THROWN_LIMIT + 100, 0)
  die(pig)
  const { frames, heard, worn } = rig(flat(), [pig], { training: true })
  frames(1)
  // exe: terrain/boundary.md, 0x46D026 → 0x46D087..0x46D17C — on the training ground
  // the same arm clamps x and z to ±12288, and calls neither the kill handler nor the
  // dispatcher.
  expect(pig.position.x).toBe(WORLD_LIMIT)
  expect(deaths(heard)).toEqual([])
  expect(pig.health).toBe(0)
  // …and nothing in it touches the clip: the body keeps its death's.
  expect(worn.has(pig.id)).toBe(false)
})

test('R1 the second death is tallied again, and the body comes apart', { tag: '@nodata' }, () => {
  const game = new Game(
    {
      players: [
        { name: 'ours', pigNames: ['a'], nation: 0 },
        { name: 'theirs', pigNames: ['b'], nation: 1 }
      ],
      spawns: [0, 1].map((n) => ({ x: 600 * n, z: 0, y: 0, heading: 0, body: NO_BODY }))
    },
    2
  )
  const everyone = (): Pig[] => game.players.flatMap((player) => player.pigs)
  const [ours, theirs] = everyone()
  const query = flat()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const credited: Pig['id'][] = []
  const core = {
    game,
    bus,
    emit: bus.emit,
    everyone,
    state: createState(game, query, () => false),
    scoreboard: { killed: (acting: Pig) => void credited.push(acting.id), hurt: () => undefined }
  } as unknown as BattleCore
  listen(core)
  // The engine's own wiring of a death to the corpse list (lib/game/engine.ts).
  const anim = { setClip: () => {}, overlay: () => {}, playOnce: () => {}, animating: () => false } as unknown as Anim
  const corpses = createCorpses(
    {
      anim,
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 1,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    bus.emit
  )
  bus.on(
    handling({
      killed: ({ pig, gibbed, crushed, noShore }) => {
        const one = everyone().find((candidate) => candidate.id === pig)
        if (one) corpses.claim(one, dispatchedAtOnce(gibbed === true, crushed === true, noShore))
      }
    })
  )
  // Its first death: it lies there unmarked, and no death site's: the turn-end pass
  // would count it when it found it (0x4977D2).
  die(theirs)
  bus.emit({ kind: 'killed', pig: theirs.id })
  expect(core.state.tally.sites.foes).toBe(0)
  expect(corpses.live()).toBe(1)
  // …and lies past the bound.
  theirs.position = { x: THROWN_LIMIT + 100, y: 0, z: 0 }
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: everyone,
    query,
    obstacles: OPEN,
    training: false,
    riding: () => false,
    tumbles: { has: () => false, aloft: () => false, adopt: () => {}, flight: () => undefined, drop: () => {} },
    wear: () => {},
    worn: () => null,
    soaked: () => 0,
    mad: () => false,
    asks: () => null,
    emit: bus.emit
  })
  home.update(STEP_SECONDS, { acting: ours, walkAway: false, loco: groundState(query, ours), fall: () => {}, stepsTo: () => {} })
  // exe: terrain/boundary.md, 0x46D049..0x46D06C — the site's counter, 0x537F14 for a pig
  // of another side than the acting one's…
  expect(core.state.tally.sites.foes).toBe(1)
  // …and 0x46D044, the kill handler, which credits the acting pig
  // (damage/kill-handler.md, 0x467DB9..0x467DC5) a second time.
  expect(credited).toEqual([ours.id, ours.id])
  // exe: 0x46D076 — the dispatcher's kind 3 on the corpse: it comes apart, its wait
  // cut short.
  expect(corpses.live()).toBe(0)
  expect(theirs.gone).toBe(true)
  expect(heard.filter((event) => event.kind === 'remains')).toMatchObject([
    { pig: theirs.id, death: DeathKind.Gibbed, boots: null }
  ])
})

test('an object is sidestepped on the way home', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  pig.heading = Math.PI / 2
  // A prop on the straight line home, with open ground either side of it.
  const obstacles: Field = {
    ...NO_OBSTACLES,
    blocks: (x, z) => Math.hypot(x + 12700, z - ROW) < 100,
    live: () => []
  }
  const { home, frames, steps } = rig(flat(), [pig], { obstacles })
  let from = { ...pig.position }
  for (let step = 0; step < stepsIn(200); step++) {
    steps(1)
    // exe: terrain/boundary.md — the line holds nobody on this walk, the sidestep's
    // scrape included (the probes at 0x4791B0, 0x4792F3): nothing here is a snap to it.
    expect(Math.hypot(pig.position.x - from.x, pig.position.z - from.z)).toBeLessThan(WALK_SPEED * STEP_SECONDS + 1)
    from = { ...pig.position }
  }
  frames(1)
  // exe: movement/step.md, 0x4790D9 — both right angles probed, 8 units along the clear
  // one, and the step counts as taken (return 3): the walk goes on.
  expect(pig.position.x).toBeGreaterThan(-WORLD_LIMIT)
  expect(home.walking(pig)).toBe(false)
  expect(home.waiting()).toBe(0)
})

/** A dead end across the only way home: a prop ahead and a wall of them either side, so
 * it can neither step up nor sidestep, and it looks again and never gets through. */
const DEAD_END: Field = {
  ...NO_OBSTACLES,
  blocks: (x, z) => (x > -12900 && x < -12700) || (x > -13100 && Math.abs(z - ROW) > 5),
  live: () => []
}

test('still out after 500 frames it dies where it stands, walk or no walk', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  pig.heading = Math.PI / 2
  const { home, frames, steps, heard } = rig(flat(), [pig], { obstacles: DEAD_END })
  frames(100)
  // exe: terrain/boundary.md, 0x46B8CC..0x46B8DB — `TryMove` returning 1 ends the walk,
  // and the counter, still over 0x32, searches again next frame: so it is seen both ways.
  const seen = new Set<boolean>()
  for (let sample = 0; sample < 12; sample++) {
    steps(1)
    seen.add(home.walking(pig))
  }
  expect([...seen].sort()).toEqual([false, true])
  frames(387)
  expect(pig.position.x).toBeLessThan(-12700)
  expect(pig.position.x).toBeLessThan(-WORLD_LIMIT)
  expect(home.waiting()).toBe(1)
  expect(isDead(pig)).toBe(false)
  let cell = { x: pig.position.x, z: pig.position.z }
  for (let step = 0; step < stepsIn(20) && !isDead(pig); step++) {
    cell = { x: pig.position.x, z: pig.position.z }
    steps(1)
  }
  // exe: terrain/boundary.md, 0x46CEDC against [game+0x4E0], 0x1F4 written at 0x48F2F4:
  // past 500 frames the same arm as the bound's — put back at its own cell (0x46CFF2),
  // the tallies, and the gib's kind 3 (0x46D076).
  expect(isDead(pig)).toBe(true)
  expect(deaths(heard)).toEqual([{ pig: pig.id, gibbed: true }])
  expect(pig.position.x).toBe(cell.x)
  expect(pig.position.x).toBeLessThan(-WORLD_LIMIT)
  expect(home.walking(pig)).toBe(false)
  frames(1)
  expect(home.waiting()).toBe(0)
})

test('on the training ground, still out after 500 frames, it is put on the line alive', { tag: '@nodata' }, () => {
  const pig = pigAt(-13000, ROW)
  pig.heading = Math.PI / 2
  const { home, frames, heard } = rig(flat(), [pig], { obstacles: DEAD_END, training: true })
  frames(507)
  // exe: terrain/boundary.md, 0x46D087..0x46D17C — the same arm, and on the training
  // ground x is clamped to −12288 (0x46D0B5, 0xC6400000) and the pig lives.
  expect(pig.position.x).toBe(-WORLD_LIMIT)
  expect(isDead(pig)).toBe(false)
  expect(deaths(heard)).toEqual([])
  expect(home.waiting()).toBe(0)
})

// ---- what does not move with it ----

test("the AI's grid does not move with this", { tag: '@nodata' }, () => {
  // pathgrid.ts is derived from the line, ±0x3000 in steps of 128, and a plan never
  // leaves it (docs/facts/map-limit.md).
  expect(GRID_STEP).toBe(128)
  expect(SIDE).toBe(Math.floor((2 * 0x3000) / 128) + 1)
})
