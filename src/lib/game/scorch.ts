// THE SCORCH A PROJECTILE LEAVES WHERE IT ENDS — the ground mark 0x44B2B0, type 1
// (`effects/blast-scorch.md`; the mark itself is lib/game/groundMarks.ts).
//
// The tail of `Projectile::Detonate` lays it (0x4358E5..0x435A4E), after whatever
// the projectile's own arm did: so everything that is a projectile leaves one, a
// gas canister and a flame among them, and nothing else does — a building, a hull,
// a crate, a drum or a pig that goes up is no projectile, and its blast marks
// nothing.
//
// It is a round, dithered, near-black blot, 29% strong, folded over the tiles it
// lies on, for twenty seconds of the battle clock.
//
// Pure. Game space, Y-down.

import type { BattleEvent } from './events'
import type { GroundMark } from './groundMarks'
import { layWideSquare } from './groundSquare'
import { DAMAGE_UNIT } from './projectile'
import { THROWN_LIMIT } from './terrain'
import type { TerrainQuery } from './terrain'

type Detonated = Extract<BattleEvent, { kind: 'detonated' }>

/** Entry 16 of `EXPLTIMS.MAD`, whatever ended and whatever the hour
 * (0x44B30C; `[measured]` `effects/blast-scorch.py`). */
export const SCORCH_IMAGE = 'pcfx013'

/** How long one stays, hundredths of the battle clock (`push 0x7D0`,
 * 0x435A22). */
export const SCORCH_LIFE = 0x7d0

/** The most its alpha byte gets to, for all but the last 0.74 s, which it fades
 * over (0x44B361, 0x44B440). */
export const SCORCH_ALPHA = 0x4a

/** How far above the ground every corner is seated: over a shadow and a print
 * (0x44C273). */
export const SCORCH_LIFT = 15

/** A side of the square for each whole point of the row's damage (0x435A16..0x435A31),
 * and the least and the most it is held to (0x44C0B0..0x44C0C8). */
export const SCORCH_PER_POINT = 20
export const SCORCH_LEAST = 64
export const SCORCH_MOST = 3584

/** How far from the ground under it an end still marks it (0x435975): this far
 * and it does not. */
export const SCORCH_REACH = 0x200

/** Points the builder keeps a side (0x44C122, 0x44C186), one too few for the
 * widest square: the exe's defect (docs/facts/exe-fixes.md). */
export const SCORCH_POINTS = 8

/** The kinds whose end leaves none (0x435980..0x4359A0): the guns' rounds, 6 to
 * 13's, the pillbox gun's 45 and the tranquilliser dart's 18. */
const MARKLESS: ReadonlySet<Detonated['projectile']> = new Set([12, 13, 14, 15, 16, 17, 18, 19, 44, 54])

/** How wide a square a projectile of this damage, 128ths, leaves. */
export const scorchSide = (damage: Detonated['damage']): number =>
  Math.max(SCORCH_LEAST, Math.min(SCORCH_MOST, Math.floor(damage / DAMAGE_UNIT) * SCORCH_PER_POINT))

/** `Map::SampleHeight` as the builder asks it, a corner past the map's end
 * brought back to it (0x4A5140, `terrain/boundary.md`). */
const held = (at: number): number => Math.max(-THROWN_LIMIT, Math.min(THROWN_LIMIT, at))

/**
 * The scorch this end leaves, or null for one that leaves none:
 *
 * - a gun's round's (`MARKLESS`);
 * - one 512 or more from the ground under it, up or down;
 * - one with ANY corner of its pieces on water: the whole of it goes, and not the
 *   wet part (0x44C28D, 0x44C36A).
 */
export function scorchOf(end: Omit<Detonated, 'kind'>, query: TerrainQuery): GroundMark | null {
  if (MARKLESS.has(end.projectile)) return null
  const { x, y, z } = end.at
  const ground = (px: number, pz: number): number => query.height(held(px), held(pz))
  const under = ground(x, z)
  if (Math.abs(under - y) >= SCORCH_REACH) return null
  const laid = layWideSquare(x, z, scorchSide(end.damage) / 2, SCORCH_LIFT, SCORCH_POINTS, ground)
  if (laid.pieces.some((piece) => piece.some((corner) => query.inWater(corner.x, corner.z)))) return null
  return { image: SCORCH_IMAGE, laid, ground: under, life: SCORCH_LIFE, top: SCORCH_ALPHA }
}
