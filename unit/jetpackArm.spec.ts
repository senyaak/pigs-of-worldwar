// PHASE 002 (domain) — the computer flies its jetpack: kind 0x2000's arm for
// 50, 0x446860, and the parachute's steering 0x44A1E0
// (lib/game/jetpackArm.ts). Pure, no Electron.

import { test, expect } from '@playwright/test'

import {
  CEILING,
  FAR_RESET,
  JET_PITCH,
  JET_RADIUS,
  LANDED_MASK,
  LET_GO_AFTER,
  LET_GO_NEAR,
  STEER_NEAR,
  SteerBit,
  freshJetMemory,
  jetStep,
  keysOf,
  steering
} from '../src/lib/game/jetpackArm'
import type { JetAsk, JetMemory } from '../src/lib/game/jetpackArm'
import { exeBodyY } from '../src/lib/game/aiGround'
import { canopyMoves } from '../src/lib/game/canopySteer'
import type { MapCells } from '../src/lib/game/mapCells'
import { SKILL } from '../src/lib/game/skills'

/** Flat ground at height 0: the ceiling is 0x600 everywhere. */
const FLAT: MapCells = { flags: () => 0, height: () => 0 }

/** The soles that put the pig's body at an exe height (lib/game/aiGround.ts). */
const solesAt = (height: number): number => 160 - height

/** Q, 4096 up z from the origin. */
const Q = { x: 0, z: 4096 }

/** A pig at the origin facing +z on the ground, the walk behind the take-off,
 * nothing pressed, the clock at 1000. */
const ask = (over: Partial<JetAsk> = {}): JetAsk => ({
  took: true,
  handed: false,
  walked: false,
  presses: 0,
  flown: false,
  me: { x: 0, y: 0, z: 0, heading: 0 },
  point: Q,
  ride: false,
  aloft: false,
  clock: 1000,
  holding: SKILL.JETPACK,
  cells: FLAT,
  ...over
})

/** The memory one frame into the flight: stamped at `stamp`, the distance
 * and height of the frame before given. */
const flying = (over: Partial<JetMemory> = {}): JetMemory => ({ ...freshJetMemory(), stamp: 0, far: 4096 * 4096, low: 3000, ...over })

test('#440 R1: with neither the take-off nor a crate handed, it walks to Q with radius 20', { tag: '@nodata' }, () => {
  // exe: ai/jetpack-arm.md — `[ai+0x4EC]` and `[ai+0x4E0]` both 0
  // (0x446870..0x446886): the walk 0x444920 to the packed point, radius 0x14
  // (0x4468CD).
  expect(JET_RADIUS).toBe(20)
  expect(jetStep(ask({ took: false }), freshJetMemory())).toEqual({ kind: 'walk', to: Q, radius: 20 })
  // The walk behind it answers "there": `[ai+0x4EC]` = 1 and −2 (0x4468E8..0x4468F2).
  expect(jetStep(ask({ took: false, walked: true }), freshJetMemory())).toEqual({ kind: 'there' })
  // A crate handed this turn skips the walk (0x44687E).
  expect(jetStep(ask({ took: false, handed: true }), freshJetMemory()).kind).toBe('launch')
})

test('#440 R2: on the ground it turns to Q at 45° with no charge and fires; once flown this think, −2', { tag: '@nodata' }, () => {
  // exe: 0x446B52..0x446BD1 — the bearing to Q into `[ai+0x116]`, the pitch
  // 0x200, the charge 0, the fire 0x448A60; `[ai+0x51C]` set answers −2.
  expect(JET_PITCH).toBe(0x200)
  const memory = freshJetMemory()
  // Q straight up z from a pig at the origin: the exe's bearing 0x3FF (0x4BC720,
  // `turns/hop-in-crate.py`).
  expect(jetStep(ask(), memory)).toEqual({ kind: 'launch', bearing: 0x3ff })
  // The pig's height kept for the let-go's test (0x446B7B).
  expect(memory.low).toBe(exeBodyY(0))
  expect(jetStep(ask({ point: { x: 4096, z: 0 } }), freshJetMemory())).toEqual({ kind: 'launch', bearing: 0 })
  expect(jetStep(ask({ flown: true }), freshJetMemory())).toEqual({ kind: 'drop' })
})

test('#440 R3: in flight it stamps the clock once the jetpack has it, and holds on for more than 100 hundredths', { tag: '@nodata' }, () => {
  // exe: 0x4469F5..0x446A12 — `[ai+0x454]` −1 and the camera in mode 0x0A:
  // the clock `[0x520878]` stamped; 0x446A76 — the let-go waits until
  // clock − stamp > 100.
  expect(LET_GO_AFTER).toBe(100)
  const memory = freshJetMemory()
  // Near Q, which lets go — but the stamp is yet to come.
  const near = { me: { x: 0, y: solesAt(3000), z: 4000, heading: 0 }, presses: 1 }
  expect(jetStep(ask({ ...near, ride: true, clock: 500 }), memory)).toEqual({ kind: 'fly' })
  expect(memory.stamp).toBe(500)
  expect(jetStep(ask({ ...near, ride: true, clock: 600 }), memory)).toEqual({ kind: 'fly' })
  expect(memory.stamp).toBe(500)
  expect(jetStep(ask({ ...near, ride: true, clock: 601 }), memory)).toEqual({ kind: 'letGo' })
})

test('#440 R3: it lets go when Q grows farther, comes within 512, or it sinks below the ceiling', { tag: '@nodata' }, () => {
  // exe: 0x446A21..0x446A88 — the squared flat distance to Q above the frame
  // before's (0x446A5C), or 0x40000 or less (0x446A60), or the pig under the
  // ground below it + 0x600 and lower than the frame before (0x446A67..0x446A74):
  // `[ai+0x45C]` = 2 and FIRE. The ceiling is the ground under where the
  // pig now is (0x44690B..0x4469D7).
  expect(LET_GO_NEAR).toBe(512 * 512)
  expect(CEILING).toBe(0x600)
  const high = solesAt(3000)
  const at = (z: number, y = high): JetAsk['me'] => ({ x: 0, y, z, heading: 0 })
  // Closing on Q, high: no let-go, and the distance and height kept.
  const before = (4096 - 1000) ** 2
  const closing = flying({ far: before + 1 })
  expect(jetStep(ask({ presses: 1, me: at(1000) }), closing)).toEqual({ kind: 'fly' })
  expect(closing).toMatchObject({ far: before, low: 3000 })
  // Grown farther than the frame before.
  expect(jetStep(ask({ presses: 1, me: at(1000) }), flying({ far: before - 1 }))).toEqual({ kind: 'letGo' })
  // Within 512 of Q, on the line…
  expect(jetStep(ask({ presses: 1, me: at(4096 - 512) }), flying())).toEqual({ kind: 'letGo' })
  // …and not one past it.
  expect(jetStep(ask({ presses: 1, me: at(4096 - 513) }), flying())).toEqual({ kind: 'fly' })
  // Below the ceiling and sinking.
  const under = solesAt(CEILING - 1)
  expect(jetStep(ask({ presses: 1, me: at(1000, under) }), flying({ far: before + 1, low: CEILING }))).toEqual({ kind: 'letGo' })
  // Below the ceiling but rising: no let-go.
  expect(jetStep(ask({ presses: 1, me: at(1000, under) }), flying({ far: before + 1, low: CEILING - 100 }))).toEqual({ kind: 'fly' })
  // Over high ground the ceiling is higher: 3000 is under 0x600 above ground
  // of 1600 (stored 800, doubled), so sinking lets go there.
  const hill: MapCells = { flags: () => 0, height: () => 800 }
  expect(jetStep(ask({ presses: 1, me: at(1000), cells: hill }), flying({ far: before + 1, low: 3001 }))).toEqual({ kind: 'letGo' })
  expect(jetStep(ask({ presses: 1, me: at(1000) }), flying({ far: before + 1, low: 3001 }))).toEqual({ kind: 'fly' })
  // The let-go keeps the distance, not the height (0x446A7B..0x446A88).
  const letting = flying({ far: before - 1, low: 1234 })
  jetStep(ask({ presses: 1, me: at(1000) }), letting)
  expect(letting).toMatchObject({ far: before, low: 1234 })
})

test('#440 R3: every reset puts the stamp, the distance and the height back', { tag: '@nodata' }, () => {
  // exe: 0x444380 — `[ai+0x454]` −1 (0x4443D2), `[ai+0x484]` 0x7FFFFFFF
  // (0x44440F), `[ai+0x48C]` 0 (0x444419).
  expect(freshJetMemory()).toEqual({ stamp: null, far: FAR_RESET, low: 0 })
  expect(FAR_RESET).toBe(0x7fffffff)
})

test('#440 R4: under the canopy it steers toward Q, and nothing within 64', { tag: '@nodata' }, () => {
  // exe: 0x44A1E0 — within 0x1000 squared nothing (0x44A20B); else
  // (bearing − yaw) & 0xFFF: ≤ 0x200 or > 0xE00 FORWARD, 0x201..0x600 4,
  // 0x601..0xA00 BACK, 0xA01..0xE00 8 (0x44A258..0x44A2B3).
  expect(STEER_NEAR).toBe(64 * 64)
  const facing = (heading: number): { x: number; y: number; z: number; heading: number } => ({ x: 0, y: 0, z: 0, heading })
  // Facing +z, the exe's yaw 0x400: Q dead ahead, behind, and to each side.
  expect(steering(facing(0), { x: 0, z: 4096 })).toBe(SteerBit.Forward)
  expect(steering(facing(0), { x: 0, z: -4096 })).toBe(SteerBit.Back)
  expect(steering(facing(0), { x: -4096, z: 0 })).toBe(SteerBit.Left)
  expect(steering(facing(0), { x: 4096, z: 0 })).toBe(SteerBit.Right)
  // Within 64 of Q nothing, one beyond it a word.
  expect(steering(facing(0), { x: 0, z: 64 })).toBe(SteerBit.None)
  expect(steering(facing(0), { x: 0, z: 65 })).toBe(SteerBit.Forward)
  // Every word drifts the canopy toward Q (lib/game/canopySteer.ts).
  for (const q of [
    { x: 0, z: 4096 },
    { x: 0, z: -4096 },
    { x: -4096, z: 0 },
    { x: 4096, z: 0 },
    { x: 3000, z: 2000 },
    { x: -3000, z: -2000 }
  ]) {
    const keys = keysOf(steering(facing(0), q))
    const moves = canopyMoves({ ...keys, walkKeys: true, stick: [0, 0, 0, 0] }, 0)
    const moved = moves.reduce((at, one) => ({ x: at.x + one.x, z: at.z + one.z }), { x: 0, z: 0 })
    expect(moved.x * q.x + moved.z * q.z, JSON.stringify(q)).toBeGreaterThan(0)
  }
})

test('#440 R4: let go, it steers while aloft; down with 50 in hand it starts over, else re-thinks with 0xC3', { tag: '@nodata' }, () => {
  // exe: 0x446AB2 — `[pig+0x2EC]` set: the steering; on foot with
  // `[game+0x458]` 0x32: `[ai+0x45C]` = 0 and 0 (0x446AC6..0x446AE7);
  // otherwise the re-think 0x444740 with 0xC3 (0x446AEA..0x446B27).
  expect(LANDED_MASK).toBe(0xc3)
  const me = { x: 0, y: solesAt(2000), z: 0, heading: 0 }
  expect(jetStep(ask({ presses: 2, aloft: true, ride: true, me }), flying())).toEqual({ kind: 'steer', bit: SteerBit.Forward })
  expect(jetStep(ask({ presses: 2, me }), flying())).toEqual({ kind: 'down' })
  expect(jetStep(ask({ presses: 2, me, holding: SKILL.RIFLE }), flying())).toEqual({ kind: 'rethink' })
  expect(jetStep(ask({ presses: 2, me, holding: null }), flying())).toEqual({ kind: 'rethink' })
  // Started over, the take-off part finds it has flown: −2 (0x446BAD..0x446BBB).
  expect(jetStep(ask({ presses: 0, flown: true }), flying())).toEqual({ kind: 'drop' })
})

test('#440 R4: the steering’s words are the walk keys of one frame', { tag: '@nodata' }, () => {
  // exe: the input bits FORWARD 1, BACK 2, the turns 4 and 8
  // (ai/targeting-arm.md); the canopy reads bit 4 as LEFT, 8 as RIGHT
  // (lib/game/canopySteer.ts).
  expect(keysOf(SteerBit.None)).toEqual({ walk: 0, turn: 0 })
  expect(keysOf(SteerBit.Forward)).toEqual({ walk: 1, turn: 0 })
  expect(keysOf(SteerBit.Back)).toEqual({ walk: -1, turn: 0 })
  expect(keysOf(SteerBit.Left)).toEqual({ walk: 0, turn: -1 })
  expect(keysOf(SteerBit.Right)).toEqual({ walk: 0, turn: 1 })
})
