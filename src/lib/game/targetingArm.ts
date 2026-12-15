// THE COMPUTER WORKS THE TARGETING VIEW — kind 0x2000's arm for 34 HOMING
// MISSILE, 57 SPECIAL OPS, 58 AIR STRIKE and 59, 0x4463E0..0x44685A, read whole
// (`ai/targeting-arm.md`; what follows the press, `ai/targeting-arm-after.md`).
//
// One exe frame of it, in its order, on the same view and the same keys as a
// player's (lib/game/homingAim.ts):
//
// 1. **The weapon asked for** until it is in hand, which opens the view
//    (0x446659..0x446676).
// 2. **The cursor slid onto the point G** while the view's ground point is
//    farther than √0x200 from it on the flat: the gap added, at most 0x100 an
//    axis a frame, past the pad's own bounds (0x4466A2..0x44681F, 0x49F2A0,
//    0x49F2B0).
// 3. **57..59: the bearing turned by the PAGE keys** onto the quarter-turn
//    that brings the airship in over the middle of the map toward G's side
//    (`strikeBearing`, 0x4466D0..0x4467A0).
// 4. **A second's wait** from the first frame both hold, its stamp kept when
//    the view drifts off again (0x4467A3..0x4467B7, 0x446830..0x44683B).
// 5. **FIRE, the press** (0x44683F..0x446851). For 57..59 that is all: it calls
//    the strike, and the arm asks nothing of the pig after it.
// 6. **34 after the press**, which only placed the target: the aim keys until
//    the launcher is within 0x10 of 0x2D6, another second's wait, then FIRE held
//    until the gauge is within 0x4F of half the distance to G
//    (0x44656F..0x446656).
//
// It reads nothing of the pig's state, so from inside a building or a vehicle
// it is the same (`ai/targeting-arm.md` § A pig inside a building).
//
// Pure: the readings in, one frame's input word out. The hands carry it out
// (lib/game/actuator.ts, the `target` order); the brain says which skill and
// which point (lib/game/grunt.ts).

import { ANGLE_UNITS, HOMING_SKILL } from './targeting'
import type { Targeting } from './targeting'
import { GAUGE_FULL } from './gauge'
import type { Slot } from './inventory'

/** How near the view's ground point has to be to G, squared, on the flat
 * (0x4466BA). */
export const ON_POINT = 0x200

/** The most the cursor is moved a frame on each axis (0x4467BD..0x44681F). */
export const SLIDE_MOST = 0x100

/** The waits, hundredths of the battle clock (0x446838, 0x4465E4). */
export const WAIT = 100

/** What the arm writes as 34's pitch, a quarter added (0x446572): 0x2D6, about
 * 64° up. */
export const LAUNCH_PITCH = 0x6d6
const QUARTER = 0x400

/** How near the aim has to be to it (0x4465A1). */
export const PITCH_WITHIN = 0x10

/** How near the gauge has to come to the charge before FIRE is let go
 * (0x44663A). */
export const CHARGE_WITHIN = 0x4f

/** Half a turn: which way round to the bearing is the shorter (0x44676A,
 * 0x446788). */
const HALF = 0x800

/** Where the arm aims, G: whole x and z, and the height as the exe has it,
 * up-positive. */
export interface TargetPoint {
  x: number
  z: number
  height: number
}

/** What one frame of the arm reads. */
export interface TargetingSight {
  /** `[game+0x458]`, the skill in hand. */
  holding: Slot['skill'] | null
  /** The view while it is up: its ground point, 0x4A0380
   * (lib/game/targetView.ts, `groundPoint`), and the strike's bearing
   * `[game+0x45E]`. */
  view: { x: number; z: number; bearing: Targeting['bearing'] } | null
  /** The battle clock `[0x520878]`, hundredths. */
  clock: number
  /** The pig, P, in G's measure. */
  me: TargetPoint
  /** Its aim angle, 0x46A960, aim units. */
  aim: number
  /** `[game+0x4E4]`, the gauge, 0..0xFFF. */
  gauge: number
  /** `Pig::MayAct` 0x467A10 (lib/game/mayAct.ts). */
  mayAct: boolean
}

/** The arm's two fields of the controller; every reset clears both (0x4443F0,
 * 0x4443FD). */
export interface TargetingMemory {
  /** Byte `[ai+0x458]`: the press has been made. */
  pressed: boolean
  /** `[ai+0x44C]`, the wait's stamp, or null for 0. */
  stamp: number | null
}

export const freshTargetingMemory = (): TargetingMemory => ({ pressed: false, stamp: null })

/** One frame's input word. */
export type TargetingWord =
  /** The weapon request, `skill << 24 | 0x20000` (0x446667). */
  | { kind: 'take' }
  /** The cursor moved, and no key (0x4467BD..0x44682D). */
  | { kind: 'slide'; x: number; z: number }
  /** A PAGE key: +1 PAGE DOWN, 0x800, which turns the bearing up and raises
   * the aim; −1 PAGE UP, 0x400 (0x446780, 0x4467A0, 0x4465BF). */
  | { kind: 'page'; key: -1 | 1 }
  /** 0: no input. */
  | { kind: 'wait' }
  /** FIRE, the press, byte `[ai+0x458]` set with it (0x446849). */
  | { kind: 'press' }
  /** FIRE held, 34's gauge filling (0x44664A). */
  | { kind: 'charge' }
  /** 0 with the gauge within `CHARGE_WITHIN` of the charge: FIRE let go
   * (0x446631..0x446638). */
  | { kind: 'release' }

/**
 * **The strike's bearing B** for a point: the quarter-turn its axis against the
 * middle of the world picks (0x4466D0..0x446759). Ties go to z, and 0 counts
 * as above. The airship starts 0x4000 out on the far side of the middle and
 * flies over it toward the point (0x470430; lib/game/airship.ts).
 */
export const strikeBearing = (point: Pick<TargetPoint, 'x' | 'z'>): Targeting['bearing'] => {
  if (Math.abs(point.z) >= Math.abs(point.x)) return point.z >= 0 ? 0 : 0x800
  return point.x >= 0 ? 0x400 : 0xc00
}

/** **34's charge `[ai+0x112]`**: half the distance from the pig to G, three
 * axes, truncated, at most the gauge's full 0xFFF (0x4465EF..0x446613). */
export const chargeFor = (me: TargetPoint, point: TargetPoint): number => {
  const far = Math.trunc(
    Math.hypot(Math.trunc(point.x) - Math.trunc(me.x), Math.trunc(point.height) - Math.trunc(me.height), Math.trunc(point.z) - Math.trunc(me.z))
  )
  return Math.min(Math.trunc(far / 2), GAUGE_FULL)
}

const clamp = (gap: number): number => Math.max(-SLIDE_MOST, Math.min(SLIDE_MOST, gap))

/** 34 past its press (0x44656F..0x446656). */
const launch = (point: TargetPoint, sight: TargetingSight, memory: TargetingMemory): TargetingWord => {
  const off = ((Math.trunc(sight.aim) + QUARTER) & (ANGLE_UNITS - 1)) - LAUNCH_PITCH
  if (Math.abs(off) > PITCH_WITHIN) return { kind: 'page', key: off <= 0 ? 1 : -1 }
  if (memory.stamp === null) memory.stamp = sight.clock
  if (sight.clock - memory.stamp < WAIT) return { kind: 'wait' }
  if (chargeFor(sight.me, point) - sight.gauge <= CHARGE_WITHIN) return { kind: 'release' }
  return sight.mayAct ? { kind: 'charge' } : { kind: 'wait' }
}

/**
 * **0x4463E0, one frame.** `memory` is the controller's and is written as the
 * exe writes it.
 */
export function targetingStep(
  skill: Slot['skill'],
  point: TargetPoint,
  sight: TargetingSight,
  memory: TargetingMemory
): TargetingWord {
  if (memory.pressed) return skill === HOMING_SKILL ? launch(point, sight, memory) : { kind: 'wait' }
  if (sight.holding !== skill) return { kind: 'take' }
  // The view comes up with the weapon (0x493C71): down here only for the
  // frame the hands take to draw it.
  const { view } = sight
  if (view === null) return { kind: 'wait' }
  const gap = { x: Math.trunc(point.x) - view.x, z: Math.trunc(point.z) - view.z }
  const slide: TargetingWord = { kind: 'slide', x: clamp(gap.x), z: clamp(gap.z) }
  if (gap.x * gap.x + gap.z * gap.z > ON_POINT) return slide
  if (skill !== HOMING_SKILL) {
    const turn = view.bearing - strikeBearing(point)
    if (turn < 0) return { kind: 'page', key: turn >= -HALF ? 1 : -1 }
    if (turn > 0) return { kind: 'page', key: turn <= HALF ? -1 : 1 }
  }
  // The stamp's frame goes on into the move with what is left of the gap
  // (0x4467B7 → 0x4467BD).
  if (memory.stamp === null) {
    memory.stamp = sight.clock
    return slide
  }
  if (sight.clock - memory.stamp <= WAIT) return { kind: 'wait' }
  memory.stamp = null
  memory.pressed = true
  return { kind: 'press' }
}
