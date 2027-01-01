// A generated level's crates: 0x4532B0.
//
// `[exe]` `objects/gen-objects.md` § The crates and `skills/crate-makers.md`
// § The generated level's crates: 0x4532B0 (read whole to its `ret` at
// 0x453617) runs only on the six generated sets (map id 0x35 and up,
// 0x453F8A), right after the pigs, on their busy grid and stream
// (`pigDrop.ts`).
//
// Pure: the map's cells, the busy grid, the PICK-UPS setting and the stream in,
// the crates out, and each one's record as the level loads it (`crateRecords`):
// the skill is handed to the constructor as it stands (model 0x14,
// 0x45357B..0x4535D2), not through the crate byte table a map's records go
// through (`lib/game/pickups.ts`). The network game's swap is the
// constructor's, for every crate alike (senyaak/pigs-of-worldwar#1574).

import { objectFromFields } from '../../formats/pog'
import type { MapObject } from '../../formats/pog'
import type { CrtRand } from './crtRand'
import { busyIndex } from './pigDrop'
import { sampleHeight } from '../mapCells'
import type { MapCells } from '../mapCells'
import type { Skill } from '../inHandSwitch'
import { CRATE_RECORDS, crateFields } from '../scriptDrop'

/** Five crates for each step of the PICK-UPS setting (0x4534C4..0x4534DA). */
const CRATES_A_STEP = 5
/** `[0x52076C]` as the defaults leave it, SOME (0x41AAB1): a level from a code keeps it (`frontend/level-code.md`). */
export const DEFAULT_PICK_UPS = 1
/** A crate's tile is drawn at `rand % 44 + 10` (0x4534E0..0x45350E). */
const DRAW_SPAN = 44
const BORDER = 10
/** The busy draws one level may make; past them every crate left is skipped (0x453519, 0x453524). */
const DRAWS = 1000
/** A crate is put this far over the sampled ground (0x453554). */
const OVER_GROUND = 0x40

/** One row of the table 0x4532CF..0x453485 builds on the stack. */
interface CrateRow {
  skill: Skill
  amount: number
  weight: number
}

/** The nineteen rows, in order (0x4533A6..0x453473), weights summing to 30. */
export const CRATE_TABLE: readonly CrateRow[] = [
  { skill: 50, amount: 2, weight: 3 },
  { skill: 16, amount: 1, weight: 2 },
  { skill: 31, amount: 3, weight: 1 },
  { skill: 28, amount: 5, weight: 1 },
  { skill: 11, amount: 4, weight: 2 },
  { skill: 26, amount: 1, weight: 2 },
  { skill: 25, amount: 1, weight: 2 },
  { skill: 24, amount: 1, weight: 2 },
  { skill: 32, amount: 1, weight: 2 },
  { skill: 34, amount: 1, weight: 2 },
  { skill: 15, amount: 2, weight: 2 },
  { skill: 18, amount: 2, weight: 2 },
  { skill: 54, amount: 3, weight: 1 },
  { skill: 21, amount: 2, weight: 1 },
  { skill: 13, amount: 2, weight: 1 },
  { skill: 10, amount: 2, weight: 1 },
  { skill: 38, amount: 1, weight: 1 },
  { skill: 59, amount: 1, weight: 1 },
  { skill: 58, amount: 1, weight: 1 }
]

export interface GeneratedCrate {
  col: number
  row: number
  /** The tile's centre, `tile << 9 − 0x3F00` (0x453530..0x453544). */
  x: number
  z: number
  /** `Map::SampleHeight` there + 64, up-positive (0x45354C..0x453554). */
  y: number
  skill: Skill
  amount: number
}

/**
 * 0x453557..0x453579: r = `rand % 30`, then the first row whose weight, taken
 * from r in turn, leaves it 0 or under. So the first row takes one r more than
 * its weight and the last none.
 */
export function crateRow(r: number): CrateRow {
  let left = r
  for (const row of CRATE_TABLE) {
    left -= row.weight
    if (left <= 0) return row
  }
  throw new Error(`a crate draw ${r} past the table`)
}

/** The table's weights summed (0x4534A4..0x4534C0). */
const WEIGHTS = CRATE_TABLE.reduce((sum, row) => sum + row.weight, 0)

/** 0x4532B0: `pickUps × 5` crates on tiles the busy grid leaves free. */
export function placeCrates(cells: MapCells, busy: Uint8Array, pickUps: number, rand: CrtRand): GeneratedCrate[] {
  const crates: GeneratedCrate[] = []
  // One count of busy draws for the whole level, never reset (0x4532DE, 0x45351E, 0x4535DF).
  let busyDraws = 0
  for (let k = 0; k < pickUps * CRATES_A_STEP; k++) {
    let col: number
    let row: number
    for (;;) {
      col = rand.below(DRAW_SPAN) + BORDER
      row = rand.below(DRAW_SPAN) + BORDER
      if (busy[busyIndex(col, row)] === 0) break
      if (busyDraws++ >= DRAWS) break
    }
    if (busyDraws >= DRAWS) continue
    // Nothing marks the grid here: two crates may share a tile.
    const x = (col << 9) - 0x3f00
    const z = (row << 9) - 0x3f00
    const y = sampleHeight(cells, x, z) + OVER_GROUND
    const { skill, amount } = crateRow(rand.below(WEIGHTS))
    crates.push({ col, row, x, z, y, skill, amount })
  }
  return crates
}

/**
 * The crates as records of the level, `firstId` the first one's id.
 *
 * `[exe]` 0x45359E..0x4535D2: made unturned, with no canopy and no count, so
 * each stands from the first picture with its CENTRE where it was handed over,
 * 64 over the ground (`objects/pickup-height.md` § The height). Half a skill
 * crate is 96, so its bottom is 32 under, until something knocks it loose.
 */
export function crateRecords(crates: readonly GeneratedCrate[], firstId: MapObject['id']): MapObject[] {
  const { supply } = CRATE_RECORDS
  return crates.map(({ x, y, z, skill, amount }, k) => {
    const fields = crateFields(supply, x, z, 0, 0)
    fields[1] = y
    fields[3] = firstId + k
    return { ...objectFromFields(supply.name, fields), contents: null, made: { skill, amount } }
  })
}
