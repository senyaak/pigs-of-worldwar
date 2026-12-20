// THE TREE SWAP: the plants a map places, changed to the launcher's Detail
// Level as the map loads (`[exe]` `frontend/detail-level.md` § The tree swap,
// 0x4A7240, called by `Map::Load` for every scenery record, 0x4A5991).
//
// Both ways a swap is of the whole piece: the new name is what it is called,
// what it weighs and what it breaks into, and it is moved up or down a little
// with its collision box on it (0x4A59DC, 0x4A6245).

import type { MapObject } from '../formats/pog'
import { DetailLevel, battleLevel } from './detailLevel'
import type { Patches } from './patches'
import type { Random } from './random'

/** What a placed plant becomes. */
interface Stand {
  readonly name: MapObject['name']
  /** Added to the record's height, world units, up. */
  readonly lift: number
}

/**
 * High Detail (0x4A7289..0x4A73CC): each bush its "H" version, each tree one of
 * its "H" versions at random. A stump stays a stump one unit higher, and the two
 * TREEB versions a map places itself keep their name and move.
 */
const AT_HIGH: ReadonlyMap<MapObject['name'], readonly Stand[]> = new Map([
  ['BUSH1', [{ name: 'BUSH1H', lift: 0 }]],
  ['BUSH2', [{ name: 'BUSH2H', lift: 0 }]],
  ['BUSH3', [{ name: 'BUSH3H', lift: 0 }]],
  ['STUMP1', [{ name: 'STUMP1', lift: 1 }]],
  ['STUMP2', [{ name: 'STUMP2', lift: 1 }]],
  [
    'TREEB',
    [
      { name: 'TREEBH', lift: 0 },
      { name: 'TREEBH1', lift: 0 }
    ]
  ],
  [
    'TREEG',
    [
      { name: 'TREEGH', lift: 1 },
      { name: 'TREEGH1', lift: 80 },
      { name: 'TREEGH2', lift: -100 }
    ]
  ],
  [
    'TREEP',
    [
      { name: 'TREEPH', lift: -130 },
      { name: 'TREEPH1', lift: -125 },
      { name: 'TREEPH2', lift: -145 }
    ]
  ],
  [
    'TREEPA',
    [
      { name: 'TREEPAH', lift: 1 },
      { name: 'TREEPAH1', lift: -145 },
      { name: 'TREEPAH2', lift: -145 }
    ]
  ],
  [
    'TREEW',
    [
      { name: 'TREEWH', lift: 1 },
      { name: 'TREEWH1', lift: 75 }
    ]
  ],
  ['TREEBH', [{ name: 'TREEBH', lift: -20 }]],
  ['TREEBH1', [{ name: 'TREEBH1', lift: -150 }]]
])

/**
 * Medium, Low and any network game (0x4A73D6..0x4A7504): the "H" pieces a map
 * places itself become the plain ones. Not the table above turned round: a
 * TREEG's three come back down by other amounts than they went up.
 */
const BELOW_HIGH: ReadonlyMap<MapObject['name'], Stand> = new Map([
  ['BUSH1H', { name: 'BUSH1', lift: 0 }],
  ['BUSH2H', { name: 'BUSH2', lift: 0 }],
  ['BUSH3H', { name: 'BUSH3', lift: 0 }],
  ['TREEBH', { name: 'TREEB', lift: 0 }],
  ['TREEBH1', { name: 'TREEB', lift: 0 }],
  ['TREEGH', { name: 'TREEG', lift: -30 }],
  ['TREEGH1', { name: 'TREEG', lift: -140 }],
  ['TREEGH2', { name: 'TREEG', lift: 40 }],
  ['TREEPH', { name: 'TREEP', lift: 130 }],
  ['TREEPH1', { name: 'TREEP', lift: 125 }],
  ['TREEPH2', { name: 'TREEP', lift: 145 }],
  ['TREEPAH', { name: 'TREEPA', lift: 0 }],
  ['TREEPAH1', { name: 'TREEPA', lift: 145 }],
  ['TREEPAH2', { name: 'TREEPA', lift: 145 }],
  ['TREEWH', { name: 'TREEW', lift: 0 }],
  ['TREEWH1', { name: 'TREEW', lift: -75 }]
])

/** Every model the placed names may be swapped to at some level: what a map's
 * loader reads beside the ones its records name. */
export const swapModels = (placed: Iterable<MapObject['name']>): MapObject['name'][] => {
  const wanted = new Set<MapObject['name']>()
  for (const name of placed) {
    for (const stand of AT_HIGH.get(name) ?? []) wanted.add(stand.name)
    const plain = BELOW_HIGH.get(name)
    if (plain) wanted.add(plain.name)
  }
  return [...wanted]
}

/** The C runtime's `rand` is fifteen bits (0x4AE3E0). */
const RAND_VALUES = 0x8000

export interface TreeSwap {
  /** What the launcher's list says. */
  readonly level: DetailLevel
  readonly networkGame: boolean
  /** The load's own chance: one draw for each tree that has a choice, in the
   * records' order (0x4A7295..0x4A72EB), and none for anything else. */
  readonly random: Random
  /** The names the map's archive has a model for. */
  readonly modelled: ReadonlySet<MapObject['name']>
  readonly patches: Patches
}

/**
 * The map's records as this level builds them, in their own order.
 *
 * The swap never asks whether the archive HAS the "H" model, and four maps'
 * have none (SNAKE, DEMO, DEMO2, EASY): the piece is built with no model, its
 * box standing and nothing drawn (0x45E3DC → 0x45E44E, 0x45E1BD). The exe's
 * own defect, built as it is. `[exe-fix]` The patch `treeModels` leaves such a
 * tree the plain one it was (docs/facts/exe-fixes.md).
 */
export function swapTrees(objects: readonly MapObject[], swap: TreeSwap): MapObject[] {
  const high = battleLevel(swap.level, swap.networkGame) === DetailLevel.High
  const standFor = (name: MapObject['name']): Stand | undefined => {
    if (!high) return BELOW_HIGH.get(name)
    const stands = AT_HIGH.get(name)
    if (stands === undefined) return undefined
    const pick = stands.length === 1 ? 0 : Math.floor(swap.random() * RAND_VALUES) % stands.length
    const stand = stands[pick]
    return swap.patches.treeModels && !swap.modelled.has(stand.name) ? undefined : stand
  }
  return objects.map((object) => {
    const stand = standFor(object.name)
    return stand === undefined ? object : { ...object, name: stand.name, y: object.y + stand.lift }
  })
}
