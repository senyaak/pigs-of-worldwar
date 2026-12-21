// The drop-in that opens a level: pigs falling onto their own spawn markers
// under canopies. Pure, like the rest of lib/game — the battle scene asks it
// for a height once a frame and draws that.
//
// The whole of it is the original's, and it is smaller than it looks. Two
// places in the exe lift a pig as the level opens, and they differ only in
// how high (`DropLift` below): the object loader's closing pass (exe
// 0x4a6704) lifts the player's flagged pigs, and the pig constructor's arm
// (0x466FE4) every other pig that drops. Both call `Pig::StartParachuting`
// (0x4716c0) with 0, so no canopy sound, and it zeroes the velocity, takes the
// FALLING force off the body and puts the parachute one on. The pig update's
// parachute branch (0x46ed23) then does nothing but advance the clip: no
// input, no steering, and the force's target has no horizontal part, so the
// pig comes straight down onto its marker. The landing (0x4717d0) swaps the
// forces back, drops the canopy and plays one clip.
//
// Derivation, addresses and the proof that the bit means this:
// parachute/notes.md; the two heights and who gets which:
// parachute/drop-heights.md

import { FRAME_SECONDS, fromExeSpeed } from './ballistics'
import { DRAG_TAU, FALL_TAU, TERMINAL_FALL } from './locomotion'
import { fromExeY } from './terrain'

/**
 * How far above its marker one of the PLAYER's pigs starts: the loader's
 * pass, `y + 0xC00 + (rand & 0x1FF)`, so 3072 units and up to 511 more
 * (parachute/notes.md, 0x4a67ab).
 *
 * Vertical, so it goes through `fromExeY` like every other height lifted out
 * of the exe — which halves it, because the exe doubles the PMG's heights
 * and the remake does not (`lib/game/terrain.ts`). The pig starts about
 * three tiles up rather than six.
 *
 * The SPEED below does not halve, because `TERMINAL_FALL` does not either:
 * every speed in the remake is `fromExeSpeed` alone. So the descent is
 * quicker against this terrain than the original's was against its own — the
 * same trade `HEIGHT_SCALE` already makes for every fall, not a new
 * decision, and not a thing to fix here. It works out at **under three
 * seconds** from 1536 units and about three and a third from the far end of
 * the spread.
 */
export const DROP_HEIGHT = fromExeY(0xc00)
/**
 * How far above its marker every OTHER pig that drops as the level opens
 * starts: the pig constructor's arm, `y + 0xA00 + (rand & 0x1FF)`, so 2560
 * units and up to 511 more — 512 lower than the player's
 * (parachute/drop-heights.md, 0x46701B). Through `fromExeY` for the reason
 * `DROP_HEIGHT` is.
 *
 * The arm cuts the sum to a signed 16-bit value (0x467025), which matters only
 * for a marker above 29696; the highest computer marker that drops is at 4768
 * (`parachute/ai-drop.py`), so the cut is not modelled.
 */
export const BUILT_DROP_HEIGHT = fromExeY(0xa00)
/** The spread on top of either — `rand & 0x1FF`, so a pig lands a beat before
 * or after the pig beside it rather than the whole squad touching down at
 * once. Each pig rolls its own. */
export const DROP_SPREAD = fromExeY(0x200)

/**
 * Which of the exe's two lifts a pig that drops in as the level opens gets.
 * Who gets which is the loader's business (lib/game/muster.ts); this is only
 * the height each one means.
 */
export enum DropLift {
  /** The loader's closing pass (0x4a6704): a pig on one of the PLAYER's
   * flagged markers, in a game of one player. `DROP_HEIGHT`. */
  Pass = 'pass',
  /** The pig constructor's arm (0x466FE4): a pig on one of the COMPUTER's
   * flagged markers, and every pig of the players' sides in a game of two to
   * four players.
   * `BUILT_DROP_HEIGHT`. */
  Built = 'built'
}

/** The height a lift starts a pig at, before its own spread. */
export const liftHeight = (lift: DropLift): number =>
  lift === DropLift.Pass ? DROP_HEIGHT : BUILT_DROP_HEIGHT

/**
 * The canopy's terminal velocity and the time constant it approaches it
 * over: the world's third force generator, `(50 - v)/51` a frame
 * (`[world+0x18]`, exe 0x414f50), which `StartParachuting` swaps in for the
 * `(320 - v)/32` a free fall gets.
 *
 * A speed, so it goes through `fromExeSpeed` alone — the same reading
 * `TERMINAL_FALL` takes.
 */
export const CHUTE_TERMINAL = fromExeSpeed(50)
export const CHUTE_TAU = 51 * FRAME_SECONDS

/** A pig on its way down. Game space, Y-down: `y` is the FEET, as
 * `LocomotionState.y` is, and smaller means higher. */
export interface DropState {
  y: number
  /** Downward speed, units a second. `StartParachuting` zeroes it. */
  vy: number
  /** Still under the canopy. False once the player has cut it — see `cut`. */
  chute: boolean
  landed: boolean
}

/**
 * A drop of a pig built with its soles at `builtY` — its marker, on the ground
 * or on whatever the marker stands on — from the height `lift` means over it.
 * `roll` is the exe's `rand & 0x1FF` as a fraction — passed in rather than
 * taken, so a spec can drop a whole squad from one height and the scene can
 * stagger it.
 */
export function createDrop(builtY: number, roll: number, lift: DropLift): DropState {
  return { y: builtY - liftHeight(lift) - roll * DROP_SPREAD, vy: 0, chute: true, landed: false }
}

/**
 * How far above where it waited a pig that comes in from OFF THE FIELD
 * starts: the arrival 0x467820 lifts it `y + 0xA00` (0x46789E..0x4678C9),
 * exactly 2560 with no roll (`parachute/drop-heights.md` § The arrival).
 * Through `fromExeY` for the reason `DROP_HEIGHT` is. The arrival cuts the sum
 * to 16 bits (0x4678AA), which, as for `BUILT_DROP_HEIGHT`, no shipped marker
 * comes near.
 */
export const ARRIVAL_HEIGHT = fromExeY(0xa00)

/** An off-field pig's descent onto ground at `groundY`: from `ARRIVAL_HEIGHT`,
 * every arrival from the same height. */
export function createArrival(groundY: number): DropState {
  return { y: groundY - ARRIVAL_HEIGHT, vy: 0, chute: true, landed: false }
}

/**
 * Cut the canopy away and fall the rest.
 *
 * The original's own impatience button: 0x4678f0 puts the FALLING force back
 * on the body, takes the parachute one off, empties the held-model slot and
 * plays the flying clip — and the two sites that call it (0x490c20 and
 * 0x491160, one per intro camera) walk the whole pig list, so one press
 * drops the squad together rather than one pig at a time. It does NOT clear
 * the parachuting flag, so the touchdown is still the parachute's.
 *
 * The press is bit 0x20 of the input word, FIRE // SELECT, fresh: in
 * `[+0x440]` and not in last pass's `[+0x448]` (`parachute/cut-inputs.md`).
 */
export function cutChute(drop: DropState): void {
  drop.chute = false
}

/**
 * One frame of falling. The integrator is the one `locomotion.fly` uses —
 * the force toward the terminal velocity, plus the engine's own `v -= v/128`
 * drag — with the parachute's constants while the canopy is up and the
 * fall's own once it is cut. Swapping the constants IS what the exe does:
 * the two are force generators on the same body, and starting or cutting a
 * chute adds one and removes the other.
 */
export function fallDrop(drop: DropState, delta: number): void {
  const terminal = drop.chute ? CHUTE_TERMINAL : TERMINAL_FALL
  const tau = drop.chute ? CHUTE_TAU : FALL_TAU
  drop.vy += ((terminal - drop.vy) / tau - drop.vy / DRAG_TAU) * delta
  drop.y += drop.vy * delta
}

/** Down, with the feet at `y`. Meeting the floor is the whole of the landing —
 * there is no bounce to ride out, because the exe's own handler turns
 * parachuting off and puts the pig down where it met it. */
export function landDrop(drop: DropState, y: number): void {
  drop.y = y
  drop.vy = 0
  drop.landed = true
}

/** One frame of a descent onto a floor at `floorY` — a crate's
 * (lib/game/airDrop.ts). A pig's has more than a floor to meet
 * (lib/game/canopyLanding.ts). */
export function updateDrop(drop: DropState, floorY: number, delta: number): void {
  if (drop.landed) return
  fallDrop(drop, delta)
  if (drop.y >= floorY) landDrop(drop, floorY)
}
