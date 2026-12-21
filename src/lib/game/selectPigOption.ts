// FIELD CONDITIONS' row 5, SELECT PIG: the byte the custom game keeps for it,
// and what the battle makes of it (`frontend/custom-level-options.md` in the
// disasm repo). The row is stepped on FIELD CONDITIONS, record 17, beside
// MULTI-PLAYER SELECT LEVEL's LEVEL SETUP (lib/game/fieldConditions.ts), and
// its first-time value is OFF (0x41AAC1, in 0x41AA70).
//
// Pure.

import type { Game } from './game'

/** The row's byte, `[0x52077E]`: two states, drawn as fetext 306 OFF and
 * 307 ON (0x429BDF; the step's count, 0x42BA07..0x42BA48). */
export enum SelectPigRow {
  Off = 0,
  On = 1
}

/**
 * Whether the battle plays under the option — `[game+0x321]`. The game
 * record's constructor zeroes it (0x48F050), and only the battle setup's arm
 * for more than one side copies the row into it (`[0x5206F0] > 1`,
 * 0x430862..0x430869; the copy 0x43093A..0x430943), so a game of one player,
 * the campaign's, never has it whatever the row says.
 */
export const selectPigInBattle = (row: SelectPigRow, players: Game['playerCount']): boolean =>
  players > 1 && row !== SelectPigRow.Off
