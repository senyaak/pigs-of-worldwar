// SPECIAL OPS — skill 57, the HERO's: an airlift to the point aimed at.
//
// The press is the targeting view's, the same as 58 AIR STRIKE's
// (lib/game/homingAim.ts): it puts the point down where the view looks and
// fires at once (0x493F93, `weapons/fire/airstrike-press.md`). What the fire
// does is read in `objects/airship.md` (the disasm repo):
//
// - `Pig::Fire`'s arm for 57 whistles, `P_WHISTL` at 100/100 (0x469554), and
//   runs straight on into `Pig::Attack` (0x469579 → 0x469610) — no fuse:
//   0x469610 clears the fuse flag first (0x46961B);
// - `Pig::Attack` spends the slot, and its arm for 57 (0x469B4C) takes the
//   models off the pig, sends the airship with cargo 4 (`0x470430(5, 4)`) and
//   puts the pig aboard (0x469B61): out of the world, not drawn (0x469B7B),
//   and out of whatever it was inside, by no door (0x469B7F..0x469BAC).
//
// The flight, and the drop over the target, are lib/game/airship.ts; who is
// aboard is lib/game/airships.ts.
//
// Pure, game space — like the rest of lib/game.

import type { Airships } from './airships'
import type { Emit } from './events'
import type { Pig } from './game'
import { amountOf, spend } from './inventory'
import { SKILL } from './skills'
import type { StrikeOrder } from './targeting'

export interface SpecialOpsWorld {
  /** Where the airship is sent from. */
  airships: Pick<Airships, 'airlift'>
  /** Take the pig out of the building or vehicle it is in, if any, with no
   * door and no glide: 0x49A3D0 / 0x43F880 and `[pig+0x170] = 0`. */
  leave(pig: Pig): void
}

/**
 * The press's fire, all of it in the one frame: the whistle, the slot spent,
 * and the pig aboard an airship bound for `order`'s target on its bearing.
 * The hands are empty when the slot has run out (0x46E3EE, as the MEDIC's
 * and the AIR STRIKE's are).
 */
export function airlift(world: SpecialOpsWorld, emit: Emit, pig: Pig, order: StrikeOrder): void {
  emit({ kind: 'airlifted', pig: pig.id })
  spend(pig.carrying, SKILL.SPECIAL_OPS)
  if (amountOf(pig.carrying, SKILL.SPECIAL_OPS) === 0) pig.holding = null
  world.leave(pig)
  world.airships.airlift(order.target, order.bearing, pig)
}
