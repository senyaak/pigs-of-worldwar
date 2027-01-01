// Where a generated level's pigs drop in: 0x453980.
//
// `[exe]` `objects/gen-objects.md` § The pigs: 0x453980 (read whole to its
// `ret` at 0x453FAF), called once from 0x4A69A8 after the pigs are made, marks
// a 64×64 busy grid, `64·col + row` over the map's tiles, then gives each pig
// of the list a tile, a turn and a spawn point, and hands the grid on to the
// crates (`crates.ts`).
//
// The tiles are the map's own (`mapCells.ts`): column `(x + 0x4000) >> 9`, row
// the same of z, both running with their axis. The exe's stream here is the C
// runtime's: on one machine 0x453980 reseeds it from the millisecond clock
// first (0x45398A..0x4539A2), in a network game it goes on (`dropStream`).
//
// Pure: the map's cells, the large objects, the pigs and a stream in, the drop
// out. Putting each pig there, its turn and its spawn point are the level
// load's.

import { CrtRand } from './crtRand'
import { sampleHeight } from '../mapCells'
import type { MapCells } from '../mapCells'
import type { MapObject } from '../../formats/pog'

/** Tiles to a side of the busy grid. */
const SIDE = 64
/** The busy grid's byte for tile (col, row): `64·col + row` (0x453A4C..0x453A73, 0x453D4D..0x453D5C). */
export const busyIndex = (col: number, row: number): number => SIDE * col + row

/** The tiles the water and slope tests walk: columns and rows 4..58 (0x4539DA..0x453A91, 0x453B43). */
const TESTED_FROM = 4
const TESTED_TO = 58
/** The border left busy on every side (0x453B69..0x453BBD): only 10..53 stay. */
const BORDER = 10
/** The two water types (`and 0x1F`, then 4 and 0xB, 0x453A11..0x453A1C). */
const WATER_TYPES: ReadonlySet<number> = new Set([4, 0xb])
/** `Map::IsBlocked`'s bit (0x453A3C) and the mine bit (0x453A44) of a tile's flag byte. */
const BLOCKED_BIT = 0x80
const MINE_BIT = 0x40
/** Steeper than this between a tile's corners, in the sampler's units (0x453B32). */
const STEEPEST = 700
/** A free tile is drawn at `rand % 44 + 10` (0x453D2C..0x453D52). */
const DRAW_SPAN = 44
/** Busy draws before the drop steps on instead (0x453D65), and the count the steps stop at (0x453D86). */
const DRAWS = 1000
const STEPS_TO = 0x13e8
/** The turn, `rand % 0xFFF` (0x453EDA..0x453EE5). */
const TURN_SPAN = 0xfff
/** A pig's body stands its box's half-height over the ground (`Pig::GetGroundY` 0x479860, `movement/collision-box.md`). */
const PIG_HALF_HEIGHT = 160

/**
 * The corners a tile's slope is taken at besides its own, and the turns of a
 * mirrored pig's tile: one table, built at 0x4539AB..0x4539C6, each entry
 * (column, row).
 */
const OFFSETS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [1, 1]
]

/** A pig's side, `[pig+0x1E4]`: the list holds each side's pigs together. */
export type PigSide = number

/** Where one pig is dropped, and the spawn point its side keeps of it. */
export interface DroppedPig {
  col: number
  row: number
  /** The tile's centre: `(col − 32)·512 + 256`, the same of z (0x453E68..0x453E77). */
  x: number
  z: number
  /** The body's height there, `Map::SampleHeight` + 160, up-positive (0x453E85). */
  standing: number
  /**
   * The turn drawn for it, 0..4094. `Pig::Turn` is handed it (0x453EF0) and
   * does nothing, the pig being in its parachute state (0x46AF38..0x46AF41;
   * `parachute/generated-drop.md` § The facing). The spawn point keeps x,
   * `standing`, z and this as its yaw (0x453F1C..0x453F64).
   */
  turn: number
}

export interface PigDrop {
  pigs: DroppedPig[]
  /** The busy grid as the crates get it (0x453F93..0x453F9B). */
  busy: Uint8Array
}

/** How the level is mirrored: `[0x52075C]` and the teams `[0x51C568]`. */
export interface Mirroring {
  mirrored: boolean
  teams: number
}

/** The stream the drop draws from: the clock's on one machine, the generator's in a network game (0x45398A..0x4539A2). */
export function dropStream(networkGame: boolean, clockMs: number, generator: CrtRand): CrtRand {
  return networkGame ? generator : new CrtRand(clockMs)
}

function markAround(busy: Uint8Array, col: number, row: number): void {
  for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) busy[busyIndex(col + dc, row + dr)] = 1
}

/**
 * The busy grid before the first pig: water, a wall or a mine with the 3×3
 * round it (step 1), a tile over 700 between its corners (step 2), the
 * border (step 3), and the 2×2 of tiles meeting at each large object
 * (step 4, 0x453BE5..0x453C59).
 */
export function busyGrid(cells: MapCells, objects: readonly MapObject[]): Uint8Array {
  const busy = new Uint8Array(SIDE * SIDE)
  for (let col = TESTED_FROM; col <= TESTED_TO; col++) {
    for (let row = TESTED_FROM; row <= TESTED_TO; row++) {
      const flags = cells.flags(col, row)
      if (WATER_TYPES.has(flags & 0x1f) || (flags & BLOCKED_BIT) !== 0 || (flags & MINE_BIT) !== 0) markAround(busy, col, row)
    }
  }
  for (let col = TESTED_FROM; col <= TESTED_TO; col++) {
    for (let row = TESTED_FROM; row <= TESTED_TO; row++) {
      const corner = (dc: number, dr: number): number => sampleHeight(cells, (col + dc - 32) * 512, (row + dr - 32) * 512)
      const heights = [corner(0, 0), ...OFFSETS.map(([dc, dr]) => corner(dc, dr))]
      if (Math.max(...heights) - Math.min(...heights) > STEEPEST) busy[busyIndex(col, row)] = 1
    }
  }
  for (let t = 0; t < SIDE; t++) {
    for (let b = 0; b < BORDER; b++) {
      busy[busyIndex(t, b)] = 1
      busy[busyIndex(t, SIDE - 1 - b)] = 1
      busy[busyIndex(b, t)] = 1
      busy[busyIndex(SIDE - 1 - b, t)] = 1
    }
  }
  // Every object on a generated level when the pigs drop is a large one, a
  // vehicle or a building (`largeObjects.ts`): the 2×2 arm. It has no props,
  // and its crates come after the pigs.
  for (const object of objects) {
    const col = (Math.trunc(object.x) + 0x4000) >> 9
    const row = (Math.trunc(object.z) + 0x4000) >> 9
    for (const [dc, dr] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) busy[busyIndex(col + dc, row + dr)] = 1
  }
  return busy
}

/** A free tile drawn, or stepped onto after 1001 busy draws (0x453D2C..0x453DB2). */
function freeTile(busy: Uint8Array, rand: CrtRand): [number, number] {
  let count = 0
  let col: number
  let row: number
  for (;;) {
    col = rand.below(DRAW_SPAN) + BORDER
    row = rand.below(DRAW_SPAN) + BORDER
    if (busy[busyIndex(col, row)] === 0) return [col, row]
    if (count++ >= DRAWS) break
  }
  while (busy[busyIndex(col, row)] !== 0) {
    if (count++ >= STEPS_TO) break
    col++
    if (col === SIDE) {
      col = 0
      row++
      if (row === SIDE) row = 0
    }
  }
  return [col, row]
}

/**
 * A mirrored pig's tile: its partner's, from x and z (0x453DB9..0x453E34),
 * turned over by the table, entry 1 in a game of two teams, else entry
 * (teams seen − 1) (0x453E37..0x453E66). Not looked up in the busy grid.
 */
function mirroredTile(partner: DroppedPig, teamsSeen: number, teams: number): [number, number] {
  let col = Math.trunc((partner.x - 256) / 512) + 32
  let row = Math.trunc((partner.z - 256) / 512) + 32
  const entry = teams === 2 ? 1 : teamsSeen - 1
  if (entry < 0 || entry >= OFFSETS.length) throw new Error(`a mirrored side ${teamsSeen} past the table`)
  const [flipCol, flipRow] = OFFSETS[entry]
  if (flipCol === 1) col = SIDE - 1 - col
  if (flipRow === 1) row = SIDE - 1 - row
  return [col, row]
}

/**
 * 0x453980's drop: `sides` is each pig's side in the list's order
 * (`[0x51EE18]` by `[pig+0x168]`), `objects` the large objects on the map.
 */
export function dropPigs(cells: MapCells, objects: readonly MapObject[], sides: readonly PigSide[], mirroring: Mirroring, rand: CrtRand): PigDrop {
  const busy = busyGrid(cells, objects)
  const pigs: DroppedPig[] = []
  let partner: number | null = null
  let teamsSeen = 0
  let lastSide = sides.length > 0 ? sides[0] : 0
  for (const side of sides) {
    // From the second team on, each change pairs the pigs with the list's first (0x453CF0..0x453D10).
    if (mirroring.mirrored && side !== lastSide) {
      partner = 0
      teamsSeen++
    }
    lastSide = side
    const [col, row] = partner === null ? freeTile(busy, rand) : mirroredTile(pigs[partner], teamsSeen, mirroring.teams)
    const x = (col << 9) - 0x3f00
    const z = (row << 9) - 0x3f00
    const standing = sampleHeight(cells, x, z) + PIG_HALF_HEIGHT
    const turn = rand.below(TURN_SPAN)
    busy[busyIndex(col, row)] = 1
    pigs.push({ col, row, x, z, standing, turn })
    // The partner steps on with each pig (0x453F6A..0x453F7E).
    if (partner !== null) partner++
  }
  return { pigs, busy }
}
