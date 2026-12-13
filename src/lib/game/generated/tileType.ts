// A terrain code's tile type and texture: 0x454300 and 0x454240.
//
// `[exe]` `objects/hull-water-reach.md` § Water, the tile pass's TYPE and
// TEXTURE; `terrain/gen-codes.md` § The pieces' edges for what a code names.
//
// Pure: a code in, numbers out.

import type { CrtRand } from './crtRand'
import type { GenSettings } from './genFile'

/** The two types a flooded or pooled tile can take that carry the water bit (0x454407..0x454431). */
export const WATER_TYPE = 4
export const LAVA_TYPE = 0xb

/**
 * 0x454300 (read whole to 0x45434E): `TEXTINFO[c / 10 + 1]`, one entry lower
 * when c is a multiple of ten and that entry is 4 or 0xB (0x454331..0x454344);
 * a code of 0 is `TEXTINFO[0]` (the `jle` at 0x454310 skips the division).
 */
export function tileType(settings: GenSettings, code: number): number {
  if (code <= 0) return settings.textInfo[0]
  let entry = Math.trunc(code / 10) + 1
  if (code % 10 === 0) {
    const t = settings.textInfo[entry]
    if (t === WATER_TYPE || t === LAVA_TYPE) entry--
  }
  return settings.textInfo[entry]
}

/**
 * Whether the tile pass gives a code's tile the water bit: its type is 4 and
 * the code is not a multiple of ten, or its type is 0xB (0x454407..0x454431).
 */
export function wetCode(settings: GenSettings, code: number): boolean {
  const type = tileType(settings, code)
  return (type === WATER_TYPE && code % 10 !== 0) || type === LAVA_TYPE
}

/**
 * 0x454240 (read whole to 0x4542F6): four times the slot plus `rand % 4`
 * (0x4542C3..0x4542D9). The slot is the code itself below 10, else
 * `5·(c / 10) + c % 10`; a code of 10 or more that is a multiple of ten wears
 * its joined terrain J's solid slot, J for 0 or 1, else `5J − 4`
 * (0x454295..0x4542AA). No code without a texture (0xFF, 0xC9) is left when
 * the pass runs (`terrain/gen-codes.md` § Codes never made).
 */
export function tileTexture(settings: GenSettings, rand: CrtRand, code: number): number {
  let slot: number
  if (code < 10) slot = code
  else if (code % 10 !== 0) slot = 5 * Math.trunc(code / 10) + (code % 10)
  else {
    const joined = settings.joins[Math.trunc(code / 10) + 1]
    slot = joined <= 1 ? joined : 5 * joined - 4
  }
  return 4 * slot + rand.below(4)
}
