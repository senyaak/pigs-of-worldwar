// The dry ground's two bands: the high ground, blocking in, and joining.
//
// `[exe]` `terrain/gen-codes.md` § The order of the code passes: in initTex
// 0x451E30 after the flood, the high ground (0x451E4E..0x451F17), then blocking
// in 0x4512E0 until it answers 1 (0x451F19..0x451F29), then joining 0x451260
// until it answers 1 (0x451F2B..0x451F3B).
//
// Pure: the work buffer and the stream in, codes out.

import type { CrtRand } from './crtRand'
import { fitTile } from './fit'
import { CELLS, Code } from './work'
import type { GenWork } from './work'

/** The 64×64 tiles every pass here walks, column by column. */
const TILES = 64

/**
 * The high ground: T = max − (max − min)/12 over the whole height grid
 * (0x451E5E..0x451EAC: the multiply by 0x2AAAAAAB is a sixth and the `sar 1`
 * after it halves that again; `terrain/gen-codes.md` § The order of the code passes, 0x451E97..0x451E99); a tile whose vertex (col, row) is over T and whose code
 * is still empty becomes code 0 with turn `rand % 8` (0x451EBE..0x451EF7).
 */
export function highGround(work: GenWork, rand: CrtRand): void {
  let lo = work.words[0]
  let hi = work.words[0]
  for (let i = 0; i < CELLS; i++) {
    lo = Math.min(lo, work.words[i])
    hi = Math.max(hi, work.words[i])
  }
  const top = hi - Math.trunc((hi - lo) / 12)
  for (let c = 0; c < TILES; c++) {
    for (let r = 0; r < TILES; r++) {
      if (work.height(c, r) > top && work.code(c, r) === Code.Empty) {
        work.setCode(c, r, Code.High)
        work.setTurn(c, r, rand.below(8))
      }
    }
  }
}

/**
 * 0x450D40's neighbours, (column, row): seven cells, (+1, 0) twice and
 * never (−1, +1) (its table 0x450D52..0x450DA2).
 */
const SEVEN: readonly (readonly [number, number])[] = [
  [-1, -1],
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1]
]

/** Whether one of 0x450D40's neighbours holds `code` (codes 0..7 only are flagged). */
function nearSeven(work: GenWork, col: number, row: number, code: number): boolean {
  return SEVEN.some(([dc, dr]) => work.code(col + dc, row + dr) === code)
}

/** 0x450C80: whether one of the eight neighbours holds `code` (read whole to 0x450D3E). */
function nearEight(work: GenWork, col: number, row: number, code: number): boolean {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) if ((dc !== 0 || dr !== 0) && work.code(col + dc, row + dr) === code) return true
  }
  return false
}

/**
 * One pass of blocking in, 0x4512E0 (read whole to 0x4514DB): a 1 next to a 0,
 * or a 0 next to a 1, is emptied; an empty tile becomes 0xC8 between a 0 and a
 * 1, a mark of 0 or 1 next to its own kind, or, on `rand % 20` of 0 with
 * nothing round it, a new mark (`rand % 3`: 0 a 0, else a 1); a mark gets the
 * turn `rand % 8`. After the grid the marks become their codes
 * (0x45149D..0x4514CE). Answers whether no tile was empty.
 */
export function blockIn(work: GenWork, rand: CrtRand): boolean {
  let done = true
  for (let c = 0; c < TILES; c++) {
    for (let r = 0; r < TILES; r++) {
      const high = nearSeven(work, c, r, Code.High)
      const low = nearSeven(work, c, r, 1)
      const markedHigh = nearEight(work, c, r, Code.MarkHigh)
      const markedLow = nearEight(work, c, r, Code.MarkLow)
      if (high && work.code(c, r) === 1) work.setCode(c, r, Code.Empty)
      if (low && work.code(c, r) === Code.High) work.setCode(c, r, Code.Empty)
      if (work.code(c, r) !== Code.Empty) continue
      done = false
      if (high && low) {
        work.setCode(c, r, Code.ToFit)
        continue
      }
      let mark: number | null = null
      if (high && !markedLow) mark = Code.MarkHigh
      else if (!high && low && !markedHigh) mark = Code.MarkLow
      else if (rand.below(20) === 0 && !high && !low && !markedHigh && !markedLow) {
        mark = rand.below(3) === 0 ? Code.MarkHigh : Code.MarkLow
      }
      if (mark === null) continue
      work.setCode(c, r, mark)
      work.setTurn(c, r, rand.below(8))
    }
  }
  for (let c = 0; c < TILES; c++) {
    for (let r = 0; r < TILES; r++) {
      const code = work.code(c, r)
      if (code >= Code.MarkHigh && code < Code.ToFit) work.setCode(c, r, code - 100)
    }
  }
  return done
}

/**
 * One pass of joining, 0x451260 (read whole to 0x4512D4): every tile of
 * 0..63 that is 0xC8 or empty fitted with terrain 1's pieces, column by
 * column (0x451281..0x4512A8). Answers whether it found none.
 */
export function join(work: GenWork, rand: CrtRand, joins: readonly number[]): boolean {
  let done = true
  for (let c = 0; c < TILES; c++) {
    for (let r = 0; r < TILES; r++) {
      const code = work.code(c, r)
      if (code === Code.ToFit || code === Code.Empty) {
        fitTile(work, rand, joins, c, r, 0)
        done = false
      }
    }
  }
  return done
}

/** The high ground, then blocking in and joining each until it answers 1. */
export function buildBands(work: GenWork, rand: CrtRand, joins: readonly number[]): void {
  highGround(work, rand)
  while (!blockIn(work, rand));
  while (!join(work, rand, joins));
}
