// A GUN TURNS WHOLE — a BIG_GUN or a PILLBOX goes round where it stands, and
// its barrel and the pig inside go round with it.
//
// `[exe]` `objects/buildings.md` § It turns whole: `Pig::Turn` hands a pig's
// turn request to the carrier's slot +0x20 (0x46AF56), and the building's,
// 0x4402B0, yaws its own matrix by the request over four. The barrel has no yaw
// of its own (`objects/barrels.md`): every sideways swing is the carrier's.
//
// Pure, seconds, radians.

import { TURN_REQUEST, TURN_SPEED } from './locomotion'

/**
 * **Which buildings turn.** `[exe]` 0x4402CC returns at once unless the kind
 * less one is 0 BIG_GUN or 3 PILLBOX: the tents and the shelter do not turn.
 */
export const buildingTurns = (kind: number): boolean => kind === 1 || kind === 4

/**
 * **A quarter of a pig's turn.** `[exe]` 0x4402DD: the request divided by four
 * toward zero, the request being the pig's own 4-a-frame ramp to 0x20
 * (0x492C15..0x492C31), so a held key turns a gun at up to 8 of 4096 a frame
 * against a pig's 32. That ramp is left out here exactly as the pig's is
 * (lib/game/locomotion.ts, `TURN_SPEED`). Down the barrel cam the request is the
 * sights' own ramp, 1 to 16 (lib/game/scopeKeys.ts): nothing for its first three
 * passes, 4 at the top.
 */
export const GUN_TURN_SCALE = 1 / 4

/** Radians a second, at the top of the ramp. */
export const GUN_TURN = TURN_SPEED * GUN_TURN_SCALE

/** The gun's turn this frame, as a share of a pig's `TURN_REQUEST`: the
 * request over four TOWARD ZERO (0x4402DD..0x4402E5), so a held key's 32
 * turns it 8 and a joystick's 31 turns it 7 (lib/game/stickDrive.ts). */
export const gunTurnShare = (turn: number): number =>
  Math.trunc(turn * TURN_REQUEST * GUN_TURN_SCALE) / TURN_REQUEST

/** One frame of the turn: the heading after it, for a turn of −1..+1 — a
 * held key's whole request, or a share of it. */
export const gunTurnStep = (heading: number, turn: number, delta: number): number =>
  heading + gunTurnShare(turn) * TURN_SPEED * delta
