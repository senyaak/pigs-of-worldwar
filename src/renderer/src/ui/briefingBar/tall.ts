// THE TALL BAR: what the briefing bar drops in as when it carries the strength
// strip instead of a line (`turns/strength-strip.md` § The tall bar, 0x45E7BA..
// 0x45E92B; `tutorial/bar.md` in the disasm repo).
//
// Every piece is 64 × 64 and taken from the bar's own sprite range,
// `[0x520668]+0x3FC`, which is `TBOXTIMS.MAD` in its archive's order:
// `npro2`, `npro1`, `npro4`, `npro3` (`tutorial/tbox-order.py`). So the caps,
// sprite +0, are `npro2`, and the tiles, sprite +1, are `npro1`; the short
// bar's `npro4` caps and `npro3` tiles are +2 and +3.

import type { Sprite, SpriteSet } from '../sprites'

/** The tall bar's drop, H = 0x69 where a line's is 0x2D (0x45E7C1). */
export const TALL_DROP = 105
/** Every piece's y is `curve · 105 / 100 − 105 − 5`, so −5 at rest
 * (0x45E7F5..0x45E82F). */
const PIECE_Y = TALL_DROP + 5
/** The caps hang 64 off the bar's left end and from its right end; the four
 * tiles start at its left end, 64 apart (0x45E7ED..0x45E7FC, 0x45E852,
 * 0x45E8E2..0x45E8EE). */
const PIECE = 64
const TILES = 4

/** A piece's y at a step of the drop-in curve, in whole pixels as the exe's
 * integer sum has it. */
export const tallPieceY = (percent: number): number => Math.trunc((percent * TALL_DROP) / 100) - PIECE_Y

/**
 * The tall bar's pieces at the bar's ends `left` and `right` (`[bar+8]`,
 * `[bar+0xC]`). The exe hands them to the sort list as left cap (flags 0x105),
 * right cap (0x101), then the tiles; they are drawn here the way the short
 * bar's are (ui/briefingBar.ts): the tiles first and a cap over each end, the
 * left one mirrored.
 */
export const drawTallBar = (
  art: SpriteSet,
  left: number,
  right: number,
  percent: number,
  blit: (sprite: Sprite, x: number, y: number, mirrored?: boolean) => void
): void => {
  const y = tallPieceY(percent)
  const tile = art.get('npro1')
  const cap = art.get('npro2')
  for (let i = 0; i < TILES; i++) blit(tile, left + PIECE * i, y)
  blit(cap, left - PIECE, y, true)
  blit(cap, right, y)
}
