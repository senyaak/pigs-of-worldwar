// A PIG IN THE AIR, FRAME BY FRAME: the exe's own step, 40 ms, inside the engine's
// finer one.
//
// `[exe]` `movement/physics.md` in the disasm repo. Once a frame every body awake
// (0x4166A0):
//
// 1. the falling force is worked out from the speed the frame began with, an approach
//    to a terminal speed (0x40A950, called at 0x416770);
// 2. the speed loses a 128th of itself (0x410DF3..0x410E5C), and what is left moves
//    the body (0x410EAD..0x410F0F);
// 3. the force is added, for the next frame's move (0x410F12..0x410F5B);
// 4. what the body then touches is found and answered with that last speed (0x416896,
//    0x4168B6).
//
// So a launch moves the body by its whole speed, less the 128th, on its first frame.
// All of it is in floats: nothing here is made whole.
//
// The battle's own step is finer (`STEP_SECONDS`), so a frame's move is one straight
// line flown in pieces, as a lob's is (lib/game/lobFlight.ts). A side in the way is met
// where it is, at any piece; the ground, or a top, is answered at the frame's END, where
// the exe asks it. A pig whose line goes under before that is held on it till then.
//
// Pure, game space (Y-down), units a second.

import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import type { Point } from './pose'

/**
 * FALLING: the original's pull is a terminal velocity, not a constant. The world
 * builds three force generators (0x414f50) and 0x4aa0d0 picks by type: a pig, type
 * 0x1357, gets the one that adds `(320 down - v) / 32` a frame, not the flat 10 the
 * other bodies get.
 *
 * At rest the two agree exactly, 320/32 being 10 a frame squared. What the pig's adds
 * is a cap, and the same bleed on the HORIZONTAL, which is why a pig thrown off a
 * cliff stops travelling long before it lands.
 */
export const TERMINAL_FALL = fromExeSpeed(320)
/** The falling force's time constant, and the integrator's own drag. */
export const FALL_TAU = 32 * FRAME_SECONDS
export const DRAG_TAU = 128 * FRAME_SECONDS
/** The pull from rest, which is what a plain gravity would have been. */
export const GRAVITY = TERMINAL_FALL / FALL_TAU

/** A force of the falling kind: the speed it draws a body to, straight down, and how
 * slowly. */
export interface Pull {
  terminal: number
  tau: number
}

export const FALL: Pull = { terminal: TERMINAL_FALL, tau: FALL_TAU }

/** How near a frame's end counts as on it: sixtieths never land exactly on a
 * twenty-fifth. */
const ON_THE_FRAME = 1e-9

/** One axis of one frame: the speed that moves the body, and the one it is left with.
 * `toward` is the force's own speed along the axis. */
export function axisFrame(speed: number, toward: number, tau: number): { move: number; left: number } {
  const move = speed - (speed * FRAME_SECONDS) / DRAG_TAU
  return { move, left: move + ((toward - speed) * FRAME_SECONDS) / tau }
}

/** A flight's velocity (lib/game/locomotion.ts, `Airborne`). */
interface Moving {
  vx: number
  vy: number
  vz: number
}

/** The frame a flight is in: the straight line it moves along till the frame ends. */
export interface AirFrame {
  x: number
  y: number
  z: number
  /** Seconds of the frame still to fly. */
  seconds: number
  /** How far the line has gone under what holds the pig up, units; 0 in the clear. */
  under: number
  /** It came onto a top from under its edge (lib/game/flightContact.ts): down on it,
   * whichever way it is going. */
  onto: boolean
}

/** Begin a frame: the flight is left with the speed the frame ends on, which is what a
 * contact in it is answered with. */
export function beginFrame(flight: Moving): AirFrame {
  const x = axisFrame(flight.vx, 0, FALL_TAU)
  const y = axisFrame(flight.vy, TERMINAL_FALL, FALL_TAU)
  const z = axisFrame(flight.vz, 0, FALL_TAU)
  flight.vx = x.left
  flight.vy = y.left
  flight.vz = z.left
  return { x: x.move, y: y.move, z: z.move, seconds: FRAME_SECONDS, under: 0, onto: false }
}

/** Where a flight, now at `at`, stood as its current frame began, and the speed it had
 * there: what the exe answers a contact with, once a frame. The frame's line undone, and
 * the drag taken off it. */
export function frameStart(at: Point, frame: AirFrame): { at: Point; speed: number } {
  const flown = FRAME_SECONDS - frame.seconds
  return {
    at: { x: at.x - frame.x * flown, y: at.y - frame.y * flown, z: at.z - frame.z * flown },
    speed: Math.hypot(frame.x, frame.y, frame.z) / (1 - FRAME_SECONDS / DRAG_TAU)
  }
}

/** Whether a stretch of seconds is spent. */
export const spent = (seconds: number): boolean => seconds <= ON_THE_FRAME
