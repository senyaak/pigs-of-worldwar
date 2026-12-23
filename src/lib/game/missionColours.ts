// What each mission's record does to colours: its map's models, its ground and
// the pigs are drawn in the files' colours changed by it
// (lib/formats/repaint.ts). Look only: nothing in the rules reads it.
//
// `[exe]` The same 53 records of 60 bytes the sky index comes out of
// (`MAP_SKY`, lib/game/sky.ts), at 0x4D5210: the dwords +4, +8, +0xC and the
// bytes +0x10..+0x12, `library/palette-colour.md` § What the records hold.

import type { PaletteChange } from '../formats/repaint'
import { skyArchiveFor } from './sky'

/** A record that only makes everything lighter, or less so. */
const lighterBy = (lighter: number): PaletteChange => ({ towardsGrey: 0, lighter, tint: null })

const PLAIN = lighterBy(0)
const COLD = lighterBy(-2)
const OMINOUS = lighterBy(2)
/** A slight cast of green. */
const GREENISH: PaletteChange = { towardsGrey: 0, lighter: 0, tint: { percent: 15, colour: [0, 25, 0] } }
/** …and of red. */
const REDDISH: PaletteChange = { towardsGrey: 0, lighter: -2, tint: { percent: 10, colour: [25, 0, 0] } }
/** Night and space, well over to a dark blue. */
const DARK_BLUE: PaletteChange = { towardsGrey: 2, lighter: 3, tint: { percent: 60, colour: [3, 3, 13] } }
/** An old photograph's brown. */
const BROWN: PaletteChange = { towardsGrey: 2, lighter: 0, tint: { percent: 25, colour: [11, 5, 0] } }

/** Every map's record, in the table's order. */
const MISSION_COLOURS: ReadonlyMap<string, PaletteChange> = new Map([
  ['ROAD', GREENISH],
  ['TRENCH', OMINOUS],
  ['RUMBLE', lighterBy(1)],
  ['DEVI', REDDISH],
  ['TWIN', PLAIN],
  ['ZULUS', PLAIN],
  ['SNIPER', REDDISH],
  ['GUNS', REDDISH],
  ['OASIS', BROWN],
  ['MASHED', GREENISH],
  ['CAMP', COLD],
  ['LIBERATE', PLAIN],
  ['MEDIX', OMINOUS],
  ['FJORDS', COLD],
  ['EYRIE', REDDISH],
  ['BRIDGE', GREENISH],
  ['BAY', DARK_BLUE],
  ['DESVAL', REDDISH],
  ['SNAKE', COLD],
  ['EMPLACE', OMINOUS],
  ['KEEP', COLD],
  ['SUPLINE', GREENISH],
  ['TESTER', REDDISH],
  ['FOOT', COLD],
  ['FINAL', OMINOUS],
  ['ESTU', GREENISH],
  ['DEMO', REDDISH],
  ['BOOM', PLAIN],
  ['BHILL', PLAIN],
  ['LECPROD', COLD],
  ['DVAL', GREENISH],
  ['ICE', PLAIN],
  ['BUTE', DARK_BLUE],
  ['MAZE', GREENISH],
  ['SEPIA1', BROWN],
  ['DBOWL', GREENISH],
  ['MLAKE', COLD],
  ['CMASS', DARK_BLUE],
  ['ARTGUN', GREENISH],
  ['DVAL2', OMINOUS],
  ['HELL3', PLAIN],
  ['HELL2', PLAIN],
  ['LUNAR1', DARK_BLUE],
  ['CREEPY2', DARK_BLUE],
  ['PLAY1', GREENISH],
  ['PLAY2', GREENISH],
  ['ICEFLOW', COLD],
  ['RIDGE', REDDISH],
  ['ARCHI', REDDISH],
  ['DEMO2', COLD],
  ['ISLAND', PLAIN],
  ['LAKE', PLAIN],
  ['ONEWAY', REDDISH]
])

/**
 * The change a battle on `map` draws its models, ground and pigs in.
 *
 * A map with no record takes the FIRST record of the mood it wears, which is how
 * the exe finds one for a generated level (0x41A517..0x41A533). The remake gives
 * such a map one mood whatever its SKY row says (`moodOf`, lib/game/sky.ts;
 * senyaak/pigs-of-worldwar#1414).
 */
export function missionColoursFor(map: string): PaletteChange {
  const own = MISSION_COLOURS.get(map.toUpperCase())
  if (own !== undefined) return own
  const mood = skyArchiveFor(map)
  for (const [name, change] of MISSION_COLOURS) if (skyArchiveFor(name) === mood) return change
  throw new Error(`no mission record of the mood ${mood}`)
}

/** What pigs loaded outside a battle wear: the pigs' loader hands the library
 * the table's second record, whatever is to be played (0x48604D). */
export const FRONT_END_COLOURS: PaletteChange = OMINOUS
