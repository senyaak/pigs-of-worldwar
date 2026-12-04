// PHASE 002 (domain) — a pig wedged in a wall for too long is CRUSHED. Pure.
//
// The exe's whole of it is `movement/walls.md` in the disasm repo, § Wedged in a
// wall: `Pig::UpdateGroundState` (0x46fd50) counts the frames the pig's own point
// is in a wall with its feet down (0x46fe8a) and zeroes the count otherwise
// (0x46ff52, 0x470149); the pig update then reads it (0x46d79e): past 250 the pig
// is crushed (0x46d7a4..0x46d8a4), and only under that, past 25 and not in the
// air, is it thrown out (0x46d8a9..0x46d901). An eject puts the count back to 1
// (0x46fc92).

import { test, expect } from '@playwright/test'

import { CRUSH_SECONDS, EJECT_SECONDS, FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { crushWedged } from '../src/lib/game/crush'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { FEET_DOWN, createLocomotion, crushed, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { SILENT } from '../src/renderer/src/audio/bank'
import type { Bank } from '../src/renderer/src/audio/bank'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'

const STILL = { walk: 0, turn: 0, jump: false }

/** Flat ground, a whole-tile wall west of x = 1024 and open ground east of it. */
const WALL_WEST = terrain(
  () => 0,
  (x) => (x < 1024 ? { type: 0x80, slip: 0 } : {})
)
const IN_WALL = 0
const OUT_OF_IT = 4000

const pigAt = (x: number, id = 1): Pig =>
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
    parachutes: false
  }) as unknown as Pig

/**
 * One frame of a pig SKIMMING the ground: in the air (the exe's state 5), its
 * feet a little under `FEET_DOWN` above the landscape and nothing carrying it
 * down onto it this frame — a frame from rest falls 10 units, so it is still in
 * the air, feet down, when the clock is read. This is the one condition the
 * count can climb past 25 in, so the spec holds the pig in it.
 */
function skim(state: LocomotionState, query: TerrainQuery): void {
  state.y = query.height(state.x, state.z) - FEET_DOWN * 0.9
  state.airborne = { vx: 0, vy: 0, vz: 0, bouncing: true, pushIn: null, hurled: true }
  updateLocomotion(state, query, STILL, FRAME_SECONDS)
}

/** `frames` frames of `skim`. */
function skimFor(state: LocomotionState, query: TerrainQuery, frames: number): void {
  for (let i = 0; i < frames; i++) skim(state, query)
}

/** What the battle hears out of one `crushWedged`. */
function crush(pig: Pig, state: LocomotionState): BattleEvent[] {
  const heard: BattleEvent[] = []
  crushWedged(pig, state, (event) => void heard.push(event))
  return heard
}

test('past 250 frames wedged the pig is crushed: dead, E_1, a kill with no attacker', { tag: '@nodata' }, () => {
  const state = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  skimFor(state, WALL_WEST, 250)
  // exe: movement/walls.md, 0x46d7a4 — `cmp eax,0FAh ; jle`: 250 is not past it.
  expect(crushed(state), 'crushed at 250').toBe(false)
  // exe: 0x46d8ae — no eject in state 5, the air, however long it has been in.
  expect(state.wedgedSeconds, 'the count kept climbing').toBeGreaterThan(EJECT_SECONDS * 9)
  expect(state.airborne?.ejected, 'thrown out of the wall in the air').toBeUndefined()
  const pig = pigAt(IN_WALL)
  expect(crush(pig, state), 'a kill at 250').toEqual([])
  expect(isDead(pig)).toBe(false)

  skim(state, WALL_WEST)
  // exe: 0x46d7a4 — the 251st frame is past 250.
  expect(crushed(state), 'not crushed at 251').toBe(true)
  const heard = crush(pig, state)
  // exe: 0x46d85f, 0x467db0(0) then 0x4680e0(2) — dead; 0x46d857, sound 0x0c.
  expect(isDead(pig)).toBe(true)
  expect(heard).toEqual([
    { kind: 'crushed', pig: pig.id, at: { x: IN_WALL, y: 0, z: 0 } },
    // exe: 0x467db0(0), the scoreboard with NO attacker — so no `by`, and the
    // turn tally (lib/game/battle/listeners.ts) counts it on the dead pig's side:
    // 0x537f18 on the acting side, 0x537f14 otherwise (0x46d871..0x46d89f).
    // `crushed`: the dispatcher's kind 2 at once, no dying clip (exe:
    // damage/remains.md § Who calls it, 0x46D88A / 0x46D89C push the 2 and
    // 0x46D892 / 0x46D8A4 jump to the call; unit/corpses.spec.ts, R1).
    { kind: 'killed', pig: pig.id, crushed: true }
  ])
  // …and a dead pig is not crushed again: state 6 skips the clock (0x46d767).
  skim(state, WALL_WEST)
  expect(crush(pig, state), 'crushed twice').toEqual([])
})

test('the crush is E_1 at 100/100', { tag: '@nodata' }, () => {
  const played: { name: string; gain: number; rate: number }[] = []
  const bank: Bank = {
    ...SILENT,
    play: (name, options) => void played.push({ name, gain: options?.gain ?? 1, rate: options?.rate ?? 1 })
  }
  createBattleAudio(() => bank).listen({ kind: 'crushed', pig: 1, at: { x: 0, y: 0, z: 0 } })
  // exe: movement/walls.md, 0x46d851..0x46d857 — Sound::Play(0x0C, 0x64, 0x64);
  // index 12 of Audio/sfxday.srl is E_1 (anim/audio-events.md, the bank's indices).
  expect(played).toEqual([{ name: 'E_1', gain: 1, rate: 1 }])
})

test('out of the wall at frame 200, the count starts again from 0', { tag: '@nodata' }, () => {
  const state = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  skimFor(state, WALL_WEST, 200)
  expect(state.wedgedSeconds).toBeGreaterThan(199 * FRAME_SECONDS)
  state.x = OUT_OF_IT
  skim(state, WALL_WEST)
  // exe: movement/walls.md, 0x46ff52 — out of the wall the count is zeroed.
  expect(state.wedgedSeconds).toBe(0)
  state.x = IN_WALL
  skimFor(state, WALL_WEST, 100)
  // Three hundred frames in the wall, but never more than 250 of them in a row.
  expect(crushed(state), 'the 200 were kept').toBe(false)
  expect(state.wedgedSeconds).toBeCloseTo(100 * FRAME_SECONDS, 6)
})

test('feet up, the count is zeroed', { tag: '@nodata' }, () => {
  const state = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  skimFor(state, WALL_WEST, 100)
  // High over the same wall: `[pig+0x382]` is 0 once the body is 0x20 over its
  // resting height (0x479b9f..0x479bbb), and then the count goes (0x470149).
  state.y = WALL_WEST.height(state.x, state.z) - FEET_DOWN * 10
  state.airborne = { vx: 0, vy: 0, vz: 0, bouncing: true, pushIn: null, hurled: true }
  updateLocomotion(state, WALL_WEST, STILL, FRAME_SECONDS)
  expect(state.wedgedSeconds).toBe(0)
})

test('an eject restarts the count at 1', { tag: '@nodata' }, () => {
  const state = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  for (let i = 0; i < 40 && state.airborne === null; i++) {
    updateLocomotion(state, WALL_WEST, STILL, FRAME_SECONDS)
  }
  expect(state.airborne?.ejected, 'standing in the wall, it was thrown out').toBe(true)
  // exe: movement/walls.md, 0x46fc92 — the count written back to 1.
  expect(state.wedgedSeconds).toBeCloseTo(FRAME_SECONDS, 9)
})

test('UNCHANGED: standing in a wall, the pig is thrown out past 25 frames', { tag: '@nodata' }, () => {
  const state = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  let frames = 0
  while (state.airborne === null && frames < 40) {
    updateLocomotion(state, WALL_WEST, STILL, FRAME_SECONDS)
    frames++
  }
  // exe: movement/walls.md, 0x46d8a9..0x46d901 — past 25 (`cmp eax,19h ; jle`),
  // not in state 5, `EjectFromWall`. The remake's own `>=` on a sum of frames
  // lands on the 25th or the 26th; the spec does not decide between them.
  expect(state.airborne?.ejected).toBe(true)
  expect(frames).toBeGreaterThanOrEqual(25)
  expect(frames).toBeLessThanOrEqual(26)
  // …and it is long before the crush could ever be reached on the ground.
  expect(frames * FRAME_SECONDS).toBeLessThan(CRUSH_SECONDS)
})

test('the acting pig crushed is dead, which ends its turn', { tag: '@nodata' }, () => {
  const acting = pigAt(IN_WALL)
  const state = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  skimFor(state, WALL_WEST, 251)
  const heard = crush(acting, state)
  // exe: movement/walls.md, 0x46d7af..0x46d7bb — the acting pig: `Game::EndTurn`,
  // which the battle answers the moment its acting pig is dead (turnEnd.ts,
  // `clockBeat`, `isDead(game.currentPig)`).
  expect(isDead(acting)).toBe(true)
  expect(heard.map((one) => one.kind)).toEqual(['crushed', 'killed'])
})

test('another pig crushed leaves the acting pig its turn', { tag: '@nodata' }, () => {
  const acting = pigAt(OUT_OF_IT, 2)
  const actingState = createLocomotion(WALL_WEST, OUT_OF_IT, 0, 0)
  const other = pigAt(IN_WALL, 1)
  const flight = createLocomotion(WALL_WEST, IN_WALL, 0, 0)
  skimFor(flight, WALL_WEST, 251)
  crush(other, flight)
  // exe: movement/walls.md, 0x46d7af..0x46d7b3 — `Game::EndTurn` only when the pig
  // is the acting one. Nothing touches the acting pig:
  // alive, and its own clock not run out, so `clockBeat` has nothing to end.
  expect(isDead(other)).toBe(true)
  expect(isDead(acting)).toBe(false)
  expect(crushed(actingState)).toBe(false)
  expect(crush(acting, actingState)).toEqual([])
})
