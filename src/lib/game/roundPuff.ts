// THE PUFF A ROUND LEAVES WHERE IT ENDS: a gun's bullet, a pellet, a dart.
//
// `[exe]` `weapons/round-arms.md` (the disasm repo): three entries of
// `Projectile::Detonate`'s table serve them. 0x434D73 puts effect 0x3F down where the
// round is, 0x434DA2 the 11 SNIPER RIFLE's own 0x40, and 0x434DEB, 10 MACHINE GUN's and
// 13 SUPER SHOTGUN's, nothing. The arm runs however the round ended, on the ground, on a
// body or at the map's edge, but for one the water put out (0x4328C9), which is what
// `detonated` says (lib/game/events.ts).
//
// Pure.

import { ROUND_EFFECT, SNIPER_ROUND_EFFECT } from './effects'
import type { HitEffect } from './effects'
import type { ProjectileKind } from './waterContact'

/** Skills 6, 7, 8, 9, 12, 17 MEDIC DART, 45 and 18 TRANQUILLISER DART, by kind. */
const ROUNDS: ReadonlySet<ProjectileKind> = new Set([12, 13, 14, 16, 18, 36, 44, 54])

/** 11 SNIPER RIFLE's kind. */
const SNIPER_ROUND: ProjectileKind = 15

/** What a projectile of this kind leaves where it ends, or null for one that leaves no
 * puff. */
export const roundPuffOf = (kind: ProjectileKind): HitEffect | null => {
  if (kind === SNIPER_ROUND) return SNIPER_ROUND_EFFECT
  return ROUNDS.has(kind) ? ROUND_EFFECT : null
}
