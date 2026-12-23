// A level code: the generated level's parameters and the seed its ground is
// drawn from.
//
// `[exe]` `frontend/level-code.md` § From a code: the launch takes a code's
// parameters through 0x41A710 (hash 0x41A6A0, then the draws 0x41A749..0x41A7C1)
// and hashes the code a second time at 0x41A507 with `ecx` 3, the value
// 0x41A710 leaves (`mov ecx, 3` at 0x41A7B9); the stream that second hash
// leaves is the one the generator draws from (`terrain/gen-ground.md` § The
// generator and its seed).
//
// Pure: a string in, numbers out.

import { CrtRand } from './crtRand'

/**
 * The six ground sets, in the order `[0x520748]` names them: the map id is
 * `0x35 + set` (0x41A4BC..0x41A4F3), names 53..58 of the table 0x4D1990
 * (`objects/hull-water-reach.md` § The generated level makes its own ground).
 */
export enum GroundSet {
  Snow = 0,
  Desert = 1,
  Brack = 2,
  Mud = 3,
  Chalk = 4,
  Lava = 5
}

/** Each set's map name, the stem of its `.GEN`, `.PTG` and template `.POG`. */
export const GROUND_SET_MAPS: Record<GroundSet, string> = {
  [GroundSet.Snow]: 'GENSNOW',
  [GroundSet.Desert]: 'GENDESRT',
  [GroundSet.Brack]: 'GENBRACK',
  [GroundSet.Mud]: 'GENMUD',
  [GroundSet.Chalk]: 'GENCHALK',
  [GroundSet.Lava]: 'GENLAVA'
}

/** What a level code sets (`frontend/level-code.md` § The parameters). */
export interface LevelParameters {
  /** `[0x520748]`, `rand % 6`. */
  groundSet: GroundSet
  /** `[0x52074C]`, 5..10: the ceiling is `4000 + 600·height` (0x453623). */
  height: number
  /** `[0x520750]`, 5..10: the flood's share of the middle (0x451C4A). */
  water: number
  /** `[0x520754]`, 0..5: the boxes' span `8·(12 − hills)` (0x45362E). */
  hills: number
  /** `[0x52075C]`: a code never sets it (0x41A7AE); only CUSTOM's MIRRORED row does. */
  mirrored: boolean
  /** `[0x520760]`, 0..2: the sky. */
  sky: number
  /** `[0x520764]`, 6..15: the mine fields (0x453219). */
  mines: number
  /** `[0x520768]`, 0..9: the large objects asked of the siting (0x452CC2). */
  large: number
}

/** A generated level as its code gives it: the parameters and the generator's stream. */
export interface CodedLevel {
  parameters: LevelParameters
  /** The stream's state after the launch's second hash (0x41A507), where the generator starts. */
  seed: CrtRand['state']
}

/** The code's length in the glyph buffer, eleven at most (0x520770..0x52077A). */
export const CODE_LENGTH = 11

/**
 * The code as the frontend keeps it: each character ASCII − 0x1F, so `A`..`Z`
 * are 0x22..0x3B and the space is 1 (`frontend/level-code.md` § A fresh code,
 * § ENTER THE LEVEL CODE). The unused bytes are 0: the entry clears all eleven
 * (0x42CE6C..0x42CE9E).
 */
export function codeGlyphs(code: string): Uint8Array {
  const glyphs = new Uint8Array(CODE_LENGTH + 1)
  for (let i = 0; i < Math.min(code.length, CODE_LENGTH); i++) glyphs[i] = code.charCodeAt(i) - 0x1f
  return glyphs
}

/**
 * The hash 0x41A6A0: the sum starts from the caller's `ecx`, then
 * `h = 26·h + (c − 0x22)` over the signed bytes 4..10 only (0x41A6A6..0x41A6C0),
 * `srand(h)`, and ten draws thrown away (0x41A6CB..0x41A6D6).
 */
function hashed(glyphs: Uint8Array, ecx: number): CrtRand {
  let h = ecx | 0
  for (let i = 4; i < CODE_LENGTH; i++) h = (Math.imul(h, 26) + (((glyphs[i] << 24) >> 24) - 0x22)) | 0
  const rand = new CrtRand(h)
  for (let i = 0; i < 10; i++) rand.next()
  return rand
}

/** `T`, 0x41A6E0: `(rand % 10 + rand % 10) / 2 + 1`, 1..10. */
export function tenth(rand: CrtRand): number {
  const a = rand.below(10)
  const b = rand.below(10)
  return Math.trunc((a + b) / 2) + 1
}

/**
 * The `ecx` the launch's second hash 0x41A507 starts from: what the routine
 * before it left there (`frontend/level-code.md` § From a code) — 3 after a
 * code's 0x41A710 (`mov ecx, 3` at 0x41A7B9), 26 after CUSTOM's 0x41A7D0 on one
 * machine, the divisor of the fresh code it ends on (`mov ecx, 0x1a` at
 * 0x41A685, 0x41A89E). In a network game 0x41A7D0 makes no code, and leaves the
 * parameter of the large objects there instead (0x41A86A..0x41A88B;
 * `launchFromStart`).
 */
export enum SecondHash {
  AfterCode = 3,
  AfterCustom = 26
}

/** The stream the generator starts from: the code hashed from `ecx` (0x41A507 → 0x41A6A0). */
export const seedFromCode = (code: string, ecx: number): CrtRand['state'] => hashed(codeGlyphs(code), ecx).state

/** Draws a fresh code throws away before its letters (`mov esi, 0x31`, 0x41A669..0x41A674). */
const FRESH_DISCARDS = 0x31

/**
 * A fresh code, 0x41A650 (read whole to 0x41A69C): `srand` the seed, the next
 * seed is the first draw (0x41A65F..0x41A664), 49 draws thrown away, then
 * eleven `rand % 26 + 0x22` (0x41A67D..0x41A699) — in the frontend's glyphs,
 * ASCII − 0x1F, so `A`..`Z` (`frontend/level-code.md` § A fresh code). `rand`
 * is the runtime's stream, `srand`ed here and left where the letters leave it.
 */
export function freshCode(rand: CrtRand): { code: string; nextSeed: number } {
  const nextSeed = rand.next()
  for (let i = 0; i < FRESH_DISCARDS; i++) rand.next()
  return { code: anotherCode(() => rand.next()), nextSeed }
}

/**
 * Eleven letters straight off a running `rand`, nothing seeded and nothing
 * thrown away: the code GENERATE ANOTHER gives a coded level (0x450B60,
 * `turns/pregame-card.md` § GENERATE ANOTHER).
 */
export function anotherCode(rand: () => number): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) code += String.fromCharCode((rand() % 26) + 0x22 + 0x1f)
  return code
}

/** The level a code names: 0x41A710's parameters, and the seed 0x41A507 leaves. */
export function levelFromCode(code: string): CodedLevel {
  const glyphs = codeGlyphs(code)
  const length = Math.min(code.length, CODE_LENGTH)
  // Under four characters the `rep stos` that zeroes bytes n..3 runs `ecx` to
  // 0 (0x41A73B, 0x41A742); otherwise it is the length (0x41A71D..0x41A720).
  const rand = hashed(glyphs, length < 4 ? 0 : length)
  const groundSet = rand.below(6) as GroundSet
  const height = Math.trunc(tenth(rand) / 2) + 5
  const water = Math.trunc(tenth(rand) / 2) + 5
  const hills = Math.trunc(tenth(rand) / 2)
  const mines = tenth(rand) + 5
  const large = tenth(rand) - 1
  const sky = rand.below(3)
  return {
    parameters: { groundSet, height, water, hills, mirrored: false, sky, mines, large },
    seed: hashed(glyphs, SecondHash.AfterCode).state
  }
}
