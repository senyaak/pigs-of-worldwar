// The levels MULTI-PLAYER SELECT LEVEL offers: four lists of ten rows, what
// each row is called, which map it is and how many sides it can be played by.
//
// Every row is the exe's, `frontend/skirmish-level-select.md` in the disasm
// repo, printed by `frontend/skirmish-levels.py`: the tables at 0x4D2B10,
// 0x4D2C50, 0x4D2D90 and 0x4D2ED0, ten rows each, a row its words, its map and
// a column per side count saying whether it is offered there. DEATH MATCH's
// list is SURVIVAL-EXPERT's, row for row. DEMO, DVAL and DEMO2 are in no list.
//
// Only a row offered at the game's side count can be lit: the cursor walks on
// past the others, the way it was going (0x4282FB..0x428469). The select tests
// nothing, so the cursor alone keeps an unoffered level from starting.
//
// **With no side at all**, after the campaign's stop (lib/game/campaignStop.ts),
// the column read for the count 0 falls on the row's path, and one level of each
// list is lit for the length of its name: a defect of the exe, built as it has it
// (docs/facts/exe-fixes.md).
//
// Pure.

import type { Game } from './game'
import { MAP_NAMES } from './missions'

/** A map by its archive name. */
export type MapName = (typeof MAP_NAMES)[number]

/** How many sides a skirmish is for. */
type Sides = Game['playerCount']

/** The four lists, by the exe's number (`[0x51AB8C]`, 0x428271..0x4282BC). */
export enum LevelList {
  Novice = 0,
  Expert = 1,
  DeathMatch = 2,
  Strategy = 3
}

/** One row of a list. */
export interface LevelRow {
  /** fetext: the level's name. */
  text: number
  /** The map it starts, or null for an unused row. */
  map: MapName | null
  /** The side counts it is offered at. */
  sides: readonly Sides[]
}

/** How many rows a list holds, used or not (0x42D112). */
export const LEVEL_ROWS = 10

const ANY: readonly Sides[] = [2, 3, 4]
const TWO: readonly Sides[] = [2]
const TWO_OR_FOUR: readonly Sides[] = [2, 4]

const level = (text: LevelRow['text'], map: MapName, sides: readonly Sides[] = ANY): LevelRow => ({ text, map, sides })
/** An unused row: fetext 0x2CF, a blank, offered to nobody. */
const UNUSED: LevelRow = { text: 0x2cf, map: null, sides: [] }

const EXPERT: readonly LevelRow[] = [
  level(0x2d9, 'ICEFLOW'),
  level(0x2db, 'ARCHI'),
  level(0x2d7, 'DBOWL'),
  level(0x2d8, 'MLAKE'),
  level(0x2de, 'LAKE'),
  level(0x2d6, 'ICE'),
  level(0x2dd, 'SEPIA1'),
  level(0x2df, 'ONEWAY'),
  level(0x2da, 'RIDGE'),
  level(0x2dc, 'ISLAND')
]

export const LEVELS: Record<LevelList, readonly LevelRow[]> = {
  [LevelList.Novice]: [
    level(0x2d0, 'PLAY1'),
    level(0x2d1, 'PLAY2'),
    level(0x2d5, 'LUNAR1'),
    level(0x2d4, 'HELL3'),
    level(0x2d3, 'HELL2'),
    level(0x2d2, 'CREEPY2'),
    UNUSED,
    UNUSED,
    UNUSED,
    UNUSED
  ],
  [LevelList.Expert]: EXPERT,
  [LevelList.DeathMatch]: EXPERT,
  [LevelList.Strategy]: [
    level(0x2e2, 'BOOM', TWO),
    level(0x2e8, 'LECPROD', TWO),
    level(0x2e1, 'BHILL', TWO),
    level(0x2e3, 'BUTE'),
    level(0x2e7, 'MAZE'),
    level(0x2e4, 'CMASS'),
    level(0x2e0, 'ARTGUN', TWO_OR_FOUR),
    level(0x2e5, 'DVAL2', TWO_OR_FOUR),
    UNUSED,
    UNUSED
  ]
}

/** A row of a list, 0..9. */
export type LevelIndex = number

/** How much of a row's path stands before its column for no side: the column
 * is `[row + 0x0C]` and the path begins at `+4` (0x4283C8..0x4283D5). */
const PATH_BEFORE_NO_SIDE = 8
/** What a path holds before the map's name, the map's first letter and a
 * backslash (`C\CREEPY2`; `frontend/skirmish-levels.py`). */
const PATH_FOLDER = 2

/** Whether a row can be lit in a game of `sides`: its column for that many
 * sides (0x4283B7..0x4283D5). For none the column is the path's own ninth to
 * twelfth bytes, which only a path longer than eight fills
 * (`army/campaign-lap.md` § 7). */
export function offered(list: LevelList, row: LevelIndex, sides: Sides): boolean {
  const level = LEVELS[list][row]
  if (sides === 0) return level.map !== null && PATH_FOLDER + level.map.length > PATH_BEFORE_NO_SIDE
  return level.sides.includes(sides)
}

/** Walk from `row` the way `by` points, over the ten rows and round their ends,
 * until a row is offered — `row` itself if it is (0x4283E0..0x4283EF). Every
 * list offers something at two, three and four sides, and at none; a side count
 * no list knows stays where it is. */
function walkToOffered(list: LevelList, row: LevelIndex, by: 1 | -1, sides: Sides): LevelIndex {
  for (let walked = 0; walked < LEVEL_ROWS; walked++) {
    const at = (row + by * walked + LEVEL_ROWS * 2) % LEVEL_ROWS
    if (offered(list, at, sides)) return at
  }
  console.warn(`level list ${list} offers nothing to ${sides} sides`)
  return row
}

/** One press up (−1) or down (+1): the next row that way that is offered,
 * round either end. */
export const stepLevel = (list: LevelList, row: LevelIndex, by: 1 | -1, sides: Sides): LevelIndex =>
  walkToOffered(list, (row + by + LEVEL_ROWS) % LEVEL_ROWS, by, sides)

/** The row lit as the cursor comes into the list: the one it stood on, or the
 * next offered one down — a row that did not move walks by +1
 * (0x4283D7..0x4283DE). */
export const enterList = (list: LevelList, row: LevelIndex, sides: Sides): LevelIndex => walkToOffered(list, row, 1, sides)
