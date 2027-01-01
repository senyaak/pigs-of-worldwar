// HOW A DAMAGE NUMBER LIES ON THE SCREEN: its digits, one square each in pixels round the
// pixel its particle is in, over the world and shrinking with the distance
// (lib/game/damage.ts has the number, three/damageNumbers.ts draws it).
//
// `[exe]` The number's particle, type 0x23, is the one the draw does not hand the library as
// a square of the world: it has its point worked out on the screen and prints the value in
// the digits of `EXPLTIMS.MAD` (0x489DAF, 0x489E50; `effects/damage-number-draw.md`, in the
// disasm repo). It is drawn through everything of the world farther than 76 units from the
// eye, and the dashboard hides it: a digit has one depth, next to the eye's own (flags 0x59,
// 0x489F57; `_d3d.dll` 0x1000F3EF).
//
// Pure: numbers. The camera's part is three/squareList.ts.

import { squareDepth } from './librarySquare'
import type { SquareLaw } from './librarySquare'
import { PARTICLE_DEAD } from './particleDraw'

/** The size law's unit (0x489D01..0x489D16). */
const SIZE_UNIT = 6000

/** A digit is never smaller (0x489EA0..0x489EA5). */
const LEAST_SIDE = 10

/** The farthest a point's depth can be: it is kept in a signed word (`_d3d.dll` 0x1000FF58),
 * and past it reads as behind the eye, where there is no number (0x489EC0). */
const FARTHEST = 0x7fff

/** What is filed without a point of the world is in this bucket (`_d3d.dll` 0x100091A9)… */
const FLAT_BUCKET = 8
/** …and a digit stands this near the eye: the z 0x39200340 (`_d3d.dll` 0x1000F3EF), ten
 * steps of the buffer, over the 2e-6 a unit of depth is there. */
const FLAT_DEPTH = 1.526e-4 / 2e-6

/** How many times each digit goes down on itself (0x489F01, 0x489F74). */
const TIMES = 3

/** How many pixels a side the digits are for the size law's value `size`
 * (lib/game/motes.ts, `moteSize`) at `depth` along the view: over twice the depth, whatever
 * the screen's height and the lens's magnification are (0x489E7A..0x489EA5). */
const digitSide = (size: number, depth: number): number =>
  Math.max(LEAST_SIDE, Math.trunc((size * SIZE_UNIT) / Math.max(1, 2 * depth)))

/** The square of the `nth` digit of `count`. The row's corner is half the number's width left
 * of the point and half a digit up (0x489EAA..0x489EBE), and each square is laid ABOUT its
 * corner (flag 0x10, `_d3d.dll` 0x1000F292..0x1000F2BE), so the whole number stands half a
 * digit to the left of its point and as much above it. */
export const digitLaw =
  (size: number, nth: number, count: number): SquareLaw =>
  (_width, _height, depth) => {
    const away = Math.trunc(depth)
    const pitch = digitSide(size, away)
    const shown = away > 0 && away <= FARTHEST
    return {
      bucket: FLAT_BUCKET,
      side: shown ? 2 * Math.trunc(pitch / 2) : 0,
      stand: squareDepth(FLAT_DEPTH),
      right: nth * pitch - Math.trunc((count * pitch) / 2),
      down: -Math.trunc(pitch / 2)
    }
  }

/** What a five-bit channel of the number's colour adds to the picture at `age`, 0..255 and
 * past it: `c × (100 − age) / 16`, its brightness not asked (0x489DDE..0x489E06), as many
 * times as a digit goes down. So a channel of 14 or more starts full, and the number fades
 * to nothing at the end. */
export const numberChannel = (c: number, age: number): number => TIMES * Math.trunc((c * (PARTICLE_DEAD - age)) / 16)
