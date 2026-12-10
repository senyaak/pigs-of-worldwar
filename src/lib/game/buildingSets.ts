// THE BUILDING SETS, and the faces of theirs the original never draws.
//
// [exe] objects/prop-texturing.md § The building sets never draw a see-through
// face: a placed object whose name-table index is 0xAD..0x17B — the ST, BR, M1,
// SN, CA and W1 building sets — is built with a flag (0x45DF70..0x45DF81, pushed
// at 0x45E3F1 / 0x45E4A6) under which every face whose texture is see-through
// (lib/formats/tim.ts, `hasKeyColour`) is given the texture −1 (dll 0x10012E4B,
// 0x10012EA3), and the draw skips such a face (dll 0x1000D5B9, 0x1000D5EC).
// Every other object keeps its see-through faces: the trees, bushes, grass,
// barbed wire, crates and vehicles.
//
// [measured] over all 61 maps (objects/prop-keyed-faces.py): the 31 models of
// the range that have such faces have exactly two each, THE CORNER STONES laid
// over each end of a wall (`ST018`/`ST019`, `BRIC018`/`019`, `MET018`/`019`, …),
// and no wall body is lost. So on CAMP's house there are no corner stones, and
// each wall piece shows its own texture to its mitred end (docs/facts/wall-art.md).
//
// A record's index is the FIRST row of the name table (0x4D9680) that spells its
// name (0x4A6D20, objects/name-table.md). The rows below are that table's
// 0xAD..0x17B in its own order, and none of them spells a name an earlier row
// has (dumped, the 466 rows at 0x4D9680), so a name in this list is a name in
// the range.
//
// Pure data and one rule. No state.

import type { Model } from '../formats/model'
import type { MapObject } from '../formats/pog'
import { hasKeyColour } from '../formats/tim'
import type { Tim } from '../formats/tim'

/** The name table's rows 0xAD..0x17B, `STF01PPP` to `W1W07PWW` (0x4D9680). */
const BUILDING_SET_ROWS: readonly MapObject['name'][] = [
  // ST, rows 0xAD..0xCE (34)
  'STF01PPP', 'STF02PPP', 'STF03PPP', 'STF04PPP', 'STF05PPP', 'STF06PPP', 'STR01PP2',
  'STR01PPP', 'STR02PPP', 'STR03PPP', 'STR04PPP', 'STR05PPP', 'STR06PPP', 'STS_ST01',
  'STS_SU02', 'STS_SU03', 'STW01PPP', 'STW02PPP', 'STW03PPP', 'STW03_D_', 'STW03_W_',
  'STW04PP2', 'STW04PPP', 'STW04_D2', 'STW04_D_', 'STW04_W2', 'STW04_W_', 'STW05PPP',
  'STW05_W_', 'STW06DW_', 'STW06PPP', 'STW06_W_', 'STW07PPP', 'STW07PWW',
  // BR, rows 0xCF..0xF0 (34)
  'BRF01PPP', 'BRF02PPP', 'BRF03PPP', 'BRF04PPP', 'BRF05PPP', 'BRF06PPP', 'BRR01PP2',
  'BRR01PPP', 'BRR02PPP', 'BRR03PPP', 'BRR04PPP', 'BRR05PPP', 'BRR06PPP', 'BRS_ST01',
  'BRS_SU02', 'BRS_SU03', 'BRW01PPP', 'BRW02PPP', 'BRW03PPP', 'BRW03_D_', 'BRW03_W_',
  'BRW04PP2', 'BRW04PPP', 'BRW04_D2', 'BRW04_D_', 'BRW04_W2', 'BRW04_W_', 'BRW05PPP',
  'BRW05_W_', 'BRW06DW_', 'BRW06PPP', 'BRW06_W_', 'BRW07PPP', 'BRW07PWW',
  // M1, rows 0xF1..0x114 (36)
  'M1F01PPP', 'M1F02PPP', 'M1F03PPP', 'M1F04PPP', 'M1F05PPP', 'M1F06PPP', 'M1R01PP2',
  'M1R01PPP', 'M1R02PPP', 'M1R03PPP', 'M1R04PPP', 'M1R05PPP', 'M1R06PPP', 'M1S_ST01',
  'M1S_SU02', 'M1S_SU03', 'M1S_WD01', 'M1S_WPP', 'M1W01PPP', 'M1W02PPP', 'M1W03PPP',
  'M1W03_D_', 'M1W03_W_', 'M1W04PP2', 'M1W04PPP', 'M1W04_D2', 'M1W04_D_', 'M1W04_W2',
  'M1W04_W_', 'M1W05PPP', 'M1W05_W_', 'M1W06DW_', 'M1W06PPP', 'M1W06_W_', 'M1W07PPP',
  'M1W07PWW',
  // SN, rows 0x115..0x136 (34)
  'SNF01PPP', 'SNF02PPP', 'SNF03PPP', 'SNF04PPP', 'SNF05PPP', 'SNF06PPP', 'SNR01PP2',
  'SNR01PPP', 'SNR02PPP', 'SNR03PPP', 'SNR04PPP', 'SNR05PPP', 'SNR06PPP', 'SNS_ST01',
  'SNS_SU02', 'SNS_SU03', 'SNW01PPP', 'SNW02PPP', 'SNW03PPP', 'SNW03_D_', 'SNW03_W_',
  'SNW04PP2', 'SNW04PPP', 'SNW04_D2', 'SNW04_D_', 'SNW04_W2', 'SNW04_W_', 'SNW05PPP',
  'SNW05_W_', 'SNW06DW_', 'SNW06PPP', 'SNW06_W_', 'SNW07PPP', 'SNW07PWW',
  // CA, rows 0x137..0x159 (35)
  'CAF01PPP', 'CAF02PPP', 'CAF03PPP', 'CAF04PPP', 'CAF05PPP', 'CAF06PPP', 'CAR01PP2',
  'CAR01PPP', 'CAR02PPP', 'CAR03PPP', 'CAR04PPP', 'CAR05PPP', 'CAR06PPP', 'CAS_ST01',
  'CAS_SU02', 'CAS_SU03', 'CAS_WD', 'CAW01PPP', 'CAW02PPP', 'CAW03PPP', 'CAW03_D_',
  'CAW03_W_', 'CAW04PP2', 'CAW04PPP', 'CAW04_D2', 'CAW04_D_', 'CAW04_W2', 'CAW04_W_',
  'CAW05PPP', 'CAW05_W_', 'CAW06DW_', 'CAW06PPP', 'CAW06_W_', 'CAW07PPP', 'CAW07PWW',
  // W1, rows 0x15A..0x17B (34)
  'W1F01PPP', 'W1F02PPP', 'W1F03PPP', 'W1F04PPP', 'W1F05PPP', 'W1F06PPP', 'W1R01PP2',
  'W1R01PPP', 'W1R02PPP', 'W1R03PPP', 'W1R04PPP', 'W1R05PPP', 'W1R06PPP', 'W1S_ST01',
  'W1S_SU02', 'W1S_SU03', 'W1W01PPP', 'W1W02PPP', 'W1W03PPP', 'W1W03_D_', 'W1W03_W_',
  'W1W04PP2', 'W1W04PPP', 'W1W04_D2', 'W1W04_D_', 'W1W04_W2', 'W1W04_W_', 'W1W05PPP',
  'W1W05_W_', 'W1W06DW_', 'W1W06PPP', 'W1W06_W_', 'W1W07PPP', 'W1W07PWW'
]

const BUILDING_SETS = new Set(BUILDING_SET_ROWS)

/** Whether a record of this model is built with the flag: its name-table index is
 * in 0xAD..0x17B (0x45DF70..0x45DF81). */
export const isBuildingSet = (name: MapObject['name']): boolean => BUILDING_SETS.has(name.toUpperCase())

/**
 * The model as the original draws a record of it: a building set's see-through
 * groups left out (dll 0x10012E4B, 0x10012EA3, skipped at dll 0x1000D5B9,
 * 0x1000D5EC), anything else as it is. Only the groups go: the corners stay
 * where they are, so every group left keeps its `start`. `textures` is what a
 * group's `texture` indexes; a group whose texture is missing is kept.
 */
export function asDrawn<M extends Pick<Model, 'groups'>>(
  name: MapObject['name'],
  model: M,
  textures: readonly Pick<Tim, 'palette' | 'indices'>[]
): M {
  if (!isBuildingSet(name)) return model
  const groups = model.groups.filter((group) => {
    const texture = textures[group.texture]
    return texture === undefined || !hasKeyColour(texture)
  })
  return { ...model, groups }
}
