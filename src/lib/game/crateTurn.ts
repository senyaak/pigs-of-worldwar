// THE CRATE TURN: a crate or a medal a map command MADE waits, hidden, for the
// beat after the blow to switch it on.
//
// `Object::RunScript`'s six makers (opcodes 1, 2, 13 and 14) hand the pickup
// constructor a 1 for its seventh argument, the "just placed" byte
// `[pickup+0x8F]` (0x46422D; the pushes at 0x4AA228, 0x4AA282, 0x4AA345,
// 0x4AA45C, 0x4AA538, 0x4AA592). With it set the constructor's hold-back test
// (0x46449F..0x4644B7) sends the pickup past its switch-on: it is put 0xA00
// higher, out of the physics and not drawn (0x46450D..0x464559). So a made
// crate waits, hidden, 2560 above its tile (`turns/crate-turn-camera.md`
// § Which crates it meets).
//
// The after-blow wait switches it on: once everything has been quiet for its
// frames, its list asks the crate turn 0x4661A0 (0x4952DD, 0x4953AD;
// `turns/aftermath.md`), which walks the pickups for the "just placed" byte,
// switches each one on with 0x466010 — drawn, woken, the parachute's force,
// the plane drone, a new canopy (`objects/vehicle-touch.md` § What brings it
// back) — hands the first to the camera and says the wait must stay
// (0x4661A2..0x4661ED). It then comes down from there under its canopy.
//
// Pure: the list of what is held, and the camera's answer. The descent is
// lib/game/airDrop.ts's, the wait lib/game/battle/aftermathBeat.ts's.

import { fromExeY } from './terrain'

/**
 * How far above its resting place a made pickup waits: the constructor's
 * hold, `0xA00` (0x46450D..0x464559). A height out of the exe, so through
 * `fromExeY` like the canopy's own drop heights (lib/game/parachute.ts).
 */
export const HELD_LIFT = fromExeY(0xa00)

/** The pickups the crate turn has still to switch on, in the order made. */
export interface CrateTurn {
  /** A maker has just built this one with its "just placed" byte set. */
  hold(id: number): void
  /** Whether this one is still waiting, hidden and out of the world. */
  held(id: number): boolean
  /** Whether any is. */
  holding(): boolean
  /** The crate turn: every one waiting, in order, and none waits any more —
   * the byte is cleared on each as it is switched on (0x4661DF). */
  take(): number[]
}

export function createCrateTurn(): CrateTurn {
  const waiting: number[] = []
  return {
    hold: (id) => {
      waiting.push(id)
    },
    held: (id) => waiting.includes(id),
    holding: () => waiting.length > 0,
    take: () => waiting.splice(0)
  }
}

/**
 * Whether the camera takes the crate the turn has switched on.
 *
 * The turn hands the first one to `SetSubject` (0x4661C9) and asks for mode 0,
 * the ordinary chase (0x4661D8). In every camera mode but 2 the crate is
 * written as the subject (0x49EC7E), and the chase follows it down. In mode 2,
 * the follow camera, `SetSubject` refuses anything that is not a pig
 * (0x49EC2B..0x49EC3F); the follow camera's own subject after a blast or a
 * SUICIDE is nothing (its entry drops the marker, 0x4A1452..0x4A145F), and
 * mode 0's handler with no subject leaves at once, writing nothing
 * (0x4A0EEB..0x4A0EF0): the view stops dead where it stands, until the wait's
 * way out (`turns/crate-turn-camera.md` § The crate turn, 0x4661A0). After 56
 * SHOCKWAVE the subject is the pig that used it, which the exe's mode 0 would
 * chase: a known gap (docs/facts/camera.md § Known gaps of the blast view).
 */
export const crateTurnTakesCamera = (followCameraUp: boolean): boolean => !followCameraUp
