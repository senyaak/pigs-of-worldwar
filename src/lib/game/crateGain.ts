// WHAT A CRATE GAVE THE COMPUTER'S PIG — the copy of its slots kind 0x40's
// arm takes on its first call, 0x449D90, and the compare it makes on
// arriving, 0x449DE0 (`weapons/suicide.md` § `[ai+0x4E4]`; `ai/executor-arms.md`
// § The arms, 0x445350).
//
// The copy is the skill of each slot in use, in slot order, with −1 after the
// last (0x449D90). The compare walks the slots in use now and answers the
// skill of the first that differs from the copy, or 0 when none does
// (0x449DE0). A skill new to the pig takes a new slot at its place in rising
// skill order (lib/game/inventory.ts, `resort`), the first place where the copy
// holds another skill or the −1, so it is what answers; a crate of a skill the pig already had adds to its slot and
// answers nothing. The answer is `[ai+0x4E4]`, the skill just picked up,
// which the scorer prices (lib/game/plan.ts, `picked`).
//
// Pure: slots in, skills out.

import type { Slot } from './inventory'

/** The end of the copy, after its last slot (0x449DCA). */
const END = -1

/** **The copy 0x449D90**: each slot's skill in slot order, then −1. */
export function copySlots(slots: readonly Slot[]): Slot['skill'][] {
  return [...slots.map((slot) => slot.skill), END]
}

/**
 * **The compare 0x449DE0**: the skill of the first slot in use that differs
 * from `copy`, or null where the exe answers 0 — no slot differs, or the pig
 * has none (0x449DF4..0x449E35).
 */
export function gainedSkill(copy: readonly Slot['skill'][], slots: readonly Slot[]): Slot['skill'] | null {
  for (let at = 0; at < slots.length; at++) {
    if (slots[at].skill !== copy[at]) return slots[at].skill
  }
  return null
}
