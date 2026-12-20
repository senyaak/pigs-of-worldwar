// THE COMPUTER'S PATH GRID — the 50 × 50 words the exe's path object builds
// round the acting pig before it searches (`ai/path-search.md` § The grid at
// 0x51D7C8, § Building it: 0x461B80).
//
// A word per tile of 512, tiles 7..56 each way. Its low byte is what blocks:
// a count of object marks (0x000F), a mine or the grid's own rim (0x0010),
// tile type 0xB (0x0020), the water bit (0x0040) and a wall (0x0080). A deck
// (0x8000) passes whatever its low byte says. The search (lib/game/
// pathSearch.ts) reads nothing else of the world.
//
// The words are addressed the way the exe addresses them, `50·tz + tx` from
// 0x51D4FE, so tile (7, 7) is word 357 and (56, 56) word 2856 — and the store
// runs on past both ends, because the search's copy-out and its last pop
// AND a word or two outside the grid (`ai/path-search.md` § What it leaves
// in the grid). Those strays land here and nowhere else.
//
// Coordinates are the exe's: world x, z + 0x4000, so 0..0x8000 spans the
// map's 64 tiles. The remake's world x, z are the exe's own
// (lib/formats/pmg.ts, `TerrainBlock.z`; lib/formats/pog.ts keeps the file's
// z), so the offset is the whole conversion.
//
// Pure: data in, words out.

/** The first and last tile of the grid, each way (0x461FB9..0x461FE7). */
export const GRID_FIRST = 7
export const GRID_LAST = 56

/** A tile, in world units, and the offset that puts the map at 0..0x8000
 * (0x44A1C3, 0x44A1C9). */
export const TILE = 512
export const GRID_OFFSET = 0x4000

/** The word bits (`ai/path-search.md`, the table under § The grid). */
export const MARKS = 0x000f
export const MINE = 0x0010
export const SWAMP = 0x0020
export const WATER = 0x0040
export const WALL = 0x0080
export const ON_PATH = 0x0100
export const REACHED = 0x0800
export const WADE = 0x4000
export const DECK = 0x8000

/** The word of tile (tx, tz) — `0x51D4FE + 2·(50·tz + tx)`, as an index. */
export const wordOf = (tx: number, tz: number): number => tz * 50 + tx

/** Whether a word is one of the grid's own 2500, tile (7, 7) to tile (56, 56)
 * one row after the other. A tile past the first or the last COLUMN still
 * names one, in the row beside its own. */
const inGrid = (at: number): boolean => at >= wordOf(GRID_FIRST, GRID_FIRST) && at <= wordOf(GRID_LAST, GRID_LAST)

/** Every word an index of two bytes can name (the stray ANDs reach 255·50 +
 * 255), so a stray never leaves the store. */
const WORDS = 256 * 50 + 256

/**
 * What every reader of a cell asks, and the same two instructions everywhere
 * (0x4627B7..0x4627C7, 0x463476..0x46347D, 0x4638F5..0x463900): a low byte
 * set, and no deck.
 */
export const blocked = (word: number): boolean => (word & 0xff) !== 0 && (word & DECK) === 0

/** The grid, and the two deck tables beside it (0x51EB8C rows, 0x51ECAC
 * columns): 1 where three or more deck cells run in a row or a column. */
export interface SearchGrid {
  words: Uint16Array
  deckRows: Uint8Array
  deckCols: Uint8Array
}

export const emptyGrid = (): SearchGrid => ({
  words: new Uint16Array(WORDS),
  deckRows: new Uint8Array(64),
  deckCols: new Uint8Array(64)
})

const clamp49 = (v: number): number => (v < 0 ? 0 : v > 49 ? 49 : v)

/** One mark up or down on grid cell (col, row), 0..49 each, the count held
 * to 0..15. */
const nibble = (grid: SearchGrid, col: number, row: number, up: boolean): void => {
  const at = wordOf(col + GRID_FIRST, row + GRID_FIRST)
  const word = grid.words[at]
  const count = word & MARKS
  grid.words[at] = (word & ~MARKS) | (up ? Math.min(count + 1, 15) : Math.max(count - 1, 0))
}

/**
 * **One object's mark: the ring 0x4629A0** (`ai/path-search.md` § One
 * object's mark). A midpoint circle of radius r + 0x80 round (x, z), one unit
 * a step; the four points on the axes first, then the eight octant points of
 * a step only when the tile of the offsets changes. So a ring under 512 marks
 * only those four points: a tree, a bush or a pig fences the tiles about half
 * a tile out from it along x and z, and a large ring is hollow.
 */
export function ring(grid: SearchGrid, x: number, z: number, r: number, up: boolean): void {
  const R = r + 0x80
  const first: [number, number][] = [
    [x >> 9, (R + z) >> 9],
    [x >> 9, (z - R) >> 9],
    [(R + x) >> 9, z >> 9],
    [(x - R) >> 9, z >> 9]
  ]
  for (const [cx, cz] of first) nibble(grid, clamp49(cx - GRID_FIRST), clamp49(cz - GRID_FIRST), up)
  if (R <= 0) return
  let X = 0
  let Y = R
  let d = 1 - R
  let ddx = 3
  let ddy = 5 - 2 * R
  let pxt = 0
  let pyt = R >> 9
  for (;;) {
    if (d < 0) {
      d += ddx
      ddx += 2
      ddy += 2
    } else {
      d += ddy
      ddy += 4
      ddx += 2
      Y -= 1
    }
    X += 1
    const xt = X >> 9
    if (!(xt === pxt && Y >> 9 === pyt)) {
      const points: [number, number][] = [
        [x + X, z + Y],
        [x + X, z - Y],
        [x - X, z - Y],
        [x - X, z + Y],
        [x + Y, z + X],
        [x + Y, z - X],
        [x - Y, z - X],
        [x - Y, z + X]
      ]
      for (const [cx, cz] of points) {
        nibble(grid, clamp49((cx >> 9) - GRID_FIRST), clamp49((cz >> 9) - GRID_FIRST), up)
      }
      pxt = xt
      pyt = Y >> 9
    }
    if (!(Y > X)) break
  }
}

/**
 * What one map object puts on the grid when it is built — the arm of the
 * object switch 0x461CF9 it takes (`ai/path-search.md` § What marks a cell),
 * already decided (lib/game/searchMarks.ts). Coordinates the exe's, y the
 * body's height in the records' up-positive units.
 */
export type GridMark =
  /** A ring of `radius` (0x461E52, 0x461E3B, 0x461D28, 0x461DE4). */
  | { kind: 'ring'; x: number; z: number; radius: number }
  /** BRIDGE_S, BRID2_S (0x461D43): a deck under its origin when the pig
   * stands above it, a ring of `radius` otherwise. */
  | { kind: 'deckOrRing'; x: number; y: number; z: number; radius: number }
  /** BRIDG_C2, BRID2_C1, BRID2_C2, D_BRID (0x461D82): a deck under its origin
   * when the pig stands above it; then, unless the piece is higher than the
   * pig's y + size, a ring of `radius` + 0x100. */
  | { kind: 'deckAndRing'; x: number; y: number; z: number; radius: number }

/** The pig the grid is built round (0x461B8C..0x461C42). */
export interface GridActor {
  /** Its x, z + 0x4000 — the path's start (0x461A51). */
  x: number
  z: number
  /** Its body's height, records' up-positive units — what a bridge piece is
   * compared with (0x461D4B..0x461D57). */
  y: number
  /** Its `[shape+0xC]`, the corner radius of its box: 195 for a pig's 160 × 320
   * × 160 (`movement/collision-box.md`, 0x4056E2). */
  size: number
  /** `[pig+0x19C]`, 0..16 (`skills/class-records.md`). */
  rank: number
  /** Sitting in a vehicle (`[pig+0x2EC]` = 3): it never marks a deck
   * (0x461C37..0x461C42). */
  inVehicle: boolean
}

/**
 * **The grid, built: 0x461A40 on the acting pig** — 0x461B80 (the objects,
 * the tiles, the mine pass, the deck tables, the start cell) and then the
 * fill 0x462750.
 *
 * `flags(tx, tz)` is the map's tile flag byte for tile (tx, tz), the cell at
 * row 63 − tz (0x461EBC..0x461ED6). `players` is `[0x5206F0]`.
 */
export function buildGrid(
  flags: (tx: number, tz: number) => number,
  marks: readonly GridMark[],
  actor: GridActor,
  players: number
): SearchGrid {
  const grid = emptyGrid()
  const { words } = grid
  const above = (y: number): boolean => !actor.inVehicle && actor.y - actor.size >= y
  for (const mark of marks) {
    switch (mark.kind) {
      case 'ring':
        ring(grid, mark.x, mark.z, mark.radius, true)
        break
      case 'deckOrRing':
        if (above(mark.y)) words[wordOf(mark.x >> 9, mark.z >> 9)] |= DECK
        else ring(grid, mark.x, mark.z, mark.radius, true)
        break
      case 'deckAndRing':
        if (above(mark.y)) words[wordOf(mark.x >> 9, mark.z >> 9)] |= DECK
        if (actor.size + actor.y >= mark.y) ring(grid, mark.x, mark.z, mark.radius + 0x100, true)
        break
    }
  }

  // The tiles (0x461EA8..0x462064). The water bit is a wall to everyone but
  // the commando and the heroes in a game of one player, who wade it
  // (0x461F12..0x461F50).
  const wades = (actor.rank === 4 || actor.rank >= 14) && players <= 1
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      const at = wordOf(tx, tz)
      let word = words[at]
      if (word & DECK) {
        // A deck's cell loses one mark and gets no tile bits (0x461FF0).
        words[at] = (word & ~MARKS) | Math.max((word & MARKS) - 1, 0)
        continue
      }
      const flag = flags(tx, tz)
      if (flag & 0x80) word |= WALL
      if (flag & 0x20) word |= wades ? WADE : WATER
      if (flag & 0x40) word |= MINE
      if ((flag & 0x1f) === 0xb) word |= SWAMP
      if (tx === GRID_FIRST || tx === GRID_LAST || tz === GRID_FIRST || tz === GRID_LAST) word |= MINE
      words[at] = word
    }
  }

  // The mine pass (0x46206A..0x46218D), skipped for the commando, the
  // engineer family and the two top heroes: a lone mine tile is forgotten and
  // a field of them thickens. It reads its own writes as it goes.
  if (!((actor.rank >= 4 && actor.rank <= 7) || actor.rank > 14)) {
    for (let tz = 8; tz < 56; tz++) {
      for (let tx = 8; tx < 56; tx++) {
        if (!(words[wordOf(tx, tz)] & MINE)) continue
        let count = 0
        for (let dz = -1; dz <= 1; dz++) {
          for (let dx = -1; dx <= 1; dx++) if (words[wordOf(tx + dx, tz + dz)] & MINE) count++
        }
        if ((tx + tz) & 1 && count > 4) {
          for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
            words[wordOf(tx + dx, tz + dz)] |= MINE
          }
        } else if (count === 1) {
          words[wordOf(tx, tz)] &= ~MINE
        }
      }
    }
  }

  // The deck tables (0x462193..0x462226): three deck cells in a run.
  for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
    let run = 0
    for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
      run = words[wordOf(tx, tz)] & DECK ? run + 1 : 0
      if (run > 2) grid.deckRows[tz] = 1
    }
  }
  for (let tx = GRID_FIRST; tx <= GRID_LAST; tx++) {
    let run = 0
    for (let tz = GRID_FIRST; tz <= GRID_LAST; tz++) {
      run = words[wordOf(tx, tz)] & DECK ? run + 1 : 0
      if (run > 2) grid.deckCols[tx] = 1
    }
  }

  // The start cell, 0x462330: the tile bits never block a pig's own cell,
  // and one object mark comes off it — so two marks leave it blocked and the
  // search cannot set off. The mark comes off the cell nearest the start
  // (0x462373..0x4623C0): its own, but for a pig past the rim
  // (`ai/path-rim.md` § The start's cell).
  const tx = actor.x >> 9
  const tz = actor.z >> 9
  const start = wordOf(tx, tz)
  if (!(words[start] & DECK)) words[start] &= 0xff0f
  if (words[start] & MARKS) nibble(grid, clamp49(tx - GRID_FIRST), clamp49(tz - GRID_FIRST), false)

  fill(grid, actor.x, actor.z)
  return grid
}

/**
 * **The fill 0x462750** (`ai/path-search.md` § The fill): a scanline flood
 * from the start's tile, a stack of at most 128 seeds, setting `REACHED` on
 * every cell it gets to. It runs once, before any pig is marked.
 *
 * From a start on the rim's first or last row, or past it, the exe's fill
 * leaves the grid and runs on over the game's other memory beside it
 * (`ai/path-rim.md`). None of that memory is here, and nothing in it leads
 * back: the rim's words stop the fill from outside too (0x4627B7..0x4627C7).
 * So it never enters a word beside the grid — but such a word takes a seed's
 * place on the stack as in the exe, which fills the ground inside with one
 * seed fewer from a start on the last row (§ The stack).
 */
export function fill(grid: SearchGrid, x: number, z: number): void {
  const { words } = grid
  const seeds = (at: number): boolean => !inGrid(at) || !blocked(words[at])
  const enters = (at: number): boolean => inGrid(at) && !blocked(words[at]) && !(words[at] & REACHED)
  const stack: [number, number][] = [[x >> 9, z >> 9]]
  const scan = (col: number, row: number, step: 1 | -1): void => {
    let up = false
    let down = false
    let c = col
    while (enters(wordOf(c, row))) {
      words[wordOf(c, row)] |= REACHED
      if (seeds(wordOf(c, row + 1))) {
        if (!up && stack.length < 0x80) {
          stack.push([c, row + 1])
          up = true
        }
      } else up = false
      if (seeds(wordOf(c, row - 1))) {
        if (!down && stack.length < 0x80) {
          stack.push([c, row - 1])
          down = true
        }
      } else down = false
      c += step
    }
  }
  for (let seed = stack.pop(); seed !== undefined; seed = stack.pop()) {
    const [col, row] = seed
    scan(col, row, 1)
    // The left scan starts at x − 1 whatever the right one found (0x462895).
    scan(col - 1, row, -1)
  }
}
