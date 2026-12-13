// WHAT A HIT DOES TO A PIECE OF SCENERY — the breakable's own TakeDamage,
// 0x48D990 (vtable 0x4BD440, slot +0x34), the one door the blade, the round
// and the blast all hurt a breakable through.
//
// In the exe's order (`weapons/hidden-pig-hit.md` § `TakeDamage` 0x48D990;
// `objects/breakable-wake.md` § The heal-back):
//
// 1. A piece the map marks FIXED (`[obj+0x28]`, formats/pog.ts `isFixed`) is
//    refused before anything: no points off, no number, no break (0x48D999,
//    `objects/fixed-bit.md`). So is a hit of nothing (0x48D9A9).
// 2. The points come off (0x48D9B9), and a piece left with 0x7F or less, under
//    a point, breaks (0x48DB20..0x48DBAB).
// 3. Otherwise, the first time a hit leaves a piece with `[obj+0xB2]` (the
//    model, lib/game/breakable.ts `healsBack`) under two thirds of its TABLE
//    health while it is still at rest (`[obj+0x89]`), it gets a quarter of its
//    MAXIMUM back and is no longer at rest (0x48DBAE..0x48DBF8). Once: the byte
//    it clears is its own test.
//
// Pure: a piece in, changed in place, and what became of it out.

import { breakableHealth, healsBack } from './breakable'
import { DEAD_BELOW } from './health'

/** The engine's 128ths of a point, the unit the exe's line is truncated in. */
const UNIT = 128

/** The heal-back a piece is owed, in points. */
export interface HealBack {
  /** The health a hit must leave the piece under: `trunc(2·table/3)` in
   * 128ths, of the TABLE's value whatever field 12 says (0x48DBB7..0x48DBD6,
   * compared with `jge`, so a piece left exactly on it gets nothing). */
  below: number
  /** What it gives back: the piece's maximum `[obj+0xA8]` / 4 — the record's
   * own health when field 12 carries one (0x4A619F), else the table's
   * (0x48DBE1..0x48DBF8). */
  amount: number
}

/** The state of a breakable that TakeDamage reads and writes. */
export interface Piece {
  /** Points left, `[obj+0x4C]` / 128. */
  health: number
  /** The map's fixed bit, `[obj+0x28]`. */
  fixed: boolean
  /** `[obj+0x89]`: 1 from the constructor (0x48D09B) until the heal-back
   * clears it (0x48DBE7) — or the wake 0x4A9720, which nothing in this engine
   * runs on a breakable yet (`objects/breakable-wake.md` § The wake). */
  atRest: boolean
  /** The heal-back, or null for a model whose `[obj+0xB2]` is 0. */
  healBack: HealBack | null
}

/** What a hit did to a piece. */
export enum PieceHit {
  /** Nothing: the piece is fixed, or the hit was of nothing. */
  Refused = 'refused',
  /** The points came off and it stands — the heal-back included. */
  Hurt = 'hurt',
  /** Under a point: it is broken. */
  Broke = 'broke',
}

/**
 * The heal-back a breakable of this model is owed, given its maximum health in
 * points — null for a model with `[obj+0xB2]` 0, or one not in the table.
 */
export function healBackOf(name: string, max: number): HealBack | null {
  const table = breakableHealth(name)
  if (table === null || !healsBack(name)) return null
  return {
    below: Math.trunc((2 * table * UNIT) / 3) / UNIT,
    amount: Math.trunc((max * UNIT) / 4) / UNIT
  }
}

/** Take `amount` points off `piece` as the breakable's TakeDamage does. */
export function takeDamage(piece: Piece, amount: number): PieceHit {
  if (piece.fixed || amount === 0) return PieceHit.Refused
  piece.health -= amount
  if (piece.health < DEAD_BELOW) {
    piece.health = 0
    return PieceHit.Broke
  }
  const owed = piece.healBack
  if (owed !== null && piece.atRest && piece.health < owed.below) {
    piece.atRest = false
    piece.health += owed.amount
  }
  return PieceHit.Hurt
}
