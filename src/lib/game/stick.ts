// THE STICK — a joystick's main stick, as the exe hands it to the battle: two
// signed bytes, X and Y, each pass (`frontend/analog-input.md`).
//
// On the PC a local player's analogue bytes `[game+0x444]` are ONE stick of two
// axes. The local player's controller 0x45D700 reads the pad's X and Y
// (DirectInput's `lX`, `lY`, already set to −0x8000..0x7FFF with a dead zone of
// 5000 — the device layer, `renderer/src/input/pad.ts`) and turns each into a
// byte; bytes 2 and 3 are never filled, and the battle keeps last pass's four
// beside this pass's (`[game+0x44C]`, as `[game+0x448]` is `[game+0x440]`).
//
// In the modes the exe passes the controller its flag 0 the stick is also the
// d-pad: a push sets the walk keys' own bits. What reads the bytes — the walk,
// the turn, the guided missile, the sights — is each reader's own module.
//
// Pure: numbers in, numbers out.

import type { ControlMode } from './controls'

/** One of the stick's signed bytes: 0, or 8..127 in size either way. */
export type StickByte = number

/** The analogue dword `[game+0x444]`, byte by byte: X, Y, and two the PC
 * never fills. */
export type StickBytes = readonly [x: StickByte, y: StickByte, b2: StickByte, b3: StickByte]

/** A stick at rest, or no stick at all: the dword cleared, as the controller
 * clears it before anything is read (0x45D727). */
export const STILL_STICK: StickBytes = [0, 0, 0, 0]

/**
 * The walk keys' bits in the input word, which the stick sets when it is the
 * d-pad (0x45DA0B..0x45DA43): 1 up, 2 down, 4 left, 8 right
 * (`frontend/analog-input.md` § The local player's controller).
 */
export enum PadBit {
  Up = 1,
  Down = 2,
  Left = 4,
  Right = 8
}

/** A mask of `PadBit`s. */
export type PadBits = number

/** An axis as DirectInput reports it, −0x8000..0x7FFF (0x44C79B, 0x44C7C2). */
export type StickAxis = number

/** Strictly inside ±2048 an axis is 0 (0x45D953..0x45D981). */
export const STICK_DEAD = 0x800

/** An axis is clamped to ±30000 before it is scaled (0x45D985..0x45D9BF). */
export const STICK_FULL = 30000

/** The scale's top: a full push is 127 (0x45D9C3..0x45D9F5). */
const BYTE_FULL = 127

/** One axis to its byte: 0 inside the dead centre, else clamped and scaled
 * `v × 127 / 30000` toward zero (0x45D953..0x45D9F5). */
export function stickByte(axis: StickAxis): StickByte {
  if (axis > -STICK_DEAD && axis < STICK_DEAD) return 0
  const clamped = Math.max(-STICK_FULL, Math.min(STICK_FULL, axis))
  return Math.trunc((clamped * BYTE_FULL) / STICK_FULL)
}

/** What one pass of the controller makes of the stick. */
export interface StickRead {
  bytes: StickBytes
  /** The d-pad's bits, 0 unless the stick is the d-pad this pass. */
  bits: PadBits
}

/**
 * One pass: X and Y to bytes 0 and 1, bytes 2 and 3 always 0
 * (0x45D9F0..0x45DA02), and — when `dpad` — each byte's sign as the walk
 * keys' bit (0x45DA0B..0x45DA43). A pad that is not there or does not answer
 * reads as `(0, 0)`: the dword stays cleared and no bit is set (0x45D94D).
 */
export function readStick(x: StickAxis, y: StickAxis, dpad: boolean): StickRead {
  const bx = stickByte(x)
  const by = stickByte(y)
  let bits: PadBits = 0
  if (dpad) {
    if (bx < 0) bits |= PadBit.Left
    if (bx > 0) bits |= PadBit.Right
    if (by < 0) bits |= PadBit.Up
    if (by > 0) bits |= PadBit.Down
  }
  return { bytes: [bx, by, 0, 0], bits }
}

/**
 * The control sets in which the exe passes the controller its flag 0, so the
 * stick is also the d-pad (0x490498..0x490547): its modes 1 START OF GAME
 * (the opening drop), 2 END OF GAME, 4 START OF TURN and 10 MENU MODE (the
 * skill menu, `weapons/fire/weapon-in-hand-stamp.md`, 0x492A7B). Its 0
 * (the pregame menu) has no battle set here, and its 8, PAUSE MODE, is the
 * pause, which is not a set either — `stickIsDpad` takes it beside.
 *
 * Every other mode passes 1: NORMAL, PIG SELECTION and the waits after a
 * blow, which are `battle`, `sights`, `charging`, `steering`, `armed` and
 * `locked` (`turns/notes.md` names the modes).
 */
const DPAD_SETS: readonly ControlMode[] = ['dropping', 'ending', 'starting', 'inventory']

/** Whether the stick is the d-pad this pass: while paused, or in a set the
 * exe passes its flag 0. */
export function stickIsDpad(mode: ControlMode, paused: boolean): boolean {
  return paused || DPAD_SETS.includes(mode)
}

/** The bytes as the battle holds them: this pass's `[game+0x444]` and last
 * pass's `[game+0x44C]`. */
export interface StickPair {
  now: StickBytes
  last: StickBytes
}

/** A new battle's pair: both cleared, as 0x48F1A2 and 0x48FBB3 clear
 * `[game+0x44C]` beside `[game+0x444]` (0x48F196, 0x48FBA7). */
export const stillPair = (): StickPair => ({ now: STILL_STICK, last: STILL_STICK })

/** A new pass's bytes: this pass's become last pass's, as each arm's tail
 * copies `[game+0x444]` into `[game+0x44C]` (0x4905EC and its five
 * siblings). */
export function passStick(pair: StickPair, bytes: StickBytes): void {
  pair.last = pair.now
  pair.now = bytes
}
