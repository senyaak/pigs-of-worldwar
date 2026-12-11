// THE PRYING PIGS SHOW — what a one-player team named PRYING PIGS gets from
// START in place of the next mission: every film in a row, and back to the
// squad (`pigmap/films.md` § 3, 0x4821C0).
//
// Every rule here is the exe's:
//
// - **The flag is the name, compared on the squad's entry.** The team-name
//   compare 0x42B1F0, run whenever the PLAYER screen is entered (0x42CEAD),
//   tests fetext 751, PRYING PIGS, after NAUGHTY PIGS and MARDY PIGS
//   (`push 0x2EF` at 0x42B305): a match raises `[0x5207AA]` (0x42B346), and
//   with more than one side in play the compare's tail lowers it again
//   (0x42B362..0x42B36B). A name that does not match leaves it as it was:
//   nothing in the compare clears it otherwise.
// - **The main menu lowers it** (its enter action, 0x42CE48), as do the
//   frontend's resets (0x41AA63 at start-up, 0x41AAE6 on the frontend's
//   modes 0 and 3).
// - **Its one reader is the host, after a between-missions visit to the
//   frontend** (0x47E88B): raised, the show plays and the frontend opens again
//   in mode 1, the squad (0x47E894..0x47E89B), in place of the mission. The
//   frontend's first visit of a launch returns along the cold path
//   (0x47E009..0x47E0F7), which does not test it: a launch's first mission
//   always starts.
// - **The show** plays `fmv 01` and `fmv 02` (nothing) whatever happens
//   (0x4821C6, 0x4821D3), clears the skip-the-rest flag `[0x520848]`
//   (0x4821DB), and then walks the table of the films after a win, `fmv 03`
//   … `fmv 09` (0x4D18D0..0x4D18EC), each only while that flag is clear
//   (0x4821E7..0x482204). ESC raises it (0x47EB5D..0x47EB62), so ESC during
//   `fmv 03` or later ends the show after the film on the screen; ESC during
//   `fmv 01` is wiped before it is ever tested. Nothing in the show lowers
//   `[0x5207AA]`, so each START from the squad it lands on plays it again.
//
// Pure: a flag and what happened in; a flag, a decision, the next film out.

import { AFTER_WIN } from './films'
import { Film } from './filmNames'
import type { SaveGame } from './save'

/** fetext 751, PRYING PIGS — the third name 0x42B1F0 compares the team's
 * with (`push 0x2EF` at 0x42B305). */
export const PRYING_PIGS_TEXT = 751

/** `[0x5207AA]`: raised, START plays the show instead of the mission. */
export type PryingFlag = boolean

/** The flag as the exe starts a launch: lowered by the frontend's reset
 * (0x41AA63). */
export const PRYING_FLAG_AT_START: PryingFlag = false

/** What moves the flag. */
export enum PryingEvent {
  /** The team-name compare ran (0x42B1F0): the squad was entered. */
  Compare = 'compare',
  /** The main menu was entered (0x42CE48). */
  MainMenu = 'mainMenu'
}

/** How many teams are in play, `[0x51C568]`: one in every one-player game
 * (0x426FA4, 0x42CE2E). */
export type SideCount = number

/** The sides of a campaign: its one team. */
export const CAMPAIGN_SIDES: SideCount = 1

/** One thing that moves the flag. */
export type PryingChange =
  | { kind: PryingEvent.Compare; team: SaveGame['name']; prying: SaveGame['name']; sides: SideCount }
  | { kind: PryingEvent.MainMenu }

/** The flag after `change`. The compare is a plain `strcmp` of the name
 * against the fetext string — exact letters and the one space; an empty
 * string, the words not yet read, matches nothing. */
export function pryingFlag(flag: PryingFlag, change: PryingChange): PryingFlag {
  if (change.kind === PryingEvent.MainMenu) return false
  let raised = flag
  if (change.prying !== '' && change.team === change.prying) raised = true
  // `cmp byte [0x51C568], 1; jbe` — more than one side lowers it, a match
  // or not (0x42B362..0x42B36B).
  if (change.sides > 1) raised = false
  return raised
}

/** Which visit to the frontend is open: the launch's first, before any
 * battle, or one the host makes after a battle (0x47E82E). */
export enum FrontendVisit {
  Cold = 'cold',
  BetweenMissions = 'betweenMissions'
}

/** Whether the frontend's exit to a mission plays the show instead: only
 * after a between-missions visit, and only with the flag raised (0x47E88B;
 * the cold return 0x47E009..0x47E0F7 does not test it). */
export function showInsteadOfMission(flag: PryingFlag, visit: FrontendVisit): boolean {
  return flag && visit === FrontendVisit.BetweenMissions
}

/** The show's films, in order: `fmv 01`, `fmv 02` (0x4821C1..0x4821D3), then
 * the table 0x4D18D0 to its end 0x4D18EC, `fmv 03` … `fmv 09`. */
export const SHOW: readonly Film[] = [Film.Fmv01, Film.Fmv02, ...AFTER_WIN]

/** An index into `SHOW`. */
export type ShowIndex = number

/** How many films play before the skip-the-rest flag is cleared and then
 * tested: `fmv 01` and `fmv 02` (cleared at 0x4821DB). */
export const SHOW_UNTESTED = 2

/** Where the show stands once a film has ended: the next film, or null when
 * the show is over; and the skip-the-rest flag going on. */
export interface ShowNext {
  next: ShowIndex | null
  skip: boolean
}

/** After film `done` ended with the skip-the-rest flag `skip`: the flag is
 * wiped once `fmv 02` is over (0x4821DB), and tested before each film of the
 * table (0x4821E7..0x4821EE) — raised, the show ends (0x482206). */
export function afterShowFilm(done: ShowIndex, skip: boolean): ShowNext {
  const flag = done === SHOW_UNTESTED - 1 ? false : skip
  const next = done + 1
  if (next >= SHOW.length) return { next: null, skip: flag }
  if (next >= SHOW_UNTESTED && flag) return { next: null, skip: flag }
  return { next, skip: flag }
}
