// THE SCORE GAME — a DEATH MATCH: its target score, the end it brings, the
// health a pig comes back with, and the sergeant's win or lose value on score.
//
// Read in `damage/respawn.md` § When it runs, `turns/notes.md` § The game ends
// at the handover, `frontend/custom-level-options.md` row 2 and
// `turns/win-or-lose.md` (the disasm repo). What the player sees:
//
// - a game of two players or more, started from MULTI-PLAYER SELECT LEVEL's
//   DEATH MATCH item, is the score game; a game of one never is;
// - it ends at the handover once any side's score has reached the target,
//   which FIELD CONDITIONS' DEATHMATCH LIMIT row picks: 3 to 10, or 20;
// - a pig that dies comes back with full health — or one point, once SUDDEN
//   DEATH's round has come;
// - the sergeant counts a side ahead on score as winning, behind as losing.
//
// The score itself is the scoreboard's (lib/game/scoreboard.ts, 0x499240), the
// comeback lib/game/respawn.ts. Pure.

import type { ClassRecord } from './classRecords'
import type { Game } from './game'
import { maxHealthFor } from './health'

/** DEATHMATCH LIMIT's targets by row, `{3, 4, 5, 6, 7, 8, 9, 10, 20}[byte
 * 0x5207B3]` into `[game+0x33E]` (0x43095A..0x4309A6: the stack table, its
 * eighth `ecx` = 10 from 0x430874 and its ninth `edi` = 0x14 from 0x43090B). */
export const DEATH_MATCH_LIMITS: readonly number[] = [3, 4, 5, 6, 7, 8, 9, 10, 20]

/** A row of DEATHMATCH LIMIT, 0..8. */
export type DeathMatchRow = number

/**
 * The row FIELD CONDITIONS starts on: the frontend's reset writes 2 into
 * 0x5207B3 (0x41AA70..0x41AA7D), a target of 5. The screen that moves it is
 * not built (senyaak/pigs-of-worldwar#695), so every death match plays to it.
 */
export const DEFAULT_DEATH_MATCH_ROW: DeathMatchRow = 2

/** The target score a row of DEATHMATCH LIMIT sets (`DEATH_MATCH_LIMITS`). */
export const deathMatchTarget = (row: DeathMatchRow): number => {
  const target = DEATH_MATCH_LIMITS[row]
  if (target !== undefined) return target
  console.warn(`DEATHMATCH LIMIT has no row ${row}; the default row stands`)
  return DEATH_MATCH_LIMITS[DEFAULT_DEATH_MATCH_ROW]
}

/** The score game as the battle keeps it: `[game+0x33D]` set, and its target
 * `[game+0x33E]`. */
export interface ScoreGame {
  target: number
}

/**
 * Whether a battle is the score game, and to what target. The battle's setup
 * 0x4307B0 returns at once for one player (`[0x5206F0] <= 1`, 0x430862 →
 * 0x4309DE); with more it sets `[game+0x33D]` when the death match `[0x5207A9]`
 * is (0x43094A..0x430953), which MULTI-PLAYER SELECT LEVEL's fourth item stores
 * (0x4282BC), and the target from the row (0x43095A..0x4309A6).
 */
export const scoreGameFor = (
  players: Game['playerCount'],
  deathMatch: boolean,
  row: DeathMatchRow = DEFAULT_DEATH_MATCH_ROW
): ScoreGame | null => (players > 1 && deathMatch ? { target: deathMatchTarget(row) } : null)

/** Where 0x4966A0 starts the best score from: 0xFFFFC180, −16000
 * (0x496709). */
const BEST_FROM = -16000

/**
 * **THE SCORE GAME'S END**, the whole of 0x4966A0's answer with `[game+0x33D]`
 * set: 1 when the best of the sides' scores `[side+0x100]` has reached the
 * target `[game+0x33E]`, equal or past, and 0 otherwise
 * (0x4966EA..0x49672C). The sides left standing are never asked: in the score
 * game nobody's side runs out (`turns/notes.md` § The game ends at the
 * handover). A target of 0xFFFF would never end it (0x4966FA → 0x496785,
 * answering 0); no row gives one.
 */
export const targetReached = (scores: readonly number[], target: ScoreGame['target']): boolean =>
  scores.reduce((best, score) => Math.max(best, score), BEST_FROM) >= target

/** SUDDEN DEATH's round, 10, 20 or 30, or null for OFF: FIELD CONDITIONS' row
 * 4 into `[game+0x418]` with `[game+0x414]` = 1 (0x430904..0x430933,
 * `turns/sudden-death.md`). */
export type SuddenDeath = number | null

/**
 * The row's value every battle plays with: OFF. The screen that sets it is not
 * built (senyaak/pigs-of-worldwar#695), and OFF is where the game record's
 * constructor leaves it (`[game+0x414]` = 0, 0x48F13F).
 */
export const SUDDEN_DEATH_OFF: SuddenDeath = null

/** One point, 0x80, what SUDDEN DEATH leaves a pig on. */
export const ONE_POINT = 1

/**
 * The health a pig comes back on: its record's full health, as the constructor
 * gives it (0x4672D7, the same `record hp × [0x4D1008] / 2` as 0x466A6F..
 * 0x466AAB), or one point when SUDDEN DEATH is on and its round has come:
 * `[game+0x410] >= [game+0x418]` and `[game+0x414] == 1` (0x46731D..0x46732A).
 * The round is `[game+0x410]`, the handovers over the sides
 * (`roundOf`).
 */
export const respawnHealth = (record: ClassRecord, round: number, suddenDeath: SuddenDeath): number =>
  suddenDeath !== null && round >= suddenDeath ? ONE_POINT : maxHealthFor(record)

/** `[game+0x410]`: the handovers `[game+0x40C]` over the sides `[game+0x344]`,
 * written by `NextTurn` at each turn's top (0x48F81B..0x48F82A). */
export const roundOf = (handovers: Game['handovers'], sides: number): number => Math.floor(handovers / sides)

/** What the win or lose value weighs of a side: its score `[side+0x100]` and
 * its health, 0x4991A0's sum over its pigs not off the field. */
export interface SideWeight {
  score: number
  health: number
}

/** Graded against the most of the others: 2 level, 1 above, 0 below. */
const gradeHigh = (own: number, most: number): number => (own === most ? 2 : own > most ? 1 : 0)
/** …and against the least: 2 level, 1 below, 0 above. */
const gradeLow = (own: number, least: number): number => (own === least ? 2 : own < least ? 1 : 0)

/**
 * **THE WIN OR LOSE VALUE IN THE SCORE GAME**, 0x498620's arm at 0x4986E7
 * (`turns/win-or-lose.md`): the acting side's score against the most of the
 * others' (from −16000) and the least (from 16000).
 *
 * - Level with neither end: 1 above every other, −1 below every other, else 0
 *   (0x498779..0x4987AD).
 * - Level with both: by health, as the survival arm grades it — 2 level with
 *   both ends, 1 the most, −1 the least, else 0 (0x498821..0x49885F).
 * - Level with the most only: 1 with strictly the most health, else 0
 *   (0x498843..0x49884D).
 * - Level with the least only: −1 with strictly the least health, else 0
 *   (0x498852..0x49885F).
 *
 * Health's most starts from −1 and its least from 1000000 (0x4987B2..
 * 0x49881B).
 */
export const scoreWinOrLose = (own: SideWeight, others: readonly SideWeight[]): number => {
  const scoreMost = others.reduce((most, side) => Math.max(most, side.score), -16000)
  const scoreLeast = others.reduce((least, side) => Math.min(least, side.score), 16000)
  const high = gradeHigh(own.score, scoreMost)
  const low = gradeLow(own.score, scoreLeast)
  if (high !== 2 && low !== 2) return high === 1 ? 1 : low === 1 ? -1 : 0
  const healthHigh = gradeHigh(own.health, others.reduce((most, side) => Math.max(most, side.health), -1))
  const healthLow = gradeLow(own.health, others.reduce((least, side) => Math.min(least, side.health), 1000000))
  if (high === 2 && low === 2) {
    if (healthHigh === 2 && healthLow === 2) return 2
    return healthHigh === 1 ? 1 : healthLow === 1 ? -1 : 0
  }
  if (high === 2) return healthHigh === 1 ? 1 : 0
  return healthLow === 1 ? -1 : 0
}
