// AN EFFECT HUNG ON A PROJECTILE: a laid charge's fuse 0x1D, a fire-rain droplet's
// flame 0x23, the jetpack's exhaust 0x21 and 0x22, and the trails 0x14..0x17 and 0x1B.
//
// `[exe]` Each is made by the parented constructor 0x487620, which keeps the
// projectile in `[+0xC4]`, and every update looks it up on the projectiles' list
// before anything else (0x48A5E1, `effects/system.md`):
//
// - found: the effect is put back on it (0x48A3D0), and then its arm lays what it
//   lays (0x48A68F);
// - gone: the effect parks for good (0x48A607), its arm is passed by (0x48A9A4), and
//   what is up ages out. It ends with its last particle (0x48A796);
// - FINISHED by whoever holds the projectile, `[+0x31] = 1` (0x48CC80): the update
//   still runs, rolls and all, and the world's walk deletes the effect right after it
//   (0x4A8985), with everything it had up.
//
// Which projectile carries which, and who finishes it, is
// lib/game/projectileEffects.ts. What each one lays is its own module's: fuse.ts,
// dropletFlame.ts, packSmoke.ts, trail.ts, flameTrail.ts. An entry of the battle's list
// has one of these in `Effect.hung` (lib/game/effects.ts).
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { DROPLET_FLAME_ID, advanceDropletFlame, dropletFlameSpent } from './dropletFlame'
import type { DropletFlame } from './dropletFlame'
import { advanceFlameTrail } from './flameTrail'
import type { FlameTrail } from './flameTrail'
import { FUSE_TRAIL, advanceFuse, fuseSpent } from './fuse'
import type { Fuse } from './fuse'
import { liveCount, liveMotes } from './particleSlots'
import type { Mote } from './motes'
import { ExhaustId, advanceExhaust } from './packSmoke'
import type { Exhaust } from './packSmoke'
import type { Point } from './pose'
import type { Random } from './random'
import { TrailId, advanceTrail } from './trail'
import type { Trail } from './trail'

/** Where the effect stands and how the projectile under it moves, a distance a frame,
 * as that projectile's last frame left the two. */
export interface Seat {
  at: Point
  velocity: Point
}

/** What hangs, one of the five. */
export type HungArt =
  | { fuse: Fuse }
  | { flame: DropletFlame }
  | { exhaust: Exhaust }
  | { trail: Trail }
  | { flameTrail: FlameTrail }

export interface HungEffect {
  art: HungArt
  /** On the projectile, or null once it is gone. */
  seat: Seat | null
  /** `[+0x31]`: its next update is its last. */
  finished: boolean
  /** Out of the list, ended or destroyed for its slot: nobody finds it on its projectile
   * any more (0x489B93; lib/game/effectList.ts). */
  gone: boolean
  /** Updates the next walk owes it, one for each frame its projectile has ended: it
   * goes by its projectile's frames while it has one, and by the battle's from then on
   * (lib/game/effectList.ts, `owe`). */
  due: number
}

/** The effect's id. */
export const hungId = (art: HungArt): number => {
  if ('fuse' in art) return FUSE_TRAIL.id
  if ('flame' in art) return DROPLET_FLAME_ID
  if ('exhaust' in art) return art.exhaust.id
  return 'trail' in art ? art.trail.effect.id : art.flameTrail.effect.id
}

/** The hung ids the pool KEEPS: a new effect that finds the pool full takes the slot
 * of the oldest that is not one of these (`effects/pool.md`; lib/game/effectPool.ts). The exhaust's jet is one,
 * by its Init's call at 0x488CFD, and its smoke is not. */
const KEPT: ReadonlySet<number> = new Set([TrailId.Flame, ExhaustId.Jet, DROPLET_FLAME_ID])

/** Whether the pool keeps it. */
export const hungKept = (art: HungArt): boolean => KEPT.has(hungId(art))

/** One update of it. */
export function advanceHung({ art, seat }: HungEffect, random: Random): void {
  const at = seat === null ? null : seat.at
  if ('fuse' in art) advanceFuse(art.fuse, at, random)
  else if ('flame' in art) advanceDropletFlame(art.flame, at, random)
  else if ('exhaust' in art) advanceExhaust(art.exhaust, seat, random)
  else if ('trail' in art) advanceTrail(art.trail, at, random)
  else advanceFlameTrail(art.flameTrail, at, seat === null ? null : seat.velocity, random)
}

/** Whether its last update has ended it. */
export function hungSpent({ art, finished }: HungEffect): boolean {
  if (finished) return true
  if ('fuse' in art) return fuseSpent(art.fuse)
  if ('flame' in art) return dropletFlameSpent(art.flame)
  if ('exhaust' in art) return liveCount(art.exhaust.slots) === 0
  return liveCount('trail' in art ? art.trail.slots : art.flameTrail.slots) === 0
}

/** The puffs a trail of any of the five ids has up, to be drawn; none for the rest. */
export function trailMotes(art: HungArt): Mote[] {
  if ('trail' in art) return liveMotes(art.trail.slots)
  return 'flameTrail' in art ? liveMotes(art.flameTrail.slots) : []
}
