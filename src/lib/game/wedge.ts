// The WEDGE COUNT: how many frames a pig has stood in a wall, and the two
// numbers the pig update reads it against.
//
// `movement/walls.md` in the disasm repo, § Wedged in a wall:
// `Pig::UpdateGroundState` (0x46fd50) adds one to `[pig+0x388]` a frame while
// the pig's own point is in a wall with its feet down (0x46fe8a) and zeroes it
// otherwise (0x46ff52, 0x470149); the pig update then reads it (0x46d79e), the
// 250 first: past 250 the pig is crushed (`cmp eax,0FAh ; jle`, 0x46d7a4), and
// only under that, past 25 and not in the air (`cmp eax,19h ; jle`, 0x46d8a9;
// state 5 at 0x46d8ae), it is thrown out (0x46d8b9).
//
// The count is the exe's: a whole number of frames. The engine steps a sixtieth
// (lib/game/engine.ts `STEP_SECONDS`) and a frame is 2.4 of those steps, so the
// steps are carried here until a whole frame has run — "past 25" is then the
// 26th frame however the steps fall, not a float sum's guess at it.
//
// Every pig has one. Whoever steps the pig keeps it on that pig's state: the
// acting pig's walk (lib/game/locomotion.ts), a flight (lib/game/tumble.ts), a
// mad pig's legs (lib/game/madRun.ts), and a pig nothing steps
// (lib/game/standingWedge.ts).
//
// Pure: a count and a step in, the count out.

import { FRAME_SECONDS } from './ballistics'

/** The eject's threshold: past this many frames wedged (`cmp eax,19h ; jle`,
 * 0x46d8a9) a pig not in the air is thrown out (`Pig::EjectFromWall`). */
export const EJECT_FRAMES = 0x19

/** The crush's threshold: past this many (`cmp eax,0FAh ; jle`, 0x46d7a4) the
 * pig dies, crushed (lib/game/crush.ts). Only a pig in the air with its feet
 * down can stay that long — the eject skips state 5 (0x46d8ae). */
export const CRUSH_FRAMES = 0xfa

/** A pig's wedge count, as whatever steps the pig keeps it. */
export interface WedgeCount {
  /** Whole frames in the wall: the exe's `[pig+0x388]`. */
  wedgedFrames: number
  /** The part of the next frame the engine's steps have run, 0 to 1. */
  wedgeCarry: number
}

/** How far short of a whole frame the carry may sit and still have reached it:
 * a sum of sixtieths never lands exactly on a twenty-fifth. */
const ON_THE_FRAME = 1e-9

/** One step of `delta` seconds: counted while `wedged`, zeroed otherwise. */
export function countWedge(count: WedgeCount, wedged: boolean, delta: number): void {
  if (!wedged) {
    count.wedgedFrames = 0
    count.wedgeCarry = 0
    return
  }
  count.wedgeCarry += delta / FRAME_SECONDS
  while (count.wedgeCarry >= 1 - ON_THE_FRAME) {
    count.wedgeCarry -= 1
    count.wedgedFrames += 1
  }
}

/** Set the count to `frames` whole frames, nothing carried — what the eject's
 * `[pig+0x388] = 1` (0x46fc92) and a vehicle's toggle (0x47ca1e) write. */
export function setWedge(count: WedgeCount, frames: WedgeCount['wedgedFrames']): void {
  count.wedgedFrames = frames
  count.wedgeCarry = 0
}

/** Whether the count is past the eject's 25. */
export const ejectDue = (count: WedgeCount): boolean => count.wedgedFrames > EJECT_FRAMES

/** Whether the count is past the crush's 250: the pig is crushed. */
export const crushed = (count: WedgeCount): boolean => count.wedgedFrames > CRUSH_FRAMES
