// What the battle's setup takes from FIELD CONDITIONS as a battle opens.
//
// `[exe]` `frontend/custom-level-options.md` § What the battle does with each
// (the disasm repo): 0x430780 writes HEALTH's factor in every battle
// (0x47E298); the setup 0x4307B0 reads SUDDEN DEATH, SELECT PIG and TURN TIME
// only in its arm for more than one side (`[0x5206F0] > 1`, 0x430862..
// 0x430869), and a game of one takes the level's own turn. DEATHMATCH LIMIT is
// the score game's (lib/game/deathMatch.ts, `scoreGameFor`) and PIGS the
// fielding's (lib/game/multiPlayerFielding.ts, `pigsPerSide`).
//
// Pure: rows in, the battle's rules out.

import { FieldRow } from './fieldConditions'
import type { FieldStates } from './fieldConditions'
import type { Game } from './game'
import { healthFactorOf } from './health'
import type { HealthFactor, HealthRow } from './health'
import { selectPigInBattle } from './selectPigOption'
import type { SelectPigRow } from './selectPigOption'
import { suddenDeathFor } from './suddenDeath'
import type { SuddenDeath } from './suddenDeath'
import { battleTurnSeconds } from './turns'

/** The rules a battle plays under, off the rows. */
export interface BattleSetup {
  /** The turn's length in seconds (lib/game/turns.ts). */
  turnSeconds: Game['turnSeconds']
  /** `[0x4D1008]` (lib/game/health.ts). */
  health: HealthFactor
  /** `[game+0x418]` with `[game+0x414]` (lib/game/suddenDeath.ts). */
  suddenDeath: SuddenDeath
  /** `[game+0x321]` (lib/game/selectPigOption.ts). */
  selectPig: Game['selectPig']
}

/** The rules a battle on `map` for `players` takes from the rows `states`. */
export const battleSetup = (states: FieldStates, players: Game['playerCount'], map: string): BattleSetup => ({
  turnSeconds: battleTurnSeconds(map, players, states[FieldRow.TurnTime]),
  health: healthFactorOf(states[FieldRow.Health] as HealthRow),
  suddenDeath: suddenDeathFor(states[FieldRow.SuddenDeath], players),
  selectPig: selectPigInBattle(states[FieldRow.SelectPig] as SelectPigRow, players)
})
