// ONE FRAME OF A BIRD — the BYRD2 arm of the animals' update 0x438920
// (0x438951..0x438C6B, read whole in `objects/animals.md` § The bird): the
// wings, then the target, then the turn, then the move. What the player sees:
//
// - it flies 32 a frame at one height for ever, toward a random point of a 512
//   grid over the map, and within 512 of it on both x and z picks the next;
// - it always turns the same way — the sign of its error is dropped — slowly
//   at first and faster the longer it is off course, banking into the turn
//   and levelling out;
// - it beats its wings, one time in four twice, then glides about 2.7 s, and
//   holds them still while it turns hard.
//
// The ambient airship's flight is the same machine with other numbers
// (lib/game/ambientAirship.ts).
//
// Pure: one exe frame (`FRAME_SECONDS`) per `stepBird`.

import type { Rand } from './ambientAirship'
import { KIND, targetCell } from './animals'
import type { Animal } from './animals'
import { ANGLE_UNITS, bearingOf } from './targeting'
import { along } from './targetView'

/** The wings held still while the turn count is this or more (0x438965). */
export const WINGS_STILL = 0x40
/** The wing count's beats: BYRD21 at 3, BYRD2 at 6, BYRD22 at 9, BYRD2 at 12
 * (0x43896A..0x43899D). */
export const BEAT = [
  { at: 3, kind: KIND.BYRD21 },
  { at: 6, kind: KIND.BYRD2 },
  { at: 9, kind: KIND.BYRD22 },
  { at: 12, kind: KIND.BYRD2 }
] as const
/** At 12, `rand & 3` of 0 beats again (0x4389A4..0x4389AD)… */
export const AGAIN_MASK = 3
/** …else the count runs on to 80 and starts over there (0x4389AF..0x4389BE). */
export const GLIDE_END = 0x50

/** Arrived: within 0x200 of the target on x AND on z (0x4389FF, 0x438A38). */
export const BIRD_NEAR = 0x200
/** Off course: the error more than 0x30 (0x438A99). */
export const OFF_COURSE = 0x30
/** The turn count goes back to 0 past 0xFD (0x438AB1). */
export const TURN_WRAP = 0xfd
/** …and is capped at 0x7F where it is used (0x438AD6, 0x438B37). */
export const TURN_CAP = 0x7f
/** The yaw grows by a quarter of it (0x438B49..0x438B51). */
export const TURN_SHARE = 4
/** The bank is held in [0, 0x80] (0x438B15..0x438B2D)… */
export const BANK_CAP = 0x80
/** …falls by 4 a frame when the count is 0 or on course (0x438B06, 0x438B89)… */
export const BANK_SETTLE = 4
/** …and the model rolls by four times it (0x438B69, 0x438BA8). */
export const BANK_ROLL = 4
/** 32 a frame (0x438BD5). */
export const BIRD_SPEED = 0x20

const turn = (a: number): number => a & (ANGLE_UNITS - 1)

/** 0x4394D0: the yaw less the bearing to the target, each first taken to
 * ±0x800, the difference wrapped to ±0x800 (0x439566..0x4395AC). */
export function birdError(bird: Animal): number {
  const bearing = bearingOf({ x: bird.x, y: bird.y, z: bird.z }, bird.target).yaw
  const half = (a: number): number => (a > 0x800 ? a - 0x1000 : a)
  const diff = half(bird.yaw) - half(bearing)
  if (diff < -0x800) return diff + 0x1000
  return diff > 0x800 ? diff - 0x1000 : diff
}

/** The wings (0x438951..0x4389BE): the count steps first. */
function beat(bird: Animal, rand: Rand): void {
  bird.wings = (bird.wings + 1) & 0xffff
  if (bird.turning >= WINGS_STILL) {
    bird.kind = KIND.BYRD2
    bird.wings = 0
    return
  }
  const at = BEAT.find((one) => one.at === bird.wings)
  if (at !== undefined) {
    bird.kind = at.kind
    if (at.at === 12 && (rand() & AGAIN_MASK) === 0) bird.wings = 0
    return
  }
  if (bird.wings >= GLIDE_END) bird.wings = 0
}

/** One frame of 0x438951..0x438C6B. */
export function stepBird(bird: Animal, rand: Rand): void {
  beat(bird, rand)
  // Arrived (0x4389C7..0x438A8B): the next target, the count 0, and no move.
  const x = Math.trunc(bird.x)
  const z = Math.trunc(bird.z)
  if (Math.abs(bird.target.x - x) < BIRD_NEAR && Math.abs(bird.target.z - z) < BIRD_NEAR) {
    bird.target.x = targetCell(rand)
    bird.turning = 0
    bird.target.z = targetCell(rand)
    return
  }
  // The turn (0x438A8C..0x438BB5): the sign of the error is used nowhere.
  if (Math.abs(birdError(bird)) > OFF_COURSE) {
    bird.turning++
    if (bird.turning > TURN_WRAP) bird.turning = 0
    if (bird.turning > 0 || bird.bank > 0) {
      const toward = Math.min(bird.turning, TURN_CAP)
      if (bird.bank < toward) bird.bank++
      else if (bird.bank > toward) bird.bank -= bird.turning > 0 ? 1 : BANK_SETTLE
      bird.bank = Math.max(0, Math.min(bird.bank, BANK_CAP))
    }
    bird.yaw = turn(bird.yaw + Math.trunc(Math.min(bird.turning, TURN_CAP) / TURN_SHARE))
    bird.turn = { order: 'yxz', y: turn(-bird.yaw), x: BANK_ROLL * bird.bank, z: 0 }
  } else {
    bird.turning = 0
    if (bird.bank > 0) {
      bird.bank = Math.max(0, bird.bank - BANK_SETTLE)
      bird.turn = { order: 'yxz', y: turn(-bird.yaw), x: BANK_ROLL * bird.bank, z: 0 }
    }
  }
  // The move (0x438BB8..0x438C56): x and z only, whole.
  const step = along(BIRD_SPEED, bird.yaw)
  bird.x = x + step.x
  bird.z = z + step.z
}
