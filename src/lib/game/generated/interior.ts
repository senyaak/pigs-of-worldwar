// The interior: patches of a further terrain laid on one kind of tile.
//
// `[exe]` `terrain/gen-codes.md` § The interior: 0x4518B0, read whole to
// 0x451A7E, entry by entry; the growth 0x4517D0 (read whole to 0x45188B) and
// the edging 0x451630 (read whole to 0x4517CA).
//
// Pure: the work buffer and the stream in, codes out.

import type { CrtRand } from './crtRand'
import { fitTile } from './fit'
import { bordersOther } from './flood'
import type { GenSettings, InteriorEntry } from './genFile'
import { Code } from './work'
import type { GenWork } from './work'

/** The 64×64 tiles the seeds and the edgings walk. */
const TILES = 64
/** The growth returns once its depth passes this (0x4517D1..0x4517DD). */
const GROWTH_DEPTH = 40
/** A seed is looked for in at most this many draws, a find on the last not counting (0x4519D8..0x4519F3). */
const SEED_DRAWS = 200

/** 0x451890 (read whole to 0x4518A0): terrain t's solid code, t itself for 0 and 1, else `10t − 9`. */
export function solidCode(terrain: number): number {
  return terrain <= 1 ? terrain : 10 * terrain - 9
}

/**
 * The growth, 0x4517D0: for the column offset −1..1 and inside it the row
 * offset −1..1, a neighbour holding `target` takes this tile's code and, when
 * `rand % 100` is under SPREAD, grows on one deeper. No bound is tested: the
 * cells off the grid are the work buffer's own bytes, as in the exe.
 */
function grow(work: GenWork, rand: CrtRand, col: number, row: number, target: number, spread: number, depth: number): void {
  if (depth + 1 > GROWTH_DEPTH) return
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (work.code(col + dc, row + dr) !== target) continue
      work.setCode(col + dc, row + dr, work.code(col, row))
      if (rand.below(100) < spread) grow(work, rand, col + dc, row + dr, target, spread, depth + 1)
    }
  }
}

/**
 * One edging, 0x451630: every tile of 0..63 holding the patch's code next to
 * anything but it or 0xC8 becomes 0xC8 (0x451659..0x451699); `rand % 4` picks
 * the walk — 0 columns and rows up, 1 rows down, 2 columns down, 3 both
 * (0x45169B..0x4517BF) — and every 0xC8 is fitted with the terrain's own
 * pieces, `10(t − 1)` on.
 */
function edge(work: GenWork, rand: CrtRand, joins: readonly number[], code: number): void {
  for (let c = 0; c < TILES; c++) {
    for (let r = 0; r < TILES; r++) {
      if (work.code(c, r) === code && bordersOther(work, c, r, code)) work.setCode(c, r, Code.ToFit)
    }
  }
  const base = Math.trunc(code / 10) * 10
  const walk = rand.below(4)
  const up = (n: number): number[] => Array.from({ length: n }, (_, i) => i)
  const cols = walk < 2 ? up(TILES) : up(TILES).reverse()
  const rows = walk % 2 === 0 ? up(TILES) : up(TILES).reverse()
  for (const c of cols) {
    for (const r of rows) if (work.code(c, r) === Code.ToFit) fitTile(work, rand, joins, c, r, base)
  }
}

/**
 * One entry: TRIES seeds, each a tile drawn (`rand % 64` column, then row,
 * 0x451997, 0x4519AA) until it holds the target's code; the seed takes the
 * patch's code `10t − 9` and grows; then WIGGLY edgings.
 */
function layEntry(work: GenWork, rand: CrtRand, joins: readonly number[], entry: InteriorEntry): void {
  const code = solidCode(entry.terrain)
  const target = solidCode(entry.target)
  for (let k = 0; k < entry.tries; k++) {
    let failed = 0
    let col: number
    let row: number
    for (;;) {
      col = rand.below(TILES)
      row = rand.below(TILES)
      if (work.code(col, row) === target) break
      if (failed++ >= SEED_DRAWS) break
    }
    if (failed >= SEED_DRAWS) continue
    work.setCode(col, row, code)
    grow(work, rand, col, row, target, entry.spread, 0)
  }
  for (let k = 0; k < entry.wiggly; k++) edge(work, rand, joins, code)
}

/** The interior, 0x4518B0: each `INTERIOR` entry in the file's order; none, nothing. */
export function layInterior(work: GenWork, rand: CrtRand, settings: GenSettings): void {
  for (const entry of settings.interior) layEntry(work, rand, settings.joins, entry)
}
