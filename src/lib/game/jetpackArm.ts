// THE COMPUTER FLIES ITS JETPACK — kind 0x2000's arm for 50 JETPACK, 0x446860,
// and the parachute's steering 0x44A1E0, each read whole (`ai/jetpack-arm.md`;
// kind 0x2000's switch 0x445E70 sends skill − 34 = 16 there,
// `ai/executor-arms.md` § The arms).
//
// One exe frame of the arm, in its order:
//
// 1. **The walk to the take-off** while neither `[ai+0x4EC]` nor the crate
//    handed `[ai+0x4E0]` is set: the walk 0x444920 to the record's packed
//    point Q, radius 20, the record's `+8` its `keep` (0x446888..0x4468D5).
//    Walking answers 0; "there" sets `[ai+0x4EC]` and answers −2, the plan
//    dropped for the next (0x4468DF..0x4468FE); no path (−2) goes straight on
//    to the take-off in the same frame (0x4468DA). On the PC every walk is
//    refused (`ai/walk/refusal.md`), so the pig takes off from where it
//    stands.
// 2. **The take-off part** sets `[ai+0x4EC]` (0x446901) and, every frame,
//    takes the ground under the pig where it now is plus 0x600 as the ceiling
//    (0x44690B..0x4469D7). Then by `[ai+0x45C]`:
//    - 0, on the ground: the bearing to Q, the pitch 0x200 and the charge 0
//      for the fire, the pig's height kept in `[ai+0x48C]`
//      (0x446B52..0x446BA7); having flown this think, `[ai+0x51C]`, −2
//      (0x446BAD..0x446BBB); otherwise the fire 0x448A60, whose FIRE counts
//      `[ai+0x45C]` to 1 and sets `[ai+0x51C]` (0x446BBE..0x446BD1).
//    - 1, flying: the clock stamped into `[ai+0x454]` the first frame the
//      camera is in its mode 0x0A (0x4469F5..0x446A12), which the fire arm
//      asks for at the take-off (lib/game/jetCamera.ts). FIRE again, the
//      let-go, once more than 100 hundredths have passed since the stamp
//      (0x446A76) and the squared flat distance to Q has grown since the
//      frame before (0x446A5C), or is 0x40000 or less (0x446A60), or the pig
//      is below the ceiling and lower than the frame before (0x446A67..0x446A74):
//      `[ai+0x45C]` = 2 (0x446A7B..0x446A88). Otherwise 0, and the distance
//      and the height kept (0x446A97..0x446AA0).
//    - 2, let go: in the air the steering 0x44A1E0 (0x446AB2..0x446B43); back
//      on foot with 50 still in hand `[ai+0x45C]` = 0 and 0, so the next
//      frame's take-off part finds `[ai+0x51C]` and answers −2
//      (0x446ABC..0x446AE7); with the hand changed a re-think with 0xC3
//      (0x446AEA..0x446B27).
//
// Pure: the pig, Q and the controller's few fields in, the step out. The
// brain carries it out (lib/game/grunt.ts); the jetpack itself is
// lib/game/jetpack.ts, its canopy's drift by the keys lib/game/canopySteer.ts.

import { exeBodyY } from './aiGround'
import type { MapCells } from './mapCells'
import { sampleHeight } from './mapCells'
import { SKILL } from './skills'
import { bearingOf, yawOfHeading } from './targeting'
import { ftol } from './targetView'

/** The walk's radius to the take-off, 20 (0x4468CD). */
export const JET_RADIUS = 0x14

/** The ceiling over the ground under the pig, 0x600 (0x4469D7). */
export const CEILING = 0x600

/** Within this squared flat distance of Q, 512², the pig lets go
 * (0x446A60). */
export const LET_GO_NEAR = 0x40000

/** The let-go waits more than this since the stamp, hundredths of the battle
 * clock `[0x520878]` (0x446A76). */
export const LET_GO_AFTER = 0x64

/** The pitch the take-off's fire turns to, 0x200: 45° (0x446B95). */
export const JET_PITCH = 0x200

/** Within this squared flat distance of Q, 64², the steering answers 0
 * (0x44A20B). */
export const STEER_NEAR = 0x1000

/** The re-think on landing with the hand changed: shots, blows, crates and
 * buildings, 0xC3 (0x446B1F). */
export const LANDED_MASK = 0xc3

/** `[ai+0x484]` as every reset leaves it, 0x7FFFFFFF (0x44440F). */
export const FAR_RESET = 0x7fffffff

/** The steering's answers: the input bits FORWARD 1, BACK 2, the turns 4 and
 * 8 (`ai/targeting-arm.md`, the input bits). */
export enum SteerBit {
  None = 0,
  Forward = 1,
  Back = 2,
  Left = 4,
  Right = 8
}

/** The arm's fields of the controller, written as the exe writes them; every
 * reset 0x444380 puts them back (`freshJetMemory`). */
export interface JetMemory {
  /** `[ai+0x454]`, the clock at the stamp, or null for its reset −1
   * (0x4443D2). */
  stamp: number | null
  /** `[ai+0x484]`, the squared flat distance to Q the frame before. */
  far: number
  /** `[ai+0x48C]`, the pig's height the frame before, the exe's units
   * up-positive; 0 from the reset (0x444419). */
  low: number
}

/** The three fields as a reset leaves them (0x4443D2, 0x44440F, 0x444419). */
export const freshJetMemory = (): JetMemory => ({ stamp: null, far: FAR_RESET, low: 0 })

/** A place in the remake's units: x and z the exe's, y the soles, Y-down. */
export interface JetPlace {
  x: number
  y: number
  z: number
}

/** What one frame of the arm reads. */
export interface JetAsk {
  /** `[ai+0x4EC]`: the walk is behind the take-off (there, or no path).
   * Cleared only by a fresh reset (0x44455E). */
  took: boolean
  /** `[ai+0x4E0]`: the side has been handed a crate this turn (0x44687E). */
  handed: boolean
  /** The walk is behind the plan: it answers "there" from now on. */
  walked: boolean
  /** `[ai+0x45C]`, 0 on the ground, 1 flying, 2 or more let go. */
  presses: number
  /** `[ai+0x51C]`: flown this think (0x446BD1); cleared only by a fresh reset
   * (0x444564). */
  flown: boolean
  /** The pig, its place and facing. */
  me: JetPlace & { heading: number }
  /** Q, the record's packed point, whole x and z. */
  point: { x: number; z: number }
  /** The camera in its mode 0x0A: the jetpack has the pig, on the pack or
   * under its canopy, the mode the fire arm set at the take-off and nothing
   * after it changes (lib/game/jetCamera.ts). */
  ride: boolean
  /** `[pig+0x2EC]` not 0 after the let-go: the pig is still in the air, under
   * its canopy (0x446AB2). */
  aloft: boolean
  /** The battle clock `[0x520878]`, hundredths. */
  clock: number
  /** The skill in hand, `[game+0x458]` (0x446ACB). */
  holding: number | null
  cells: MapCells
}

/** What the arm does this frame. */
export type JetStep =
  /** The walk 0x444920 to Q, radius `JET_RADIUS`; no path is the take-off
   * at once, which the brain asks for by setting `took`. */
  | { kind: 'walk'; to: { x: number; z: number }; radius: number }
  /** The walk answered "there": `[ai+0x4EC]` = 1 and −2 (0x4468E8..0x4468F2). */
  | { kind: 'there' }
  /** −2: flown this think (0x446BAF). */
  | { kind: 'drop' }
  /** The fire 0x448A60 with the bearing `[ai+0x116]` to Q, the pitch 0x200
   * and the charge 0 (0x446B8E..0x446BC1). Its FIRE is the take-off. */
  | { kind: 'launch'; bearing: number }
  /** 0: no input this frame, the plan kept. */
  | { kind: 'fly' }
  /** FIRE, the let-go, `[ai+0x45C]` = 2 (0x446A7B..0x446A88). */
  | { kind: 'letGo' }
  /** The steering's word for this frame (0x44A1E0). */
  | { kind: 'steer'; bit: SteerBit }
  /** Back on foot with 50 in hand: `[ai+0x45C]` = 0 and 0 (0x446AD4..0x446AE7). */
  | { kind: 'down' }
  /** Back on foot with the hand changed: a re-think with `LANDED_MASK`
   * (0x446AEA..0x446B27). */
  | { kind: 'rethink' }

/** The pig's height as the exe holds it: its body's, up-positive
 * (lib/game/aiGround.ts, `exeBodyY`). */
const heightOf = (me: JetPlace): number => exeBodyY(me.y)

/** The squared flat distance between the pig's words and Q (0x446A21..0x446A4D,
 * 0x44A1E7..0x44A209). */
const flatSquared = (me: JetPlace, point: { x: number; z: number }): number => {
  const dx = ftol(me.x) - point.x
  const dz = ftol(me.z) - point.z
  return dx * dx + dz * dz
}

/**
 * **0x44A1E0, the parachute's steering**: within 64 of Q nothing; otherwise by
 * the angle from the pig's yaw round to the bearing of Q, `(bearing − yaw) &
 * 0xFFF` (0x44A229..0x44A253): up to 0x200 or above 0xE00 FORWARD, 0x201..0x600
 * the turn 4, 0x601..0xA00 BACK, 0xA01..0xE00 the turn 8 (0x44A258..0x44A2B3).
 * Under the canopy the turns drift the pilot to its left and its right
 * (lib/game/canopySteer.ts), so every answer moves it toward Q.
 */
export function steering(me: JetPlace & { heading: number }, point: { x: number; z: number }): SteerBit {
  if (flatSquared(me, point) <= STEER_NEAR) return SteerBit.None
  const from = { x: ftol(me.x), y: 0, z: ftol(me.z) }
  const off = (bearingOf(from, { x: point.x, y: 0, z: point.z }).yaw - yawOfHeading(me.heading)) & 0xfff
  if (off <= 0x200) return SteerBit.Forward
  if (off <= 0x600) return SteerBit.Left
  if (off <= 0xa00) return SteerBit.Back
  if (off <= 0xe00) return SteerBit.Right
  return SteerBit.Forward
}

/** The walk keys a steering word holds for its frame: `walk` +1 FORWARD, −1
 * BACK; `turn` −1 the turn 4, LEFT, +1 the turn 8, RIGHT
 * (lib/game/canopySteer.ts, `CanopyInput`). */
export const keysOf = (bit: SteerBit): { walk: -1 | 0 | 1; turn: -1 | 0 | 1 } => ({
  walk: bit === SteerBit.Forward ? 1 : bit === SteerBit.Back ? -1 : 0,
  turn: bit === SteerBit.Left ? -1 : bit === SteerBit.Right ? 1 : 0
})

/** **0x446860**: one frame of the arm for 50. `memory` is written as the exe
 * writes it. */
export function jetStep(ask: JetAsk, memory: JetMemory): JetStep {
  const { me, point } = ask
  if (!ask.took && !ask.handed) {
    if (!ask.walked) return { kind: 'walk', to: { x: point.x, z: point.z }, radius: JET_RADIUS }
    return { kind: 'there' }
  }
  // The ground under the pig where it now is, its words made whole
  // (0x44690B..0x4469DD).
  const ceiling = sampleHeight(ask.cells, ftol(me.x), ftol(me.z)) + CEILING
  const y = heightOf(me)
  if (ask.presses === 0) {
    memory.low = y
    if (ask.flown) return { kind: 'drop' }
    const from = { x: ftol(me.x), y: 0, z: ftol(me.z) }
    return { kind: 'launch', bearing: bearingOf(from, { x: point.x, y: 0, z: point.z }).yaw }
  }
  // The stamp, in either later state (0x4469F5..0x446A12).
  if (memory.stamp === null && ask.ride) memory.stamp = ask.clock
  if (ask.presses >= 2) {
    if (ask.aloft) return { kind: 'steer', bit: steering(me, point) }
    // 50 still in hand, `[game+0x458]` against 0x32 (0x446AC6..0x446AD2).
    return ask.holding === SKILL.JETPACK ? { kind: 'down' } : { kind: 'rethink' }
  }
  const far = flatSquared(me, point)
  // An unstamped clock is the reset's −1 (0x446A55).
  const since = ask.clock - (memory.stamp ?? -1)
  const due = far > memory.far || far <= LET_GO_NEAR || (y < ceiling && memory.low > y)
  if (due && since > LET_GO_AFTER) {
    memory.far = far
    return { kind: 'letGo' }
  }
  memory.far = far
  memory.low = y
  return { kind: 'fly' }
}
