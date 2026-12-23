// The order of the shot's choosers — where a computer pig that means to shoot
// walks first (issue #437, R1). Pure, no Electron.
//
// Every chooser is the exe's and pinned in its own spec (unit/shotLine.spec.ts,
// unit/fallbackSpot.spec.ts, unit/highGround.spec.ts, the lob's and the
// advance's in unit/grunt.spec.ts and unit/computerWalk.spec.ts); this one
// asserts which of them answers, in the order `ai/walk.md` § The shot's walk
// reads at 0x447B6A..0x447D07, and the two early reads the exe never wrote
// (`ai/walk-state.md` § What the two early reads expect, the `[exe-fix]`).
// The worlds run with the walk's patch on (lib/game/walkPatch.ts) unless a
// test plays the shipped core, whose search refuses every goal.

import { test, expect } from '@playwright/test'

import { shotPoint } from '../src/lib/game/shotWalk'
import type { ShotMemory } from '../src/lib/game/shotWalk'
import type { AiWorld, Seen } from '../src/lib/game/ai'
import { NO_FALLBACK } from '../src/lib/game/fallbackSpot'
import type { Fallback } from '../src/lib/game/fallbackSpot'
import { createWalkMemory, dealtBy } from '../src/lib/game/walkMemory'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { createPathObject } from '../src/lib/game/pathSearch'
import { boundsFor } from '../src/lib/game/walkPatch'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import type { Patches } from '../src/lib/game/patches'
import { stillClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'
import type { MapCells } from '../src/lib/game/mapCells'
import { SKILL } from '../src/lib/game/skills'
import { NO_SKILL } from '../src/lib/game/lister'

/** The map's cells: open, dry and flat. */
const OPEN: MapCells = { flags: () => 0, height: () => 0 }

/**
 * The search grid's tiles with the line of the last shot's goals walled off.
 * For a pig at the origin and a target up +z on the roll of 0.5, the line's
 * point is (−3134, 7568), tile (25, 46), at the count 0 and (−3982, 5959),
 * tile (24, 43), at the count 1 (unit/shotLine.spec.ts). Walled, the line
 * finds no path and answers false (0x448836..0x44884F).
 */
const LINE_GOALS = (tx: number, tz: number): number => (tx >= 22 && tx <= 27 && tz >= 41 && tz <= 48 ? 0x80 : 0)

/** The target's id, and where the target stands far off: beyond 4096. */
const TARGET = 7
const FAR: Seen = { x: 0, y: 0, z: 9000, health: 50, id: TARGET }
/** …and within it. */
const NEAR: Seen = { x: 0, y: 0, z: 4000, health: 50, id: TARGET }

/** Where the advance ends for `FAR`: a path of one leg on the open field,
 * `target − (target − pig) × 2 × ⅓` = 9000 − 6000 (0x447EE8..0x447F35). */
const ADVANCED = { x: 0, z: 3000 }

/** A spot at tile (36, 30), its corner (2048, −1024) (0x448493..0x4484B6). */
const SPOT = { tx: 36, tz: 30 }
const CORNER = { x: 2048, z: -1024 }

/** The walk's patch on: the search runs. */
const WALK_PATCH: Patches = { ...SHIPPED_PATCHES, walk: true }

const world = (over: {
  patches?: Patches
  rank?: number
  health?: number
  players?: number
  inside?: AiWorld['acting']['inside']
  tiles?: (tx: number, tz: number) => number
  cells?: MapCells
}): AiWorld => {
  const start = { x: GRID_OFFSET, z: GRID_OFFSET }
  const rank = over.rank ?? 0
  const inVehicle = over.inside !== undefined && over.inside !== null && over.inside.mount === 'vehicle'
  const patches = over.patches ?? WALK_PATCH
  let paths: ReturnType<AiWorld['pathObject']> | null = null
  return {
    timeLeft: 45,
    wits: 0,
    mapId: 0,
    secondLap: false,
    patches,
    previous: null,
    mayAct: true,
    acting: {
      id: 0,
      x: 0,
      y: 0,
      z: 0,
      heading: 0,
      aim: 0,
      // Half its ceiling unless a test says otherwise: not under 30%, so a pig
      // with no spot of its own leaves the map script's chooser alone
      // (0x4484BD..0x4484D8).
      health: over.health ?? 50,
      maxHealth: 100,
      walkStep: 52,
      rank,
      inside: over.inside ?? null,
      holding: null,
      carrying: [],
      fallback: NO_FALLBACK
    },
    handovers: 0,
    round: 0,
    centre: false,
    foes: [],
    field: [],
    gone: [],
    friends: [],
    swimming: false,
    goingHome: false,
    swims: false,
    players: over.players ?? 1,
    thrown: null,
    chargeWait: false,
    airCalled: false,
    jet: null,
    clock: 0,
    crates: [],
    bursts: 0,
    pathField: { pigs: [], decoys: [], built: [], mines: [], loose: [] },
    mounts: [],
    doors: { building: null, vehicle: null },
    // The neutral roll: `rand` odd, the line turned the + way.
    roll: () => 0.5,
    wet: () => false,
    pathObject: () => {
      if (paths === null) {
        const grid = buildGrid(over.tiles ?? (() => 0), [], { ...start, y: 0, size: PIG_CORNER, rank, inVehicle }, over.players ?? 1)
        paths = createPathObject(grid, start, () => [], stillClock, boundsFor(patches))
      }
      return paths
    },
    cells: () => over.cells ?? OPEN,
    // Nothing standing on the open field (the gun test, lib/game/gunLine.ts).
    solids: () => []
  }
}

/** The walk's memory at a turn's first think of a side that has not aimed,
 * of a pig that has dealt with no one and has no spot. */
const memory = (over: Partial<ShotMemory> = {}): ShotMemory => ({
  aimed: null,
  count: 0,
  dealt: null,
  fallback: NO_FALLBACK,
  ...over
})

test('R1: the line of the last shot is tried first, before the range test', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The shot's walk, 0x447B7D — 0x448570 always first. On
  // open ground it finds its path, so a pig 4000 from its target, inside the
  // range test's 4096, walks 8192 along the line all the same
  // (unit/shotLine.spec.ts has the point).
  expect(shotPoint(world({}), NEAR, SKILL.RIFLE, memory()).point).toEqual({ x: -3134, z: 7568 })
})

test('R1: the map script’s point next, and over the line’s in a game of one player', { tag: '@nodata' }, () => {
  const spot: Fallback = { tile: SPOT, when: -1, ended: 0 }
  // exe: ai/walk-choice.md § The map script's point — 0x448440 writes its
  // spot over the line's point before any test (0x448493..0x4484B6), while
  // `[ai+0x462]` keeps the line's true (0x447B82): the pig walks to its spot
  // though the chooser did not take it.
  // Its answer, false, is what 0x447BDB writes into `[ai+0x4F8]`.
  const kept = shotPoint(world({}), NEAR, SKILL.RIFLE, memory({ fallback: spot }))
  expect(kept).toEqual({ point: CORNER, fallback: spot, scriptPoint: false })
  // The line walled off: a first-turn spot is taken (0x4484E1..0x4484F0),
  // the state left at 0 and −1 (0x44851C..0x448525), and the search to it
  // finds a path, so the answer is true (0x448547..0x448557; `ai/scorer-arms.md`
  // § The byte `[ai+0x4F8]`, 0x447BDB).
  const first: Fallback = { tile: SPOT, when: 0, ended: 0 }
  const taken = shotPoint(world({ tiles: LINE_GOALS }), FAR, SKILL.RIFLE, memory({ fallback: first }))
  expect(taken).toEqual({ point: CORNER, fallback: { tile: SPOT, when: 0, ended: -1 }, scriptPoint: true })
  // exe: 0x448474..0x448484 — in a game of two the chooser answers false
  // and writes nothing: the line's point stands.
  expect(shotPoint(world({ players: 2 }), NEAR, SKILL.RIFLE, memory({ fallback: first }))).toEqual({
    point: { x: -3134, z: 7568 },
    fallback: first,
    scriptPoint: false
  })
})

test('#681 R1: the shipped core — the chooser takes the spot, but finds no path, so the answer is false', { tag: '@nodata' }, () => {
  // exe: ai/walk/refusal.md — on the PC every search is refused, so 0x448440's
  // search to a spot it takes finds no path (0x448547..0x448557) and 0x447BDB
  // writes `[ai+0x4F8]` clear (`ai/scorer-arms.md` § The byte `[ai+0x4F8]`).
  const first: Fallback = { tile: SPOT, when: 0, ended: 0 }
  const core = shotPoint(world({ tiles: LINE_GOALS, patches: SHIPPED_PATCHES }), FAR, SKILL.RIFLE, memory({ fallback: first }))
  expect(core.fallback).toEqual({ tile: SPOT, when: 0, ended: -1 })
  expect(core.scriptPoint).toBe(false)
})

test('R1: then the range test — within 4096 a lob’s spot, any other shot from where it stands', { tag: '@nodata' }, () => {
  const walled = world({ tiles: LINE_GOALS })
  // exe: 0x447C02..0x447CFF — not lobbed, no point: "arrived".
  expect(shotPoint(walled, NEAR, SKILL.RIFLE, memory()).point).toBeNull()
  // exe: 0x447C0D..0x447C22 — a lobbed skill takes 0x447FD0: of the eight
  // directions all open, the roll of 0.5 takes the fifth, (0, −1) (0x4C2F00,
  // 0x449D6C..0x449D78); the spot 4096 beyond the target that way, (0, −96),
  // and a third of the way there, −96 − trunc(−192 × ⅓) = −32.
  expect(shotPoint(walled, NEAR, SKILL.GRENADE, memory()).point).toEqual({ x: 0, z: -32 })
})

test('R1: beyond 4096 the first test advances on the target last dealt with, or from a vehicle', { tag: '@nodata' }, () => {
  const walled = { tiles: LINE_GOALS }
  // exe: 0x447C2C..0x447C87 — `[pig+0x7C]` is 1 here (0x448844), so the
  // odd arm, the advance 0x447DC0, is taken when the target is `[pig+0x80]`
  // and the class is not 11..13 — whatever the re-think count says.
  expect(shotPoint(world(walled), FAR, SKILL.RIFLE, memory({ dealt: TARGET, count: 1 })).point).toEqual(ADVANCED)
  // …a medic (11..13) falls to the vehicle test, then to the count: odd, the
  // line again (0x447C8C..0x447CA5), walled, so nothing.
  expect(shotPoint(world({ ...walled, rank: 11 }), FAR, SKILL.RIFLE, memory({ dealt: TARGET, count: 1 })).point).toBeNull()
  // …and a pig in a vehicle (`[pig+0x2EC]` = 3, 0x447C50..0x447C5A)
  // advances whoever it dealt with last.
  const driving = world({ ...walled, inside: { id: 9, mount: 'vehicle', kind: 0, magazine: [], hinge: null } })
  expect(shotPoint(driving, FAR, SKILL.RIFLE, memory({ count: 1 })).point).toEqual(ADVANCED)
  // Neither: an odd count takes the line again.
  expect(shotPoint(world(walled), FAR, SKILL.RIFLE, memory({ count: 1 })).point).toBeNull()
})

test('R1: otherwise, on an even count, the class table’s chooser', { tag: '@nodata' }, () => {
  const walled = { tiles: LINE_GOALS }
  // exe: 0x447CAC..0x447CF4, the bytes at 0x447DAC — classes 0..7 advance.
  for (const rank of [0, 4, 7]) {
    expect(shotPoint(world({ ...walled, rank }), FAR, SKILL.RIFLE, memory()).point).toEqual(ADVANCED)
  }
  // 8..10, the high ground 0x448250: on flat open ground no tile is above 0
  // and no climb tops out above the start, so the top is the pig's own tile,
  // within 1536 of where it stands, and the answer is the pig's own place
  // (0x448378..0x4483B8).
  for (const rank of [8, 10]) {
    expect(shotPoint(world({ ...walled, rank }), FAR, SKILL.RIFLE, memory()).point).toEqual({ x: 0, z: 0 })
  }
  // 11..13: a healing skill advances, any other takes the line (0x447CCA..
  // 0x447CDC; the flag 0x447BAF..0x447BC3).
  expect(shotPoint(world({ ...walled, rank: 12 }), FAR, SKILL.MEDIC_DART, memory()).point).toEqual(ADVANCED)
  expect(shotPoint(world({ ...walled, rank: 12 }), FAR, SKILL.RIFLE, memory()).point).toBeNull()
  // 14..16: under 50 points the line, else the advance (0x447CDE..0x447CEF).
  expect(shotPoint(world({ ...walled, rank: 15, health: 49 }), FAR, SKILL.RIFLE, memory()).point).toBeNull()
  expect(shotPoint(world({ ...walled, rank: 15, health: 50 }), FAR, SKILL.RIFLE, memory()).point).toEqual(ADVANCED)
})

test('R1 exe-fix: a pig that has dealt with no one is not "after the same target"', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk-state.md § What the two early reads expect, 0x447C3C —
  // the patch reads `[pig+0x80]` before its first write as 0, the exe's own
  // "no one", and no target is 0. The core holds no pig in a field it never
  // wrote (§ `[pig+0x7C]` and `[pig+0x80]`: `new` does not clear it), the
  // same answer.
  expect(dealtBy(createWalkMemory(), 0)).toBeNull()
  // The remake's pig ids start at 0, and the pig with id 0 is somebody: a
  // target with id 0 is still not "no one".
  const first: Seen = { ...FAR, id: 0 }
  const walled = world({ tiles: LINE_GOALS })
  expect(shotPoint(walled, first, SKILL.RIFLE, memory({ count: 1 })).point).toBeNull()
  expect(shotPoint(walled, first, SKILL.RIFLE, memory({ count: 1, dealt: 0 })).point).toEqual(ADVANCED)
  // The shipped core takes the same arm: the line again (0x447C8C..0x447CA5),
  // its search refused, no point.
  const shipped = world({ tiles: LINE_GOALS, patches: SHIPPED_PATCHES })
  expect(shotPoint(shipped, first, SKILL.RIFLE, memory({ count: 1 })).point).toBeNull()
})

test('R1 exe-fix: before the side’s first aim the line is the bearing to the target', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk-state.md § What the two early reads expect, 0x448598 —
  // `[ai+0x116]` unread is the bearing from the pig to its target in the
  // solver's measure, 2047 for a target down −x (0x41571D..0x415767), turned
  // 256 the + way: the point 8192 out lies toward the target, not toward +x.
  const west: Seen = { x: -4000, y: 0, z: 0, health: 50, id: TARGET }
  expect(shotPoint(world({}), west, SKILL.RIFLE, memory()).point).toEqual({ x: -7572, z: -3122 })
  // Once the side has aimed, the line is the aim's: a bearing of 0, +x.
  expect(shotPoint(world({}), west, SKILL.RIFLE, memory({ aimed: 0 })).point).toEqual({ x: 7568, z: 3134 })
})

test('R2: with the walk’s patch off, nothing of it runs, the first bearing included', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The refusal, 0x461AD8..0x461B0F — the core's search
  // refuses every goal, so the line finds no path; the map's point is not
  // taken; the target within 4096 and the shot not lobbed, no point is
  // chosen (0x447C02..0x447C0B) and the shot is fired from where the pig
  // stands. The same world walks with the patch on (the test above).
  const west: Seen = { x: -4000, y: 0, z: 0, health: 50, id: TARGET }
  const shipped = world({ patches: SHIPPED_PATCHES })
  // exe: ai/walk-state.md § `[ai+0x116]` before the side's first aim — the
  // word is whatever the heap held: unaimed, the shipped core gives it no
  // bearing, and any word the side has aimed on answers the same.
  expect(shotPoint(shipped, west, SKILL.RIFLE, memory()).point).toBeNull()
  expect(shotPoint(world({ patches: SHIPPED_PATCHES }), west, SKILL.RIFLE, memory({ aimed: 0 })).point).toBeNull()
})

test('#501: a walk for a mount left advances to the mount, and nowhere within 4096 of it', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § 0x447A50 for kinds 0x100, 0x400 and 0x10000 —
  // the advance 0x447DC0 goes to the record's `+8` (0x447E17,
  // 0x447E88..0x447EA6), and answers false within 4096 of it
  // (0x447E69..0x447E85); the range test still reads the target `[ai+0x3C4]`
  // (0x447BF8). A class-0 pig on an even count beyond 4096 of its target
  // takes the advance (0x447CF1).
  const walled = world({ tiles: LINE_GOALS })
  const near = { goal: { x: 0, y: 0, z: 1000 }, keep: { mount: 50 } }
  expect(shotPoint(walled, FAR, NO_SKILL, memory(), near).point).toBeNull()
  // The mount 9000 off: one leg, a third of the way to it.
  const far = { goal: { x: 0, y: 0, z: 9000 }, keep: { mount: 50 } }
  expect(shotPoint(walled, FAR, NO_SKILL, memory(), far).point).toEqual(ADVANCED)
  // Within 4096 of the target the skill −1 is no lob: no point (0x447C0D..0x447C22).
  expect(shotPoint(walled, NEAR, NO_SKILL, memory(), far).point).toBeNull()
})
