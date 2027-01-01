// MODE 4'S ROW: which of the weapon-in-hand camera's two rows is in force,
// and so which one a ridden 16 GUIDED MISSILE is watched from.
//
// Read in `weapons/fire/weapon-in-hand-stamp.md` (the disasm repo): one
// routine, 0x49F6F0, writes mode 4's row, and it has two answers — the BLADE
// row, 1500 out under an 800 ceiling (19.7° above level), and the THROWN row,
// 3500 under 692 (29.2°). The missile's fire arm hands the camera the missile
// in mode 4 and stamps nothing (0x47ABF3), so the ride reads whichever row the
// turn last left. In both the camera aims at the missile itself: the thrown
// branch's 1536 look-ahead is computed and thrown away in the PC build
// (0x4A230C; both branches load the subject's own x, y and z, 0x4A2281,
// 0x4A2311..0x4A2366). What the player sees:
//
// - every turn starts on the blade row (`Game::NextTurn`, 0x48FB2E);
// - taking a blade in hand stamps the blade row, taking a thrown weapon, a
//   mine, a charge or the jetpack the thrown row; a gun, 16 itself and the
//   targeting skills stamp nothing;
// - putting a drawn skill away stamps the blade row — and a player's change
//   of weapon always puts the old one away first, because opening the skill
//   menu does (0x492A6E); a computer pig's change does not (0x49064F);
// - so a player's missile is ridden from the blade row, and a computer pig's
//   from the thrown row when it drew a thrown weapon earlier in the turn.
//
// Pure: a row in, a row out. The battle keeps the row and the scene rides it
// (three/battle/watch.ts, three/chase.ts).

import { TakenArm, putAwayStamps, takenArm } from './inHandSwitch'
import type { Skill } from './inHandSwitch'
import { BLADE_REST, THROWN_REST } from './targetView'
import type { RestingView } from './targetView'

/** Mode 4's two rows, by what stamps them: `[cam+0x94]` 0 and 1. */
export enum HandRow {
  Blade = 'blade',
  Thrown = 'thrown'
}

/** The row the camera is built with (`[cam+0x94]` = −1 then stamped 0,
 * 0x49EAE5, 0x49EAEB) and every turn starts on (0x48FB2E). */
export const TURN_ROW = HandRow.Blade

/**
 * A skill TAKEN IN HAND — 0x493BB0 with 1 (lib/game/inHandSwitch.ts): the
 * blade arm stamps the blade row, the thrown arm the thrown row; the guns, 16
 * among them, 62, 64 and the targeting skills stamp nothing.
 */
export function drawnRow(skill: Skill | null, row: HandRow): HandRow {
  if (skill === null) return row
  const arm = takenArm(skill)
  if (arm === TakenArm.Blade) return HandRow.Blade
  if (arm === TakenArm.Thrown) return HandRow.Thrown
  return row
}

/**
 * A drawn skill PUT AWAY — 0x493BB0 with 0 (lib/game/inHandSwitch.ts): every
 * skill but 62 and the ones out of the switch stamps the blade row. An empty
 * hand puts nothing away (0x493BBC).
 */
export function putAwayRow(skill: Skill | null, row: HandRow): HandRow {
  if (skill === null || !putAwayStamps(skill)) return row
  return HandRow.Blade
}

/**
 * The skill in the acting pig's hand changed from `was` to `now`.
 *
 * A PLAYER changes skill only through the menu, and opening the menu puts
 * the skill in hand away first (`0x493BB0(0)` at 0x492A6E); the choice then
 * takes the new one out (`0x493BB0(1)`, 0x49339E). The COMPUTER holsters the
 * old one itself, `Pig::ReadyWeapon(0)` and `[game+0x45C]` = 0 (0x49064F,
 * 0x490654), which is no put-away, and only takes the new one out
 * (0x49067D). So grenade → 16 leaves the blade row for a player and the
 * thrown row for the computer.
 */
export function switchedRow(
  was: Skill | null,
  now: Skill | null,
  computer: boolean,
  row: HandRow
): HandRow {
  return drawnRow(now, computer ? row : putAwayRow(was, row))
}

/**
 * A skill FIRED, and what that does to the row before 16 could be chosen.
 *
 * 56 SHOCKWAVE stamps the thrown row (0x493F66, the fire routine's arm for
 * it alone). A mine or a charge keeps the turn and stamps the blade row at its
 * end, the next mine still in the hand or not: 37 and 38 through their wait
 * (`[game+0x516]`, 0x494614); 35 and 36 at the clip's end with the press
 * flag still up (0x494773) or through the same wait — the second mine of a
 * turn, or under four seconds left (0x4942F6..0x494313).
 *
 * The one lay that would keep the thrown row is a pig's first of a turn with
 * its lay count `[pig+0x181]` already at 2 (0x47B374). The end-of-turn pass
 * zeroes that count on every pig it visits, hurt or not (0x4976E0 calls
 * 0x467EC0 for every pig not in state 1 or 8, 0x497701..0x497713; the zero
 * is at 0x467ED2, before any test), and the remake runs that pass at every
 * turn's end (lib/game/battle/turnEnd.ts), so here the count is never 2 at
 * a first lay and every lay stamps the blade row. The exe's one way round
 * the pass — a turn ended through the 0x518 arm outside mode 13, straight to
 * `NextTurn` (0x494681..0x494693) — is open in the note.
 */
export function firedRow(skill: Skill | null, row: HandRow): HandRow {
  if (skill === 56) return HandRow.Thrown
  if (skill !== null && skill >= 35 && skill <= 38) return HandRow.Blade
  return row
}

/**
 * The row a jetpack's pilot is HANDED BACK on, its turn kept — a let-go pilot
 * down, a doused one ashore. The press flag `[game+0x45D]` that 50's press
 * raised is still up at every such handback (`turns/press-flag.md` § The
 * jetpack's pilot), so 0x494729's arm stamps the blade row (`0x49F6F0(0)`,
 * 0x49476C..0x494773; `weapons/fire/weapon-in-hand-stamp.md` § question 6,
 * the 50 JETPACK case). A 16 chosen after that is ridden from it: a player's
 * menu puts 50 away first (blade again) and a computer's skips the put-away,
 * but 16 stamps nothing either way.
 */
export const HANDBACK_ROW = HandRow.Blade

/** The two rows themselves, as `0x49F6F0` writes them into 0x4D9540: the
 * distance the spring holds (column 0) and the elevation ceiling (column 1)
 * — the same numbers the targeting view opens from (lib/game/targetView.ts). */
export const HAND_ROWS: Record<HandRow, RestingView> = {
  [HandRow.Blade]: BLADE_REST,
  [HandRow.Thrown]: THROWN_REST
}

/** A column-1 ceiling as an angle above level: 0x400 is level, a smaller
 * column a higher camera (0x4A0908..0x4A0942). Radians. */
export const elevationOfColumn = (column: number): number => ((0x400 - column) / 4096) * 2 * Math.PI
