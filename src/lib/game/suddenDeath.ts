// SUDDEN DEATH, FIELD CONDITIONS' row 4: the round it strikes at, and what it
// does then.
//
// `[exe]` `turns/sudden-death.md` and `frontend/custom-level-options.md` (the
// disasm repo). In a game of more than one side the battle's setup turns the
// row into a round, 10, 20 or 30, kept in `[game+0x418]` with `[game+0x414]`
// set (0x430904..0x430933). At the first turn of that round every pig of every
// side with any health left drops to one point, once (0x497329..0x497344,
// 0x496CD0, 0x499270). A death-match pig that comes back from then on comes
// back on one point too (lib/game/deathMatch.ts, `respawnHealth`).
//
// Pure.

import type { Game } from './game'

/** SUDDEN DEATH's round, 10, 20 or 30, or null for OFF: `[game+0x418]` with
 * `[game+0x414]` = 1. */
export type SuddenDeath = number | null

/** OFF: where the game record's constructor leaves it (`[game+0x414]` = 0,
 * 0x48F13F). */
export const SUDDEN_DEATH_OFF: SuddenDeath = null

/** The row's rounds by state, `{−1, 10, 20, 30}[byte 0x52077D]` (the stack
 * table 0x430910..0x430924, its −1 OFF). */
export const SUDDEN_DEATH_ROUNDS: readonly SuddenDeath[] = [SUDDEN_DEATH_OFF, 10, 20, 30]

/** One point, 0x80, what SUDDEN DEATH leaves a pig on. */
export const ONE_POINT = 1

/**
 * What a battle plays under: the row's round in a game of more than one
 * side, and OFF in a game of one, whose setup returns before the row is read
 * (`[0x5206F0] > 1`, 0x430862..0x430869).
 */
export const suddenDeathFor = (row: number, players: Game['playerCount']): SuddenDeath => {
  if (players <= 1) return SUDDEN_DEATH_OFF
  const round = SUDDEN_DEATH_ROUNDS[row]
  if (round !== undefined) return round
  console.warn(`SUDDEN DEATH has no state ${row}; it plays OFF`)
  return SUDDEN_DEATH_OFF
}

/** Whether a round's first turn is SUDDEN DEATH's: the round `[game+0x410]`
 * equal to `[game+0x418]` with `[game+0x414]` set (0x497329..0x497340). An
 * equality, so it holds once. */
export const strikesAt = (round: number, suddenDeath: SuddenDeath): boolean =>
  suddenDeath !== null && round === suddenDeath

/**
 * **SUDDEN DEATH STRIKES**: every pig of every side whose health is above
 * nothing is put on one point (0x496CD0 over the sides, 0x499270 over each
 * side's pigs, 0x49927F..0x499286). Nothing tests where it stands or who plays
 * it, and its ceiling is not touched.
 */
export const strikeSuddenDeath = (game: Pick<Game, 'players'>): void => {
  for (const player of game.players) {
    for (const pig of player.pigs) if (pig.health > 0) pig.health = ONE_POINT
  }
}
