// THE COMPUTER'S FIRE — 0x448A60, one exe frame of it (`ai/fire.md` § The
// routine, read whole: 0x448A60..0x448EBF).
//
// The computer works the player's keys. Asked once a frame with the aim the
// solver and the error left — the bearing `[ai+0x116]`, the pitch `[ai+0x114]`
// and the charge `[ai+0x112]` — it answers that frame's input word:
//
//   0. swimming, the shore first: `Pig::MakeForShore` on the first such frame,
//      the latch `[ai+0x500]` up, and nothing else until the pig is out; the
//      first frame out lets the latch down and aims again from there;
//   1. the bearing, on every frame, FIRE held or not: a turn key while
//      the pig is off by more than its tolerance, then on foot one exact
//      analogue step when it is 4..31 off; a gun or a hull whose pig's yaw
//      stays put through twelve such frames gives the shot up and gets out;
//   2. facing, the weapon: asked for until it is in hand;
//   3. then the second's wait, once a decision (`[ai+0x44C]`), skipped while
//      FIRE is held;
//   4. then the pitch: an aim key past 16 off, one exact analogue step 6..16
//      off;
//   5. an unaimed weapon under 300 from the target steps back, and once out
//      past 300 aims again;
//   6. then FIRE, held until the gauge is within 79 of the charge, and let go.
//
// With the weapon in hand and `Pig::MayAct` false — the draw still running,
// the pig in the water — 3 and 4 are skipped and 6 answers no FIRE
// (lib/game/mayAct.ts).
//
// The hands carry the word out (lib/game/actuator.ts, the `shoot` order).
// Pure: numbers in, a word out.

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

/** Closer than this to the target an unaimed weapon steps back first: 0x12C
 * (0x448DEC). */
export const ROOM = 300

/** A gun or a hull whose pig's yaw has stayed put on more than this many
 * turning frames gives the shot up: `jg` over 10 at 0x448BFF, so the twelfth
 * (0x448BE8..0x448C1F). */
export const STILL_FRAMES = 10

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
  /** The pig's own yaw `[pig+0x174]`, its slot +0x44's second out-value
   * (0x448B15): what the still count compares, in a vehicle too. Any
   * measure the engine keeps it in: only whether it changed is read. */
  pigYaw: number
  /** The pig under 300 from the controller's target `[ai+0x3C4]` by 0x4A8800,
   * masked to 16 bits (0x448DE2..0x448DFB; lib/game/targetPick.ts,
   * `exeDistance`). */
  near: boolean
  /** `Pig::MayAct` 0x467A10 on the controller's pig (lib/game/mayAct.ts),
   * asked with the skill in hand (0x448CF4) and before FIRE (0x448E97). */
  mayAct: boolean
  /** 0x470160 on the controller's pig's clip: 5, 6 or 0x4A, swimming
   * (0x448AB2; lib/game/locomotion.ts, `swimClip`). */
  swimming: boolean
}

/** The controller's fields the fire keeps across frames. */
export interface FireMemory {
  /** `[ai+0x44C]`, the frame the second's wait was stamped, or null when it
   * is 0 (cleared by every think's reset, 0x4443FD). */
  stamp: number | null
  /** Byte `[ai+0x458]`: FIRE held (0x448EA0, 0x448E81). */
  held: boolean
  /** `[ai+0x50C]`, the pig's yaw on the last turning frame in a mount, or
   * null after a reset (0xFFFF, 0x44446B, never a yaw). */
  lastYaw: number | null
  /** `[ai+0x510]`, the turning frames in a mount whose yaw had not changed,
   * cleared only by the reset (0x444475), never by a change. */
  still: number
  /** Byte `[ai+0x508]`, the step back's latch (0x448E02), cleared by the
   * first frame out past 300 (0x448E22) and by the reset (0x44445F). */
  backing: boolean
  /** Byte `[ai+0x500]`, the shore's latch: raised with `Pig::MakeForShore`
   * (0x448AD1), let down by the first frame out of the water (0x448AE8) and
   * by every reset (0x4446E7). */
  ashore: boolean
}

/** One frame's input word. */
export type FireWord =
  /** Swimming, the latch down: `Pig::MakeForShore` 0x472DD0 on the
   * controller's pig, the latch raised, 0 (0x448ACC..0x448AE1). */
  | { kind: 'shore' }
  /** Swimming with the latch up: 0, nothing else asked (0x448AC1 →
   * 0x448EB6). */
  | { kind: 'swim' }
  /** Turn bit 4 or 8, the turn key held (0x448BB1). */
  | { kind: 'turn'; bit: TurnBit }
  /** The turn byte `D · 4` (0x448C38): `Pig::Turn` by exactly `units`, which
   * lowers the yaw by them. */
  | { kind: 'turnBy'; units: number }
  /** The weapon request, `skill << 24 | 0x20000` (0x448CC8). */
  | { kind: 'take'; skill: number }
  /** Nothing: the stamp, or the wait (0x448D29); or FIRE refused by
   * `Pig::MayAct` (0x448E97 → 0x448EB6). */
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
  /** The mount did not turn: the get-out arm with the shot's record,
   * 0x445130 from a building or 0x4452C0 from a vehicle (0x448C72..0x448CA0). */
  | { kind: 'getOut' }
  /** The step back 0x44A9E0(record, 0), under 300 from the target
   * (0x448E02..0x448E15; lib/game/stepBack.ts). */
  | { kind: 'back' }
  /** The aimed flag `[ai+0x111]` cleared and 0 answered, so the arm aims
   * again from here: out past 300 after stepping back, the step back's latch
   * let down (0x448E18..0x448E39), or the first frame out of the water, the
   * shore's latch let down (0x448AE4..0x448AFF). */
  | { kind: 'reaim' }

/** How far off the bearing the pig may be before it turns (0x448B18). */
export const bearingWithin = (mount: MountClass | null): number =>
  mount === 'building' ? BUILDING_WITHIN : mount === 'vehicle' ? VEHICLE_WITHIN : FOOT_WITHIN

/**
 * **0x448A60, one frame.** `memory` is the controller's and is written as the
 * exe writes it: the shore's latch, the stamp on the wait's first frame, the
 * FIRE byte with each FIRE and its release.
 */
export function fireStep(aim: FireAim, sight: FireSight, memory: FireMemory): FireWord {
  // Swimming: the shore once, then nothing until the pig is out
  // (0x448AB2..0x448AE1); the first frame out lets the latch down and the
  // aimed flag with it (0x448AE4..0x448AFF).
  if (sight.swimming) {
    if (memory.ashore) return { kind: 'swim' }
    memory.ashore = true
    return { kind: 'shore' }
  }
  if (memory.ashore) {
    memory.ashore = false
    return { kind: 'reaim' }
  }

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
    const turn: FireWord = { kind: 'turn', bit: raise ? TurnBit.Left : TurnBit.Right }
    if (aim.mount === null) return turn
    // In a building or a vehicle: a yaw the same as on the last turning frame
    // is counted, and past ten the pig gets out; a changed one is kept
    // (0x448BE8..0x448C1F).
    if (sight.pigYaw !== memory.lastYaw) {
      memory.lastYaw = sight.pigYaw
      return turn
    }
    if (memory.still > STILL_FRAMES) return { kind: 'getOut' }
    memory.still++
    return turn
  }
  // On foot, 4..31 off: one exact step (0x448C22..0x448C48). A vehicle goes on
  // within 5, a building is within 1.
  if (aim.mount === null && Math.abs(off) > FACING_WITHIN) return { kind: 'turnBy', units: off }

  // Facing: the weapon in hand (0x448CC8..0x448CEE).
  if (sight.holding !== aim.skill) return { kind: 'take', skill: aim.skill }

  // `Pig::MayAct` false skips the wait and the pitch (0x448CF4 → 0x448DDA):
  // no stamp is set, so the second counts from the first frame it may act.
  if (sight.mayAct) {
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
  }

  // An unaimed weapon: room to shoot (0x448DDA..0x448E39).
  if (!aim.aimed) {
    if (sight.near) {
      memory.backing = true
      return { kind: 'back' }
    }
    if (memory.backing) {
      memory.backing = false
      return { kind: 'reaim' }
    }
  }

  // The gauge: an aimed weapon within 0x4F of its charge is let go; anything
  // else gets FIRE (0x448E44..0x448EB3), if `Pig::MayAct` agrees: else 0,
  // the FIRE byte left as it was (0x448E94..0x448E9E → 0x448EB6).
  if (aim.aimed && aim.charge - sight.gauge <= RELEASE_WITHIN) {
    memory.held = false
    return { kind: 'release' }
  }
  if (!sight.mayAct) return { kind: 'wait' }
  memory.held = true
  return { kind: 'fire' }
}
