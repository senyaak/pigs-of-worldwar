// THE COMPUTER'S FIRE — 0x448A60, one exe frame of it (`ai/fire.md` § The
// routine, read whole: 0x448A60..0x448EBF).
//
// The computer works the player's keys. Asked once a frame with the aim the
// solver and the error left — the bearing `[ai+0x116]`, the pitch `[ai+0x114]`
// and the charge `[ai+0x112]` — it answers that frame's input word:
//
//   1. the bearing first, on every frame, FIRE held or not: a turn key while
//      the pig is off by more than its tolerance, then on foot one exact
//      analogue step when it is 4..31 off;
//   2. facing, the weapon: asked for until it is in hand;
//   3. then the second's wait, once a decision (`[ai+0x44C]`), skipped while
//      FIRE is held;
//   4. then the pitch: an aim key past 16 off, one exact analogue step 6..16
//      off;
//   5. then FIRE, held until the gauge is within 79 of the charge, and let go.
//
// Steps 1 (swimming) and 5 (room for an unaimed weapon) of the routine are not
// here (docs/facts/computer-aim.md § The fire). The hands carry the word out
// (lib/game/actuator.ts, the `shoot` order). Pure: numbers in, a word out.

import type { MountClass } from './mounts'
import { TurnBit } from './stepBack'

/** A turn, in the exe's 4096ths: yaws, bearings and pitches are all of it. */
export const TURN_UNITS = 4096

/** How far off the bearing a pig ON FOOT may be before it answers a turn
 * key: 0x1F (0x448B18). */
export const FOOT_WITHIN = 0x1f

/** …in a building, 1; in a vehicle, 5, on the barrel's heading (0x448B18). */
export const BUILDING_WITHIN = 1
export const VEHICLE_WITHIN = 5

/** Within this a pig on foot is facing; past it, inside `FOOT_WITHIN`, one
 * exact step closes the gap (0x448C22..0x448C38). */
export const FACING_WITHIN = 3

/** The pitch is swept with the aim keys while it is off by more than 0x10,
 * and set with one exact step while it is off by more than 5
 * (0x448D99, 0x448DBA; the step 0x448DBF..0x448DCA). */
export const PITCH_SWEEP = 0x10
export const PITCH_WITHIN = 5

/** FIRE is let go once the charge is no more than 0x4F over the gauge
 * (0x448E44). */
export const RELEASE_WITHIN = 0x4f

/** The second's wait, in exe frames: 100 hundredths of the battle clock
 * (0x448D2C), 4 hundredths a frame (`scale/frame-rate.md`). */
export const WAIT_FRAMES = 25

/** The shift both sides of a vehicle's bearing and of every pitch are put
 * through before they are compared (0x448B33, 0x448D90). */
const QUARTER = 0x400

/** Half a turn: which way round is the shorter (0x448BB1). */
const HALF = 0x800

/** An angle into 0..4096, as `& 0xFFF` leaves a whole one. */
const wrap = (units: number): number => ((units % TURN_UNITS) + TURN_UNITS) % TURN_UNITS

/** The aim the fire carries out: what the aim step and its error left. */
export interface FireAim {
  /** `[ai+0x116]`, the bearing, 0..0xFFF. */
  bearing: number
  /** `[ai+0x114]`, the pitch, aim units (lib/game/aim.ts). */
  pitch: number
  /** `[ai+0x112]`, the charge, 0..0xFFF. */
  charge: number
  /** `[rec+0xC]`, the skill the plan fires. */
  skill: number
  /** An AIMED weapon, skill 19..34, 39..44 or 47..49 (0x448A70..0x448A98;
   * lib/game/aimError.ts, `isAimed`): only it is let go on the gauge. */
  aimed: boolean
  /** What the pig sits in, `[pig+0x2EC]` 3 or 4, or null on foot. */
  mount: MountClass | null
}

/** What the fire reads this frame. */
export interface FireSight {
  /** The yaw it turns, 0..4096: the pig's own on foot and in a building, the
   * barrel's world heading in a vehicle (0x448B15, 0x43EB70). */
  yaw: number
  /** The aim it pitches, aim units: the pig's, the building's tilt, or the
   * vehicle barrel's world elevation (0x448D3D). */
  aim: number
  /** `[game+0x458]`, the skill in hand. */
  holding: number | null
  /** `[game+0x4E4]`, the gauge, 0..0xFFF. */
  gauge: number
  /** The battle clock, in exe frames. */
  frame: number
}

/** The controller's fields the fire keeps across frames. */
export interface FireMemory {
  /** `[ai+0x44C]`, the frame the second's wait was stamped, or null when it
   * is 0 (cleared by every think's reset, 0x4443FD). */
  stamp: number | null
  /** Byte `[ai+0x458]`: FIRE held (0x448EA0, 0x448E81). */
  held: boolean
}

/** One frame's input word. */
export type FireWord =
  /** Turn bit 4 or 8, the turn key held (0x448BB1). */
  | { kind: 'turn'; bit: TurnBit }
  /** The turn byte `D · 4` (0x448C38): `Pig::Turn` by exactly `units`, which
   * lowers the yaw by them. */
  | { kind: 'turnBy'; units: number }
  /** The weapon request, `skill << 24 | 0x20000` (0x448CC8). */
  | { kind: 'take'; skill: number }
  /** Nothing: the stamp, or the wait (0x448D29). */
  | { kind: 'wait' }
  /** Aim up 0x800 or down 0x400 (0x448D99). */
  | { kind: 'aim'; up: boolean }
  /** The aim byte `P · 4` (0x448DBF..0x448DCA): `ChangeAimAngle` by exactly
   * `units`. */
  | { kind: 'aimBy'; units: number }
  /** FIRE, 0x20, held (0x448E94). */
  | { kind: 'fire' }
  /** FIRE let go and the press counted, `[ai+0x45C]` + 1 (0x448E5A..0x448E91). */
  | { kind: 'release' }

/** How far off the bearing the pig may be before it turns (0x448B18). */
export const bearingWithin = (mount: MountClass | null): number =>
  mount === 'building' ? BUILDING_WITHIN : mount === 'vehicle' ? VEHICLE_WITHIN : FOOT_WITHIN

/**
 * **0x448A60, one frame**, from the bearing on. `memory` is the controller's
 * and is written as the exe writes it: the stamp on the wait's first frame,
 * the FIRE byte with each FIRE and its release.
 */
export function fireStep(aim: FireAim, sight: FireSight, memory: FireMemory): FireWord {
  // The bearing. A vehicle's both sides are shifted by a quarter and masked
  // (0x448B33); anything else is compared as it is, with no wrap (0x448B99).
  const off =
    aim.mount === 'vehicle'
      ? wrap(sight.yaw + QUARTER) - wrap(aim.bearing + QUARTER)
      : sight.yaw - aim.bearing
  if (Math.abs(off) > bearingWithin(aim.mount)) {
    // Bit 4 raises the yaw and bit 8 lowers it: the shorter way round
    // (0x448BB1..0x448BD7).
    const raise = (off < 0 && off >= -HALF) || off > HALF
    return { kind: 'turn', bit: raise ? TurnBit.Left : TurnBit.Right }
  }
  // On foot, 4..31 off: one exact step (0x448C22..0x448C48). A vehicle goes on
  // within 5, a building is within 1.
  if (aim.mount === null && Math.abs(off) > FACING_WITHIN) return { kind: 'turnBy', units: off }

  // Facing: the weapon in hand (0x448CC8..0x448CEE).
  if (sight.holding !== aim.skill) return { kind: 'take', skill: aim.skill }

  // The second's wait, while FIRE is not held (0x448D01..0x448D3A).
  if (!memory.held) {
    if (memory.stamp === null) {
      memory.stamp = sight.frame
      return { kind: 'wait' }
    }
    if (sight.frame - memory.stamp < WAIT_FRAMES) return { kind: 'wait' }
  }

  // The pitch, both sides shifted by a quarter and masked (0x448D3D..0x448DD7).
  const pitchOff = wrap(sight.aim + QUARTER) - wrap(aim.pitch + QUARTER)
  if (Math.abs(pitchOff) > PITCH_SWEEP) return { kind: 'aim', up: pitchOff <= 0 }
  if (Math.abs(pitchOff) > PITCH_WITHIN) return { kind: 'aimBy', units: -pitchOff }

  // The gauge: an aimed weapon within 0x4F of its charge is let go; anything
  // else gets FIRE (0x448E44..0x448EB3).
  if (aim.aimed && aim.charge - sight.gauge <= RELEASE_WITHIN) {
    memory.held = false
    return { kind: 'release' }
  }
  memory.held = true
  return { kind: 'fire' }
}
