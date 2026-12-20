// WHAT THE MAP'S OBJECTS PUT ON THE COMPUTER'S PATH GRID — the two switches
// of the exe's path object, decided per record: the object switch 0x461CF9
// that builds the grid once (`ai/path-search.md` § What marks a cell) and the
// per-search rings of 0x462530 (§ The other pigs).
//
// The exe switches on the body type and, for scenery, on the record's index in
// the object name table at 0x4D9680 (`objects/name-table.md`). The groups are
// written out below by name: a record's kind is the FIRST index whose name
// matches (0x4A6D20), so CRATE4 is a pickup, and every name between
// START_OF_SCENERY and END_OF_SCENERY is scenery but the two birds the loader
// drops (75, 76; lib/game/breakable.ts has the loader's lines). A name the
// table does not hold (two SHEEP1 records over the 61 maps) is no object the
// path object sees.
//
// Pure: records in, marks out.

import type { MapObject } from '../formats/pog'
import { isSpawnMarker } from './spawns'
import type { GridMark } from './searchGrid'
import { GRID_OFFSET } from './searchGrid'
import type { SearchRing } from './pathSearch'
import { builtHalves } from './breakableBox'
import { PIG_CORNER_RADIUS } from './pigBox'
import type { Decoy } from './hide'

/** Body type 0x1359 — kinds 1..9 (BUNKER rides with the buildings): marked per
 * search, never when the grid is built. */
const BUILDINGS = new Set(['BIG_GUN', 'M_TENT1', 'M_TENT2', 'PILLBOX', 'SHELTER', 'TENT_S', 'BUNKER'])

/** Body type 0x1358 — kinds 445..451, by `[obj+0xA4]` 0..6. 5 and 6 fly and
 * are never in the way (0x462600..0x462608). */
const VEHICLES = ['AMLAUNCH', 'AM_TANK', 'BOAT', 'TANK', 'CARRY', 'AIRSHIP1', 'PP1']
const FLYING = new Set(['AIRSHIP1', 'PP1'])

/** Body type 0x135B — kinds 20..25, `[obj+0x80]` 0..5. PROPOINT (3) rings
 * the grid when it is built (0x461E3B); PROPOINT, DRUM and DRUM2 (3..5) ring
 * it for every search (0x4625C8..0x4625DD). */
const PICKUPS = ['CRATE1', 'CRATE2', 'CRATE4', 'PROPOINT', 'DRUM', 'DRUM2']

/** Everything that marks nothing: the gun barrels (0x1361), the animals
 * (0x1362), and the two birds the loader never makes (75, 76). */
const NOTHING = new Set([
  'BIGBAR', 'BUNKGUN', 'PILLBAR', 'AMPHGUN', 'B_GUN', 'TANBAR',
  'FISH', 'BYRD2', 'BEE', 'BUTTFLY',
  'BYRD21', 'BYRD22',
  'SHEEP1'
])

/** The bridge pieces of 0x461D82 (`[obj+0x84]` − 2 = 0, 4, 5, 9) and of
 * 0x461D43 (2, 7), through the bytes at 0x46228C. */
const BRIDGE_ENDS = new Set(['BRIDG_C2', 'BRID2_C1', 'BRID2_C2', 'D_BRID'])
const BRIDGE_SPANS = new Set(['BRIDGE_S', 'BRID2_S'])

/** The floors and roofs of the S1 and ST building sets (`[obj+0x84]` − 2 =
 * 108..120, 143..155): 0x461D28, a ring of the corner radius once loose. */
const FLOORS = /^(S1|ST)(F0[1-6]PPP|R0[1-6]PPP|R01PP2)$/

/** Whether this model is one of the floors and roofs the arm 0x461D28 asks
 * `[obj+0x89]` of. */
export const isFloor = (name: string): boolean => FLOORS.test(name.toUpperCase())

/** The record's half-extents, x 32 its fields 8, 9 and 10 (0x4AA942..0x4AA990
 * → 0x405650; `ai/path-search.md` § What marks a cell). */
const halves = (object: MapObject): [number, number, number] => [
  object.fields[8] * 32,
  object.fields[9] * 32,
  object.fields[10] * 32
]

/** `[shape+0xC]`: the corner radius, `sqrt(a² + b² + c²)`, made whole by
 * truncating (`movement/collision-box.md`, 0x4AE390). */
export const cornerOf = (object: MapObject): number => {
  const [a, b, c] = halves(object)
  return Math.trunc(Math.sqrt(a * a + b * b + c * c))
}

/** A pig's, 195: its box's 195.96 (0x4056E2; lib/game/pigBox.ts) made whole, the
 * size the grid is built with (0x461C1D..0x461C33) and the ring of every other
 * pig, 323 with the search's 0x80 (`ai/path-search.md` § The other pigs). */
export const PIG_CORNER = Math.trunc(PIG_CORNER_RADIUS)

const upper = (object: MapObject): string => object.name.toUpperCase()

const isMarkedScenery = (name: string): boolean =>
  !BUILDINGS.has(name) && !VEHICLES.includes(name) && !PICKUPS.includes(name) && !NOTHING.has(name)

/** The arm 0x461DE4's radius: 1.4 × the larger half-extent in x and z,
 * truncated (0x461E14..0x461E36). */
const sceneryRadius = (halfX: number, halfZ: number): number => Math.trunc((14 * Math.max(halfX, halfZ)) / 10)

/**
 * **What the grid is built with** — one mark per record the object switch
 * 0x461CF9 marks (`ai/path-search.md`, the two tables under § What marks a
 * cell). `objects` are the records on the map now: a broken or collected one
 * is not drawn and not in the list. `loose` are the records whose
 * `[obj+0x89]` is 0 (lib/game/pathField.ts).
 */
export function gridMarks(objects: readonly MapObject[], loose: ReadonlySet<MapObject['id']>): GridMark[] {
  const marks: GridMark[] = []
  for (const object of objects) {
    if (isSpawnMarker(object)) continue
    const name = upper(object)
    const x = object.x + GRID_OFFSET
    const z = object.z + GRID_OFFSET
    if (name === 'PROPOINT') {
      marks.push({ kind: 'ring', x, z, radius: cornerOf(object) })
      continue
    }
    if (!isMarkedScenery(name)) continue
    if (BRIDGE_SPANS.has(name)) {
      marks.push({ kind: 'deckOrRing', x, y: object.y, z, radius: cornerOf(object) })
    } else if (BRIDGE_ENDS.has(name)) {
      marks.push({ kind: 'deckAndRing', x, y: object.y, z, radius: cornerOf(object) })
    } else if (isFloor(name)) {
      // Only once `[obj+0x89]` is 0 (0x461D28..0x461D30): a floor or roof as
      // the map places it is no ring (`ai/path-search.md` § Which floors and
      // roofs are rings).
      if (loose.has(object.id)) marks.push({ kind: 'ring', x, z, radius: cornerOf(object) })
    } else {
      // The rest of the scenery: 1.4 × the larger half-extent in x and z
      // (0x461DE4..0x461E38).
      const [a, , c] = halves(object)
      marks.push({ kind: 'ring', x, z, radius: sceneryRadius(a, c) })
    }
  }
  return marks
}

/**
 * **The breakables built during the battle, on the grid** — HIDE's decoys and
 * a dead pig's boots, each made by the constructor 0x48D000, which the switch
 * sends to 0x461DE4 like the rest of the scenery, at the box its kind is built
 * with rather than any record's (`ai/path-search.md` § The other pigs;
 * `objects/breakable-box.md`): the boots, kind 1, a ring of 1.4 × 64.
 */
export function builtMarks(pieces: readonly Pick<Decoy, 'model' | 'x' | 'z'>[]): GridMark[] {
  return pieces.map((piece) => ({
    kind: 'ring',
    x: Math.trunc(piece.x) + GRID_OFFSET,
    z: Math.trunc(piece.z) + GRID_OFFSET,
    radius: sceneryRadius(...builtHalves(piece.model))
  }))
}

/**
 * **What is ringed for the length of each search** (0x462530): every drawn
 * pig, vehicle and building but the acting pig, what it is inside
 * (0x4625F2), the search's keep (0x4625FA) and the flying vehicles, and every
 * PROPOINT, DRUM and DRUM2. `pigs` are the other pigs, the acting one and a
 * pig kept already left out; `kept` is a building or vehicle kept
 * (lib/game/pathSearch.ts, `SearchKeep`).
 */
export function searchRings(
  objects: readonly MapObject[],
  pigs: readonly { x: number; z: number }[],
  inside: MapObject['id'] | null,
  kept: MapObject['id'] | null = null
): SearchRing[] {
  const rings: SearchRing[] = pigs.map((pig) => ({
    x: Math.trunc(pig.x) + GRID_OFFSET,
    z: Math.trunc(pig.z) + GRID_OFFSET,
    radius: PIG_CORNER
  }))
  for (const object of objects) {
    if (object.id === inside || object.id === kept) continue
    const name = upper(object)
    const rung =
      BUILDINGS.has(name) ||
      (VEHICLES.includes(name) && !FLYING.has(name)) ||
      name === 'PROPOINT' ||
      name === 'DRUM' ||
      name === 'DRUM2'
    if (rung) rings.push({ x: object.x + GRID_OFFSET, z: object.z + GRID_OFFSET, radius: cornerOf(object) })
  }
  return rings
}
