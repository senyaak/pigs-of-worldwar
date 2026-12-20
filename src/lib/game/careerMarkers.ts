// Which of the player's markers each pig of the campaign's squad stands on.
//
// `[exe]` `turns/notes.md` § Who acts FIRST, the one-player pass of
// `Map::Load` at 0x4A64E5..0x4A6802, gated on one player at 0x4A633A and on a
// map under the GEN sets at 0x4A6322. The loader builds the squad's pigs one
// per player marker, in the map file's order and the roster's (0x4A5DE7,
// `Team::AddPig` 0x4A5E7E), and then moves them: each marker's class is made a
// CAREER KEY, and the keys, taken in a fixed order, pick a pig each by its
// rank. A pig keeps its place in the list and in the turn order; only where it
// stands moves (lib/game/muster.ts).
//
// Pure, like the rest of lib/game: classes in, marker slots out.

import type { Patches } from './patches'
import type { SpawnPoint } from './spawns'

/** A pig's class, or a marker's: GRUNT 0 … the two past HERO, 16
 * (lib/game/ranks.ts). */
type PigClass = SpawnPoint['pigClass']

/** A marker's place among the squad's markers, in the map file's order. */
export type MarkerSlot = number

/** The career keys the pass works in, out of a marker's class. */
enum Key {
  /** GR_ME: a grunt's marker. */
  Grunt = 0,
  /** HV_ME, classes 1..3, keyed by their top class, PYROTECH. */
  Heavy = 3,
  /** Classes 5..7, keyed by SABOTEUR. */
  Engineer = 7,
  /** Classes 8..10, keyed by SPY. */
  Espionage = 10,
  /** ME_ME, classes 11..13, keyed by SURGEON. */
  Medic = 13,
  /** COMMANDO and the three heroes, 4 and 14..16. */
  Top = 16
}

/**
 * A marker's class → its career key: the switch at 0x4A6506 over the byte
 * table 0x4A688C (0 → 0; 1..3 → 3; 4 → 16; 5..7 → 7; 8..10 → 10;
 * 11..13 → 13; 14..16 → 16). A class past 16 is left as it is (`ja` at
 * 0x4A6504) and so matches no key: its marker is only ever a leftover.
 */
export function careerKey(markerClass: PigClass): Key | null {
  if (markerClass === 0) return Key.Grunt
  if (markerClass >= 1 && markerClass <= 3) return Key.Heavy
  if (markerClass === 4) return Key.Top
  if (markerClass >= 5 && markerClass <= 7) return Key.Engineer
  if (markerClass >= 8 && markerClass <= 10) return Key.Espionage
  if (markerClass >= 11 && markerClass <= 13) return Key.Medic
  if (markerClass >= 14 && markerClass <= 16) return Key.Top
  return null
}

/**
 * The order the keys are taken in: the fourteen dwords at 0x4D9648,
 * `13 12 11 10 9 8 3 2 1 7 6 5 16 0`. Only six of them are keys a marker can
 * carry, so the ones that act are SURGEON's, SPY's, PYROTECH's, SABOTEUR's,
 * the top one and the grunt's, in that order; the other eight match nothing.
 */
const KEY_ORDER: readonly number[] = [13, 12, 11, 10, 9, 8, 3, 2, 1, 7, 6, 5, 16, 0]

/**
 * The classes by rank, lowest first: the seventeen dwords at 0x4D9600. A
 * grunt's marker walks it forward (0x4A6639..0x4A6685), the top marker
 * backward (0x4A65EA..0x4A6635, from 0x4D9640 down to 0x4D9600).
 */
const BY_RANK: readonly PigClass[] = [0, 11, 5, 8, 1, 12, 9, 6, 2, 13, 7, 10, 3, 4, 14, 15, 16]

/**
 * The ranks a career marker asks for, in order. The exe starts at the key and
 * steps UP with `inc edi` (0x4A65DD), three times (0x4A6598), so a key takes
 * its own top class and then the next career's first two: HV_ME asks for a
 * PYROTECH, a COMMANDO or a SAPPER, and never for a GUNNER or a BOMBARDIER,
 * who reaches it only as a pig left over.
 *
 * `[exe-fix]` The `careerRanks` patch steps DOWN instead, the career's
 * three classes top first — PYROTECH, BOMBARDIER, GUNNER — the order the
 * key table itself lists them in (docs/facts/exe-fixes.md).
 */
const careerSteps = (key: Key, patches: Pick<Patches, 'careerRanks'>): readonly PigClass[] =>
  patches.careerRanks ? [key, key - 1, key - 2] : [key, key + 1, key + 2]

/** The ranks a marker of this key walks, in the order it walks them. */
function ranksFor(key: Key, patches: Pick<Patches, 'careerRanks'>): readonly PigClass[] {
  if (key === Key.Grunt) return BY_RANK
  if (key === Key.Top) return [...BY_RANK].reverse()
  return careerSteps(key, patches)
}

/**
 * Which marker each pig stands on: index the pig's place in the squad (its
 * roster slot, the list order), value the marker's slot.
 *
 * `markerClasses` is each player marker's own class (field 7, saved at
 * 0x4A5F41) and `pigClasses` each pig's rank (`[pig+0x19C]`), one pig per
 * marker, as the loader builds them.
 *
 * For each key of 0x4D9648 and each marker of that key, file order: the ranks
 * the key walks, and for each rank the first pig down the list not yet placed
 * (0x4A65B0..0x4A65CA and its two twins). Then every pig still unplaced, in
 * list order, takes the first marker still free (0x4A66B1..0x4A66E2).
 */
export function careerMarkers(
  markerClasses: readonly PigClass[],
  pigClasses: readonly PigClass[],
  patches: Pick<Patches, 'careerRanks'>
): MarkerSlot[] {
  if (markerClasses.length !== pigClasses.length) {
    throw new RangeError(`${pigClasses.length} pigs for ${markerClasses.length} markers: the loader builds one per marker`)
  }
  const onto: (MarkerSlot | null)[] = pigClasses.map(() => null)
  const free = markerClasses.map(() => true)
  const keys = markerClasses.map(careerKey)
  for (const wanted of KEY_ORDER) {
    keys.forEach((key, marker) => {
      if (key === null || key !== wanted) return
      for (const rank of ranksFor(key, patches)) {
        const pig = pigClasses.findIndex((pigClass, slot) => onto[slot] === null && pigClass === rank)
        if (pig < 0) continue
        onto[pig] = marker
        free[marker] = false
        return
      }
    })
  }
  return onto.map((marker) => {
    if (marker !== null) return marker
    const left = free.indexOf(true)
    free[left] = false
    return left
  })
}
