// CUSTOM LEVEL OPTIONS, record 46: the eight rows a custom generated level is
// made from, and the parameters the launch takes out of them.
//
// `[exe]` `frontend/custom-generated-level.md`: each row is a state with a
// count of values (the step's eight-way table 0x42BAC8, 0x42B97D..0x42B9C2),
// stepped with wrap (0x42B9CF..0x42B9E4); the launch's 0x41A7D0 (read whole to
// 0x41A8A7) turns the states into the generated level's parameters through its
// stack tables (0x41A7D9..0x41A81F), THEME and PICK-UPS being the parameters
// themselves. The defaults are the cold start's (0x41A9DF..0x41AA01, 0x41AB1B,
// 0x41AAB1).
//
// Pure: states in, states or parameters out.

import type { CrtRand } from './crtRand'
import type { GroundSet, LevelParameters } from './levelCode'
import { tenth } from './levelCode'

/** The rows, top to bottom; GENERATE is the ninth (row 8). */
export enum CustomRow {
  Landmass = 0,
  Theme = 1,
  Mines = 2,
  Height = 3,
  Vehicles = 4,
  Mirrored = 5,
  Sky = 6,
  PickUps = 7
}

/** The eight rows with a value. */
export const VALUE_ROWS = 8
/** Record 46's count, `[rec]` = 9 on entry (0x42D2D6): the eight and GENERATE. */
export const CUSTOM_ROW_COUNT = 9
/** GENERATE's row (0x42CAB5). */
export const GENERATE_ROW = 8

/** Each row's state, `[0x4C1F68]`, `[0x520748]`, `[0x4C1F6C]`, `[0x4C1F70]`,
 * `[0x4C1F74]`, `[0x51ABB4]`, `[0x51ABB8]`, `[0x52076C]`, in row order. */
export type CustomStates = readonly number[]

/** How many values each row steps through (0x42B97D..0x42B9C2). */
export const ROW_STATES: readonly number[] = [3, 6, 3, 3, 3, 2, 4, 3]

/** The cold start's states: SOME land, SNOWY, SOME mines, HIGH, SOME vehicles,
 * OFF, SUNNY, SOME pick-ups (0x41A9DF, 0x41AB1B, 0x41A9E5, 0x41A9EB, 0x41A9F5,
 * 0x41A9FB, 0x41AA01, 0x41AAB1). */
export const DEFAULT_STATES: CustomStates = [0, 0, 1, 2, 1, 0, 0, 1]

/** fetext: a row's label is `276 + row` (0x429A00..0x429A1D), GENERATE 154
 * (`[rec+8]`, 0x4299E8), the screen's title 153 (`frontend/menus.js`). */
export const LABEL_TEXT = 276
export const GENERATE_TEXT = 154
export const CUSTOM_TITLE = 153

/** fetext: each row's first value; the state is added to it (0x429A56..0x429AD9). */
export const VALUE_TEXT: readonly number[] = [290, 497, 287, 284, 287, 306, 293, 287]

/** Row `row` stepped by `by` with wrap: below 0 to the count − 1, at the count
 * to 0 (0x42B9CF..0x42B9E4). GENERATE has no state and stays (0x42B971..0x42B974). */
export function stepCustom(states: CustomStates, row: number, by: 1 | -1): CustomStates {
  if (row < 0 || row >= VALUE_ROWS) return states
  const count = ROW_STATES[row]
  return states.map((state, at) => (at === row ? (state + by + count) % count : state))
}

/** 0x41A7D0's stack tables, indexed by a row's state (0x41A7D9..0x41A81F). */
const WATER = [10, 5, 0]
const HEIGHT = [3, 6, 10]
const MINES = [0, 5, 10]
const LARGE = [0, 4, 10]

/**
 * The parameters 0x41A7D0 sets from the rows: the water, height, mines and
 * large objects through the tables, THEME the ground set, MIRRORED and SKY as
 * they stand (0x41A827..0x41A885); the hills `T / 2` drawn from wherever the
 * runtime's stream stands (0x41A83A..0x41A854).
 */
export function customParameters(states: CustomStates, stream: CrtRand): LevelParameters {
  const height = HEIGHT[states[CustomRow.Height]]
  const water = WATER[states[CustomRow.Landmass]]
  const hills = Math.trunc(tenth(stream) / 2)
  return {
    groundSet: states[CustomRow.Theme] as GroundSet,
    height,
    water,
    hills,
    mirrored: states[CustomRow.Mirrored] === 1,
    sky: states[CustomRow.Sky],
    mines: MINES[states[CustomRow.Mines]],
    large: LARGE[states[CustomRow.Vehicles]]
  }
}
