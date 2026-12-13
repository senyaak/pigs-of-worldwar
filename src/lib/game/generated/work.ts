// The level generator's work buffer: the heights, their copy, the code and
// turn grids, laid out as the exe lays them.
//
// `[exe]` `terrain/gen-file.md` § The work buffer: 66×66 dwords of heights at
// +0, their copy at +0x4410, 66×66 code bytes at +0x8820 and turn bytes at
// +0x9924, tile (c, r) at `+0x8863 + c + 66r` (a border of one cell round the
// 64×64 tiles). The grids are kept as ONE buffer on purpose: the exe's own
// index arithmetic runs off their edges — a coast tile of row 64 writes its
// neighbours into the turn grid (`terrain/gen-codes.md` § Fitting water), a
// neighbour of column 64 is the next row's column −1, and the interior's
// growth tests no bound (0x4517D0) — and the remake reaches the same bytes.
//
// Pure: no I/O. The exe's buffer is an uncleared malloc, but every byte the
// generator reads is written first (`terrain/gen-ground.md` § Reads before
// writes); this one starts at 0, as `tools/xemu.py`'s does.

/** Vertices and code cells to a side. */
export const SIDE = 66
/** Cells in one 66×66 grid. */
export const CELLS = SIDE * SIDE

/** Byte offsets in the work buffer (`terrain/gen-file.md` § The work buffer). */
export const HEIGHTS_AT = 0
export const COPY_AT = 0x4410
export const CODES_AT = 0x8820
export const TURNS_AT = 0x9924
/** The code grid's tile (0, 0): row + 1, column + 1 past its base. */
const TILE_ORIGIN = CODES_AT + 0x43
/** Past the turn grid, room for the reads its row 65 makes (zeroes, as the emulator's). */
const WORK_BYTES = 0xc000

/** Codes with a meaning of their own (`terrain/gen-codes.md` § What a code means). */
export enum Code {
  /** terrain 1's piece 0: terrain 0 all over, the high ground. */
  High = 0,
  /** The flood's plain tile, terrain 2's piece 1 (0x451D7C). */
  Flood = 0xb,
  /** Blocking in's marks for 0 and 1 within one pass. */
  MarkHigh = 100,
  MarkLow = 101,
  /** To be fitted: a coast or an edge. */
  ToFit = 0xc8,
  /** Empty (0x450E10). */
  Empty = 0xff
}

export class GenWork {
  readonly mem = new Uint8Array(WORK_BYTES)
  /** The heights and their copy, dword by dword over the same bytes. */
  readonly words = new Int32Array(this.mem.buffer, 0, (TURNS_AT >> 2) + 1)

  /** The byte index of tile (c, r)'s code: the exe's own `+0x8863 + c + 66r`, whatever c and r are. */
  static cell(c: number, r: number): number {
    return TILE_ORIGIN + c + SIDE * r
  }

  code(c: number, r: number): number {
    return this.mem[GenWork.cell(c, r)]
  }

  setCode(c: number, r: number, code: number): void {
    this.mem[GenWork.cell(c, r)] = code
  }

  /** A cell's turn lies 0x1104 bytes past its code. */
  turn(c: number, r: number): number {
    return this.mem[GenWork.cell(c, r) + TURNS_AT - CODES_AT]
  }

  setTurn(c: number, r: number, turn: number): void {
    this.mem[GenWork.cell(c, r) + TURNS_AT - CODES_AT] = turn
  }

  /** Vertex (c, r)'s height, the dword at `4·(66r + c)`. */
  height(c: number, r: number): number {
    return this.words[c + SIDE * r]
  }

  setHeight(c: number, r: number, h: number): void {
    this.words[c + SIDE * r] = h
  }

  /** The copy's vertex (c, r), `+0x4410 + 4·(66r + c)`. */
  copied(c: number, r: number): number {
    return this.words[CELLS + c + SIDE * r]
  }

  /** The whole height grid into the copy. */
  copyHeights(): void {
    this.words.copyWithin(CELLS, 0, CELLS)
  }

  /**
   * 0x450E10: the code and turn grids filled with 0xFF (0x450E16..0x450E42).
   * Its third block, 0xFF over +0xDAE0, is never read (`terrain/gen-file.md`).
   */
  clearCodes(): void {
    this.mem.fill(Code.Empty, CODES_AT, TURNS_AT + CELLS)
  }
}
