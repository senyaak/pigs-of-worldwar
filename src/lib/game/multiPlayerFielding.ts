// WHERE A MULTI-PLAYER BATTLE PUTS ITS PIGS on a listed level: every side that
// was set up, each pig of it on a marker of its own side's drawn at random, a
// different marker for every pig (`objects/multi-player-fielding.md` in the
// disasm repo).
//
// `Map::Load` does it in two steps. Its loop over the map's records keeps each
// player's marker in a list instead of putting a pig on it (0x4A5F4F..
// 0x4A604D), and a pass after the loop puts every pig of every side on an entry
// of that list (0x4A6315..0x4A64E0).
//
// Pure: records and a roll in, each side's markers out. The roll is the
// battle's own stream, handed in (lib/game/random.ts).

import type { MapObject } from '../formats/pog'
import type { Game } from './game'
import type { PigSlot, SideNumber } from './multiPlayerSetup'
import type { Random } from './random'
import { isPlayerSpawn, isSpawnMarker, mapSpawns, spawnTeam } from './spawns'
import type { SpawnPoint } from './spawns'

/** A row of FIELD CONDITIONS' first item, 0..2. */
export type FieldRow = number
/** How many pigs a side takes the field with. */
export type PigCount = number

/** FIELD CONDITIONS' first row, 0..2, as a game starts with it: 1
 * (0x41AA88, 0x41AB02; `frontend/custom-level-options.md`). The row itself, and
 * the screen that steps it, are senyaak/pigs-of-worldwar#695's. */
export const DEFAULT_FIELD_ROW: FieldRow = 1

/**
 * How many pigs each side fields: `row − sides + 5` (0x450AB0..0x450ACA, read
 * at 0x4A6328; `frontend/multi-player-setup.md`). At the default row that is
 * four with two sides, three with three and two with four.
 */
export const pigsPerSide = (sides: Game['playerCount'], row: FieldRow = DEFAULT_FIELD_ROW): PigCount => row - sides + 5

/** One entry of the list: a player's marker, and the side it is kept for. */
export interface StartPoint {
  at: SpawnPoint
  /** The marker's side mask, field 13's high byte (`[rec+0x3B]`), shifted down
   * once and capped at 3 (0x4A5F85..0x4A5F95). For a mask of one bit that is
   * the bit's number for sides 0..3, and sides 4 and 5 are 3. */
  side: SpawnPoint['team']
}

/** The cap on a list entry's side (0x4A5F95). */
const LAST_LISTED_SIDE = 3

/** The side a player's marker is listed under (0x4A5F85..0x4A5F95). */
export const listedSide = (object: MapObject): StartPoint['side'] => Math.min(((object.flags >> 8) & 0xff) >> 1, LAST_LISTED_SIDE)

/**
 * The list, in the map's file order: every player's marker (field 28 bit 0,
 * 0x4A5D2A) among `objects`, which are the records built for the game's player
 * count already (lib/game/muster.ts, `fielded`).
 *
 * The exe lists a player's marker with no side bit at all as side 0; the
 * remake has no spawn point for one (lib/game/spawns.ts, `mapSpawns`), and no
 * marker of the 24 levels on MULTI-PLAYER's lists is one (measured over their
 * POGs at two, three and four players).
 */
export function startList(objects: MapObject[]): StartPoint[] {
  // `mapSpawns` makes one spawn point per marker with a side bit, in file
  // order: the same records as these, one for one.
  const markers = objects.filter((object) => isSpawnMarker(object) && spawnTeam(object) >= 0)
  return mapSpawns(markers).flatMap((at, index) =>
    isPlayerSpawn(markers[index]) ? [{ at, side: listedSide(markers[index]) }] : []
  )
}

/** The list length at which two sides draw only from their own markers: DVAL
 * and DEMO2 carry ten (0x4A6395..0x4A63A9). */
const OWN_MARKERS_ONLY = 10

/**
 * Which side's marker slot `slot` of side `side` is drawn from: its own, but
 * with exactly two sides and a list that is not ten long an odd slot takes side
 * + 2's (0x4A6390..0x4A63A9). So with two sides side 0 alternates its own
 * markers and side 2's, side 1 its own and side 3's.
 */
export const wantedSide = (
  side: SideNumber,
  slot: PigSlot,
  sides: Game['playerCount'],
  listed: StartPoint[]['length']
): StartPoint['side'] =>
  sides === 2 && listed !== OWN_MARKERS_ONLY && slot % 2 === 1 ? side + sides : side

/**
 * Each side's markers, `pigs` of them, slot by slot: side 0's slots, then side
 * 1's, and so on (0x4A634F..0x4A64DA). Each is drawn as `rand() % count` over
 * the whole list until it lands on an entry of the wanted side that no pig has
 * taken (0x4A63AF..0x4A6407), and the entry is used up (0x4A64BB).
 *
 * **Null when a side runs short.** The exe's draw never ends when the wanted
 * side has no free entry left, and divides by zero on an empty list
 * (0x4A63B5); nothing before the pass checks. No listed level is such a map
 * (`multi-player-fielding.py`), and the remake refuses one before drawing
 * rather than hang on it, as it refuses a map with no markers.
 */
export function drawStarts(
  list: readonly StartPoint[],
  sides: Game['playerCount'],
  pigs: PigCount,
  random: Random
): SpawnPoint[][] | null {
  const wanted = new Map<StartPoint['side'], PigCount>()
  for (let side = 0; side < sides; side++) {
    for (let slot = 0; slot < pigs; slot++) {
      const one = wantedSide(side, slot, sides, list.length)
      wanted.set(one, (wanted.get(one) ?? 0) + 1)
    }
  }
  for (const [side, count] of wanted) if (list.filter((entry) => entry.side === side).length < count) return null
  const free = list.map((entry) => entry.side)
  /** The used-up mark, which no wanted side equals (0x4A64BB). */
  const USED = -1
  return Array.from({ length: sides }, (_, side) =>
    Array.from({ length: pigs }, (_, slot) => {
      const one = wantedSide(side, slot, sides, list.length)
      let at = Math.floor(random() * list.length)
      while (free[at] !== one) at = Math.floor(random() * list.length)
      free[at] = USED
      return list[at].at
    })
  )
}
