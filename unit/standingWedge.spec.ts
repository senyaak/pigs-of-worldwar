// PHASE 002 (domain) — every pig is on the wedge count, not only the acting one
// and the ones in the air (#238). Pure.
//
// The exe's whole of it is `movement/walls.md` in the disasm repo, § Wedged in a
// wall: `Pig::UpdateGroundState` (0x46fd50) runs off EVERY pig's update and counts
// the frames its own point is in a wall with its feet down (`[pig+0x388]`,
// 0x46fe8a); the pig update reads it (0x46d79e) — past 250 the pig is crushed
// (0x46d7a4), past 25 and not in the air it is thrown out (0x46d8a9..0x46d8b9),
// and the throw puts the count back to 1 (0x46fc92).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { FEET_DOWN, createLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import { seeded } from '../src/lib/game/random'
import { createStandingWedge } from '../src/lib/game/standingWedge'
import type { StandingWedge } from '../src/lib/game/standingWedge'
import { createTumbles } from '../src/lib/game/tumble'
import type { Tumbles } from '../src/lib/game/tumble'
import { countWedge, crushed } from '../src/lib/game/wedge'
import { terrain } from './fixture'

/** Flat ground, a whole-tile wall west of x = 1024 and open ground east of it. */
const WALL_WEST = terrain(
  () => 0,
  (x) => (x < 1024 ? { type: 0x80, slip: 0 } : {})
)
const IN_WALL = 0
const OUT_OF_IT = 4000

const pigAt = (x: number, id: number): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Scene {
  acting: Pig
  /** The pig standing still, not acting. */
  other: Pig
  loco: LocomotionState
  wedge: StandingWedge
  tumbles: Tumbles
  heard: BattleEvent[]
}

/** The acting pig on open ground, another standing still in the wall; `legs` is
 * what a mad pig's legs would answer for it. */
function scene(legs: (pig: Pig) => LocomotionState | null = () => null, actingAt = OUT_OF_IT): Scene {
  const acting = pigAt(actingAt, 1)
  const other = pigAt(IN_WALL, 2)
  const pigs = (): Pig[] => [acting, other]
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const tumbles = createTumbles(
    {
      query: WALL_WEST,
      pigs,
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false },
      training: false,
      random: seeded(1)
    },
    emit
  )
  const wedge = createStandingWedge(
    {
      pigs,
      query: WALL_WEST,
      obstacles: NO_OBSTACLES,
      riding: () => false,
      tumbles,
      walkHome: { legs: () => null },
      madRun: { legs },
      ejects: { has: () => false }
    },
    emit
  )
  const loco = createLocomotion(WALL_WEST, actingAt, 0, 0)
  return { acting, other, loco, wedge, tumbles, heard }
}

/** One battle frame: the counts, then the flights — the battle's order
 * (lib/game/battle.ts, then lib/game/engine.ts). */
function frame(s: Scene): void {
  s.wedge.update(FRAME_SECONDS, { acting: s.acting, loco: s.loco })
  s.tumbles.update(FRAME_SECONDS)
}

function frames(s: Scene, count: number): void {
  for (let i = 0; i < count; i++) frame(s)
}

test('R2 #238: a pig not acting, standing still in a wall, is thrown out on its 26th frame', { tag: '@nodata' }, () => {
  const s = scene()
  frames(s, 25)
  // exe: movement/walls.md, 0x46d8a9 — `cmp eax,19h ; jle`: 25 is not past 25.
  expect(s.tumbles.has(s.other), 'thrown out on its 25th frame').toBe(false)
  expect(s.other.position.x).toBe(IN_WALL)
  frame(s)
  // exe: 0x46fd50 runs off every pig's update, and 0x46d8a9..0x46d8b9 throws it
  // out past 25 — `Pig::EjectFromWall`, up and out.
  const flight = s.tumbles.flight(s.other)
  expect(flight, 'never thrown out').toBeDefined()
  if (flight === undefined) return
  expect(flight.airborne?.ejected).toBe(true)
  expect(flight.airborne?.vy, 'up').toBeLessThan(0)
  // exe: 0x46fc92 — the throw puts the count back to 1.
  expect(flight.wedgedFrames).toBe(1)
  expect(s.heard.filter((one) => one.kind === 'clip' && one.pig === s.other.id), 'the throw is worn').not.toEqual([])
})

test('R2 #238: a pig not acting held in the wall is crushed past 250 frames', { tag: '@nodata' }, () => {
  const s = scene()
  frames(s, 26)
  const flight = s.tumbles.flight(s.other)
  expect(flight).toBeDefined()
  if (flight === undefined) return
  /** Hold the thrown pig SKIMMING the wall tile: in the air, its feet a little
   * under `FEET_DOWN` above it — the one way the count climbs past 25 (the eject
   * skips state 5, 0x46d8ae), so it never leaves the wall. */
  const skim = (): void => {
    flight.y = WALL_WEST.height(flight.x, flight.z) - FEET_DOWN * 0.9
    flight.airborne = { vx: 0, vy: 0, vz: 0, bouncing: true, pushIn: null, hurled: true }
    frame(s)
  }
  for (let i = 0; i < 249; i++) skim()
  // exe: 0x46fe8a, one a frame from the eject's 1 (0x46fc92): 250, and 0x46d7a4's
  // `cmp eax,0FAh ; jle` — 250 is not past it.
  expect(flight.wedgedFrames).toBe(250)
  expect(isDead(s.other), 'crushed at 250').toBe(false)
  skim()
  // exe: 0x46d7a4..0x46d8a4 — 251 is past 250: dead, sound 0x0c, a kill with no
  // attacker (lib/game/crush.ts).
  expect(isDead(s.other), 'not crushed at 251').toBe(true)
  expect(s.heard.filter((one) => one.kind === 'crushed' || one.kind === 'killed')).toEqual([
    { kind: 'crushed', pig: s.other.id, at: { ...s.other.position } },
    { kind: 'killed', pig: s.other.id, crushed: true }
  ])
  // …and the acting pig, on open ground, keeps its life.
  expect(isDead(s.acting)).toBe(false)
})

test('UNCHANGED #238: the acting pig is counted on its own state, not here', { tag: '@nodata' }, () => {
  // Both in the wall; nothing steps the acting pig's state in this spec, so only
  // the other is counted — the acting pig's eject and crush are its walk's
  // (lib/game/locomotion.ts, unit/crush.spec.ts).
  const s = scene(() => null, IN_WALL)
  frames(s, 40)
  expect(s.tumbles.has(s.acting), 'the acting pig thrown from here').toBe(false)
  expect(s.loco.wedgedFrames).toBe(0)
  expect(s.tumbles.has(s.other)).toBe(true)
})

test('a count another steps goes on from where it was let go', { tag: '@nodata' }, () => {
  // A mad pig's legs had it at 20 (lib/game/madRun.ts); the madness over, it
  // stands — and the exe's one field goes on from 20, not from nothing.
  const legs = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  legs.wedgedFrames = 20
  let running = true
  const s = scene((pig) => (running && pig.id === 2 ? legs : null))
  frame(s)
  running = false
  frames(s, 5)
  // exe: movement/walls.md, 0x46fe8a — 21..25: not past 25.
  expect(s.tumbles.has(s.other), 'thrown out on its 25th frame').toBe(false)
  frame(s)
  // 26: past 25, thrown out (0x46d8a9).
  expect(s.tumbles.flight(s.other)?.airborne?.ejected).toBe(true)
})

test('R1 #1095: the count handed to the next to step the pig is the one the crush reads', { tag: '@nodata' }, () => {
  const s = scene()
  // exe: movement/walls.md, 0x46fe8a — one a frame, from nothing.
  expect(s.wedge.countOf(s.other)).toEqual({ wedgedFrames: 0, wedgeCarry: 0 })
  frames(s, 12)
  expect(s.wedge.countOf(s.other)).toEqual({ wedgedFrames: 12, wedgeCarry: 0 })
  frames(s, 14)
  const flight = s.tumbles.flight(s.other)
  if (flight === undefined) throw new Error('never thrown out')
  flight.wedgedFrames = 250
  // Its own turn comes: the walk starts on the flight's count…
  const walk = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  Object.assign(walk, s.wedge.countOf(s.other))
  // exe: 0x46d7a4 — `cmp eax,0FAh ; jle`: 250 is not past it.
  expect(crushed(walk)).toBe(false)
  countWedge(walk, true, FRAME_SECONDS)
  // …and one frame more is past 250, across the handover.
  expect(crushed(walk)).toBe(true)
})
