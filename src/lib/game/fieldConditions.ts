// FIELD CONDITIONS, record 17: the six rows LEVEL SETUP shows beside MULTI-PLAYER
// SELECT LEVEL, their states, how they step and when they go back to their
// first-time values.
//
// `[exe]` `frontend/custom-level-options.md` (the disasm repo): each row is a
// byte with a count of states (the step's six-way table 0x42BAE8,
// 0x42BA07..0x42BA48), stepped with wrap (0x42BA4D..0x42BA6C); drawn as the
// label fetext `297 + row` and the value fetext `base + state`
// (0x429B64..0x429BF2, the table 0x429CA0). The first-time values are
// 0x41AA70's, which the front end runs only in its entry's modes 0 and 3
// (0x426EF6, 0x426F1A): the cold start (0x47DFEA) and the return from a DEMO
// MODE battle (0x47E817..0x47E82E), which never runs in the shipped exe
// (`frontend/watch-only-flag.md`). A skirmish or a quit comes back in mode 1
// or 2 and keeps them, so the rows stand for the whole run of the program;
// NEW GAME's SELECT TEAM puts HEALTH back on its own (0x42CE5A).
//
// What the battle makes of each row is the subject's own: PIGS
// lib/game/multiPlayerFielding.ts, TURN TIME lib/game/turns.ts, DEATHMATCH
// LIMIT lib/game/deathMatch.ts, HEALTH lib/game/health.ts, SUDDEN DEATH
// lib/game/suddenDeath.ts, SELECT PIG lib/game/selectPigOption.ts; the battle's
// setup that reads them together is lib/game/battleSetup.ts.
//
// Pure: states in, states out.

/** The rows, top to bottom, and the byte each keeps. */
export enum FieldRow {
  /** `[0x5207B2]`: −1, NORMAL, +1. */
  Pigs = 0,
  /** `[0x5207B1]`: 10, 20, 30, 45, 60, 99. */
  TurnTime = 1,
  /** `[0x5207B3]`: 3..10, 20. */
  DeathMatchLimit = 2,
  /** `[0x52077C]`: NORMAL, HALF, DOUBLE. */
  Health = 3,
  /** `[0x52077D]`: OFF, 10, 20, 30. */
  SuddenDeath = 4,
  /** `[0x52077E]`: OFF, ON. */
  SelectPig = 5
}

/** Record 17's row count, `[rec]` = 6 on entry (0x42D040). */
export const FIELD_ROW_COUNT = 6

/** Each row's state, in row order. */
export type FieldStates = readonly number[]

/** How many states each row steps through (0x42BA07..0x42BA48). */
export const FIELD_ROW_STATES: readonly number[] = [3, 6, 9, 3, 4, 2]

/** The first-time states: PIGS NORMAL, TURN TIME 45, DEATHMATCH LIMIT 5,
 * HEALTH NORMAL, SUDDEN DEATH OFF, SELECT PIG OFF (0x41AB02, 0x41AAFB,
 * 0x41AA7D, 0x41AAB7, 0x41AABC, 0x41AAC1). */
export const FIRST_FIELD_STATES: FieldStates = [1, 3, 2, 0, 0, 0]

/** fetext: a row's label is `297 + row` (`lea eax, [esi+0x129]`, 0x429B64). */
export const FIELD_LABEL_TEXT = 297

/** fetext: each row's first value; the state is added to it (0x429B99..0x429BE6). */
export const FIELD_VALUE_TEXT: readonly number[] = [314, 308, 321, 303, 317, 306]

/** Row `row` stepped by `by` with wrap: −1 from 0 to the count − 1, the count
 * to 0 (0x42BA4D..0x42BA6C). */
export function stepField(states: FieldStates, row: number, by: 1 | -1): FieldStates {
  if (row < 0 || row >= FIELD_ROW_COUNT) return states
  const count = FIELD_ROW_STATES[row]
  return states.map((state, at) => (at === row ? (state + by + count) % count : state))
}

/** SELECT TEAM entered, the campaign's NEW GAME: HEALTH back to NORMAL and
 * the other rows as they stand (0x42CE5A). LOAD GAME passes no writer of the
 * byte, so a loaded campaign plays at whatever HEALTH stands: an exe defect,
 * `docs/facts/exe-fixes.md`. */
export const newGameFields = (states: FieldStates): FieldStates =>
  states.map((state, row) => (row === FieldRow.Health ? 0 : state))
