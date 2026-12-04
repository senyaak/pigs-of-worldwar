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

import { BLADE_REST, THROWN_REST } from './targetView'
import type { RestingView } from './targetView'
import type { Pig } from './game'

/** Mode 4's two rows, by what stamps them: `[cam+0x94]` 0 and 1. */
export enum HandRow {
  Blade = 'blade',
  Thrown = 'thrown'
}

/** A skill in hand, or none. */
type Skill = Pig['holding']

/** The row the camera is built with (`[cam+0x94]` = −1 then stamped 0,
 * 0x49EAE5, 0x49EAEB) and every turn starts on (0x48FB2E). */
export const TURN_ROW = HandRow.Blade

/**
 * Skills whose record +0x08 is 0 (0x4D7300 + skill·80 + 8): 0x493BB0 returns
 * at 0x493BD0 for them, so neither taking them in hand nor putting them away
 * touches the row — 53 MEDIC, 55 HIDE, 56 SHOCKWAVE, the two doors, 63 MAP
 * VIEW and 66 SURRENDER (its byte at 0x4D87A8).
 */
const OUT_OF_THE_SWITCH = new Set([53, 55, 56, 60, 61, 63, 66])

/**
 * A skill TAKEN IN HAND — 0x493BB0 with 1, its switch at 0x493C0A. The
 * blades and 51, 52, 54 take the arm 0x493C25, `0x49F6F0(0)`; 14, 19..33 and
 * 35..50 the arm 0x493C82, `0x49F6F0(1)` (0x493C89), and so does any skill
 * past 64 the byte map does not cover (`ja` at 0x493C14), 65 SKIP TURN. The
 * guns, 16 among them, 62 and 64 take 0x493C9D, which stamps nothing; 34 and
 * 57..59 take camera mode 9 instead (0x493C29), which stamps nothing either.
 */
export function drawnRow(skill: Skill, row: HandRow): HandRow {
  if (skill === null || OUT_OF_THE_SWITCH.has(skill)) return row
  if ((skill >= 1 && skill <= 5) || skill === 51 || skill === 52 || skill === 54) return HandRow.Blade
  if (skill === 14 || (skill >= 19 && skill <= 33) || (skill >= 35 && skill <= 50) || skill > 64) return HandRow.Thrown
  return row
}

/**
 * A drawn skill PUT AWAY — 0x493BB0 with 0, from 0x493CD3. Every skill but
 * 62 stamps the blade row: 34 and 57..59 at 0x493D0F, everything else at
 * 0x493D2A; 62 goes straight to the tail (0x493D3D). An empty hand puts
 * nothing away (0x493BBC).
 *
 * The put-away leaves the row alone while a fire is pending (the press flag
 * `[game+0x45D]`, 0x493CF6 / 0x493D18). The remake's change of skill comes
 * from the menu or the computer's hand, neither of which runs between a
 * press and the hands being emptied, so that arm is not modelled.
 */
export function putAwayRow(skill: Skill, row: HandRow): HandRow {
  if (skill === null || OUT_OF_THE_SWITCH.has(skill) || skill === 62) return row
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
  was: Skill,
  now: Skill,
  computer: boolean,
  row: HandRow
): HandRow {
  return drawnRow(now, computer ? row : putAwayRow(was, row))
}

/**
 * A skill FIRED, and what that does to the row before 16 could be chosen.
 *
 * 56 SHOCKWAVE stamps the thrown row (0x493F66, the fire routine's arm for
 * it alone). A mine or a charge keeps the turn and empties the hands, and
 * stamps the blade row on the way: 37 and 38 through their wait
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
export function firedRow(skill: Skill, row: HandRow): HandRow {
  if (skill === 56) return HandRow.Thrown
  if (skill !== null && skill >= 35 && skill <= 38) return HandRow.Blade
  return row
}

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
