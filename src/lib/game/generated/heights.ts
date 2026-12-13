// The generated level's heights: the boxes, the stretch and the smoothing.
//
// `[exe]` `terrain/gen-ground.md` § The heights, initMap's steps 4..9
// (0x45392E..0x453957): the boxes 0x453620, the stretch 0x452050 twice, the
// smoothing 0x452210 three times. `terrain/gen-ground.py` runs these steps in
// the exe and checks this reading against them. The mirrored level's copies
// (§ The mirrored level) are not built: a code never sets MIRRORED, and the
// custom screen that does is not in the remake yet.
//
// Pure: the work buffer and the stream in, heights out.

import type { CrtRand } from './crtRand'
import { CELLS, SIDE } from './work'
import type { GenWork } from './work'

/** The lowest height every stretch and smoothing works from (0x4520A8..0x4520EF, 0x452213..0x45225E). */
export const FLOOR = 1000

/** The ceiling, `[0x4CEB0C] = 4000 + 600·height` (0x453623..0x453649). */
export function ceilingOf(height: number): number {
  return 4000 + 600 * height
}

/**
 * The boxes, 0x453620: two passes of boxes at a random column and row
 * (`rand % 64` each, 0x453754 and 0x45376B), each adding its height to an s×s
 * square of vertices, a column or row past 65 wrapping to 0 (0x451F50).
 */
export function raiseBoxes(work: GenWork, rand: CrtRand, hills: number): void {
  work.words.fill(0, 0, 2 * CELLS) // 0x452010
  const span = 8 * (12 - hills) // 0x45362E..0x453655
  let size = 40 // 0x453668
  while (size > 0) {
    let count = 2 * Math.trunc(span / size) ** 2 // 0x45367A..0x4536AC
    const tall = 2 * size + 1
    while (size >= 10) {
      // 0x4536B8..0x4536DA
      size = Math.trunc(size / 2)
      count *= 4
    }
    for (let k = 0; k < count; k++) {
      const col = rand.below(64)
      const row = rand.below(64)
      for (let i = 0; i < size; i++) {
        for (let j = 0; j < size; j++) {
          const c = (col + i) % SIDE
          const r = (row + j) % SIDE
          work.setHeight(c, r, work.height(c, r) + tall)
        }
      }
    }
    size = Math.trunc((size * 10) / 50) // 0x45385E..0x45387B
  }
}

/**
 * The stretch, 0x452050: every vertex mapped from the grid's lowest..highest
 * onto 1000..ceiling, unsigned, a span of 0 counted as 1 (0x452065..0x4520EF).
 */
export function stretch(work: GenWork, ceiling: number): void {
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < CELLS; i++) {
    lo = Math.min(lo, work.words[i])
    hi = Math.max(hi, work.words[i])
  }
  const span = hi - lo || 1
  for (let i = 0; i < CELLS; i++) {
    work.words[i] = Math.floor(((work.words[i] - lo) * (ceiling - FLOOR)) / span) + FLOOR
  }
}

/**
 * The smoothing, 0x452210: the outer rows and columns set to 1000, the grid
 * copied, and every vertex of 1..64 set to the copy's (2·centre + its eight
 * neighbours) / 10 (0x452213..0x45230B).
 */
export function smooth(work: GenWork): void {
  for (let k = 0; k < SIDE; k++) {
    work.setHeight(k, 0, FLOOR)
    work.setHeight(k, SIDE - 1, FLOOR)
    work.setHeight(0, k, FLOOR)
    work.setHeight(SIDE - 1, k, FLOOR)
  }
  work.copyHeights()
  for (let r = 1; r < SIDE - 1; r++) {
    for (let c = 1; c < SIDE - 1; c++) {
      let sum = work.copied(c, r)
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) sum += work.copied(c + dc, r + dr)
      }
      work.setHeight(c, r, Math.trunc(sum / 10))
    }
  }
}

/** initMap's height steps in order: the boxes, the stretch twice, the smoothing three times. */
export function buildHeights(work: GenWork, rand: CrtRand, height: number, hills: number): void {
  raiseBoxes(work, rand, hills)
  // 0x452100 between the two stretches only logs: its one arm needs `[0x520758]`, never set.
  stretch(work, ceilingOf(height))
  stretch(work, ceilingOf(height))
  for (let pass = 0; pass < 3; pass++) smooth(work)
}

