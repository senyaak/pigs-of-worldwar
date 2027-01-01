// WHAT OF A HIDDEN PIG A BLAST OR A ROUND MEETS: its disguise, at the disguise's own
// place, size and turn, and never the pig.
//
// `[exe]` The pig's body is out of the physics (0x47D3B6), so no sweep finds it
// (0x406A3C); the decoy stands on the object list like any prop, and is met as one
// (`weapons/hidden-pig-hit.md`, `weapons/espionage.md` § What reaches a hidden pig at
// all). The disguises themselves are lib/game/hide.ts's.
//
// A lob on its fuse comes off it, and a contact round and a missile go off on it, neither
// taking anything from it by the touch (`weapons/fire/walk-into-lob.md` § The lob against
// a decoy): lib/game/bodyTouch.ts, `disguisesTouched`.
//
// Pure, game space, Y-down.

import type { PigId } from './events'
import type { Pig } from './game'
import type { Oriented } from './orientedBox'
import { pigBoxOn } from './pigBox'

/** The disguises standing, as whatever flies or goes off meets them. */
export interface Disguises {
  /** The box of the disguise this hidden pig is under (lib/game/decoyBox.ts). */
  box(pig: Pick<Pig, 'id'>): Oriented
  /**
   * A hit of `amount` points on a hidden pig's DECOY — the decoy's own
   * `TakeDamage` 0x48D990 (`weapons/hidden-pig-hit.md` § The decoy's side).
   * The caller has stopped there: nothing of the hit reaches the pig but
   * what this hands on. An amount of 0 does nothing (0x48D9A9). The decoy
   * loses the hit and floats its number; left at a point or more it stands,
   * and a crate standing for the first time gets 10 points back. Under a
   * point it breaks: the left-over, cut to whole points, is the pig's as
   * plain damage — no knock, no freeze, no squeal (0x48DB4E) — and the pig
   * is revealed, the decoy going in a puff after a left-over and in grey
   * smoke without one. `by` is credited with a kill the left-over makes.
   * Nothing for a pig that is not hiding.
   */
  absorb(pig: Pig, amount: number, by: PigId | undefined): void
}

/** The box a round meets where this pig stands: the pig's own, or its disguise's.
 * With no `disguises`, in a bare spec, nobody has one. */
export const boxMet = (pig: Pick<Pig, 'id' | 'hidden' | 'position'>, disguises: Disguises | undefined): Oriented =>
  pig.hidden && disguises !== undefined ? disguises.box(pig) : pigBoxOn(pig.position)
