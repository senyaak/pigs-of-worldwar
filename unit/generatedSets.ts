// The six ground sets' `.GEN` numbers, as the generated level's specs hold
// them: no game file is read in a unit spec.

import type { GenSettings } from '../src/lib/game/generated/genFile'
import { GroundSet } from '../src/lib/game/generated/levelCode'

/** Every set's `LARGE` list (`objects/hull-water-reach.md` § Where the generator puts a TANK; `objects/gen-objects.py`). */
const LARGE = ['TANK', 'AM_TANK', 'PILLBOX', 'BIG_GUN']

// `terrain/gen-file.md` § The six files: TOTAL, MINE_TEXTURES, JOINS (n→),
// TEXTINFO 0..k, INTERIOR (terrain: TRIES, TARGET, SPREAD, WIGGLY); `snow` only
// in GENSNOW's header line (§ Quirks of the search).
export const SETS: Record<GroundSet, GenSettings> = {
  [GroundSet.Brack]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 0], textInfo: [1, 1, 4, 5], snow: false, large: LARGE,
    interior: [{ terrain: 3, tries: 8, target: 0, spread: 80, wiggly: 5 }]
  },
  [GroundSet.Chalk]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 0], textInfo: [1, 5, 4, 1], snow: false, large: LARGE,
    interior: [{ terrain: 3, tries: 8, target: 0, spread: 80, wiggly: 5 }]
  },
  [GroundSet.Desert]: {
    total: 105, mineTextures: 84, joins: [0, 0, 1, 1, 3], textInfo: [7, 7, 4, 5, 5], snow: false, large: LARGE,
    interior: [
      { terrain: 3, tries: 5, target: 1, spread: 100, wiggly: 2 },
      { terrain: 4, tries: 4, target: 3, spread: 70, wiggly: 1 }
    ]
  },
  [GroundSet.Lava]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 2], textInfo: [5, 1, 11, 11], snow: false, large: LARGE,
    interior: [{ terrain: 3, tries: 5, target: 2, spread: 80, wiggly: 5 }]
  },
  [GroundSet.Mud]: {
    total: 80, mineTextures: 64, joins: [0, 0, 1, 2], textInfo: [5, 0, 10, 4], snow: false, large: LARGE,
    interior: [{ terrain: 3, tries: 10, target: 2, spread: 80, wiggly: 1 }]
  },
  [GroundSet.Snow]: {
    total: 80, mineTextures: 64, joins: [0, 0, 0, 2], textInfo: [5, 9, 8, 4], snow: true, large: LARGE,
    interior: [{ terrain: 3, tries: 3, target: 2, spread: 50, wiggly: 1 }]
  }
}

/** Two teams of four, as `terrain/gen-level.py` runs every level (`objects/hull-water-reach.py`). */
export const PIGS_ON_FIELD = 8

