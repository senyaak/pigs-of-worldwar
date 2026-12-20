// WHAT THE CAMERA'S HANDLERS ASK OF THE GROUND, whichever mode has it: whether
// a point is inside the map they sample, the height a camera is held over the
// ground, and the probe that says how steeply a camera must look down for the
// ground between it and its subject not to stand in the way.
//
// The probe is 0x4A0030, read whole in `weapons/fire/follow-camera.md` § The
// probe (the disasm repo). Every mode that calls it lays its own row's
// distance plus the extra `[cam+0x7A]` out (0x4A0075), so the reach is the
// caller's. The floor is mode 2's own (0x4A1877..0x4A18BF) and the common
// tail's (0x4A0BDD..0x4A0C1B), the same numbers in both.
//
// The frame of lib/game/pressCamera.ts: x and z the game's ground plane, y
// HEIGHT, up-positive; angles 4096ths, as lib/game/targetView.ts has them.
// Pure: numbers in, numbers out.

import type { GroundAt, Spot } from './pressCamera'
import { COS, along, bearingPitch, ftol, turn, word } from './targetView'

/** The ground clearance, `ground + 0x300` (0x4A18B6, 0x4A0C12). */
export const CLEARANCE = 0x300
/** The ground is sampled only strictly inside ±15000 on x and z (0x4A187C,
 * 0x4A0127, 0x4A0BE0). */
export const BOUND = 15000
/** The probe's step is an eighth of its reach (`sar ebx, 3`, 0x4A00BF)… */
export const PROBE_SHIFT = 3
/** …and its reach is kept when it changes by under 50 (0x4A00AD). */
export const PROBE_SLACK = 50

/** A point as the handlers hold it: each axis truncated to a word. */
export const wholeSpot = (p: Spot): Spot => ({ x: word(ftol(p.x)), y: word(ftol(p.y)), z: word(ftol(p.z)) })

/** Whether the handlers sample the ground at this point at all. */
export const onMap = (p: Spot): boolean => p.x < BOUND && p.x > -BOUND && p.z < BOUND && p.z > -BOUND

/** `p` held no lower than `CLEARANCE` over the ground under it, inside the
 * bounds. */
export const heldOffGround = (p: Spot, ground: GroundAt): Spot => {
  if (!onMap(p)) return p
  const floor = word(ftol(ground(p.x, p.z))) + CLEARANCE
  return p.y < floor ? { x: p.x, y: word(floor), z: p.z } : p
}

/** What the probe keeps between its calls. */
export interface ProbeMemo {
  /** Its reach as last kept, `[0x537F9C]`. */
  memo: number
}

/**
 * The elevation probe 0x4A0030 for a camera at `p`, pitched `pitch`, on a
 * subject at `q`: the steepest look down onto the subject from ground that
 * rises above every sample before it, walked from the subject back toward the
 * camera an eighth of the reach laid flat by the camera's pitch at a time; the
 * camera's own pitch when that eighth is nothing, level (0) when no ground
 * rises.
 */
export const probeElevation = (
  kept: ProbeMemo,
  reach: number,
  pitch: number,
  p: Spot,
  q: Spot,
  ground: GroundAt
): number => {
  const bearing = bearingPitch(p, q).yaw
  let flat = word(ftol(reach * COS[turn(pitch)]))
  if (Math.abs(flat - kept.memo) < PROBE_SLACK) flat = word(kept.memo)
  else kept.memo = flat
  const step = flat >> PROBE_SHIFT
  if (step === 0) return pitch
  const off = along(step, bearing)
  let best = 0
  if (flat <= 0) return best
  let highest = 0
  let walked = 0
  const w = { ...q }
  do {
    w.x = word(w.x - off.x)
    w.z = word(w.z - off.z)
    if (!onMap(w)) break
    const g = word(ftol(ground(w.x, w.z)))
    w.y = g
    if (g > highest) {
      const down = bearingPitch(w, q).pitch
      if (turn(down + 0x400) < turn(best + 0x400)) best = down
      highest = g
    }
    walked += step
  } while (word(walked) < flat)
  return best
}
