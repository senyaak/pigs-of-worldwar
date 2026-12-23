// PHASE 002 (domain) — what a crate gave the computer's pig: the crate arm's
// copy of the slots and its compare (lib/game/crateGain.ts). Pure, no
// Electron.

import { test, expect } from '@playwright/test'

import { copySlots, gainedSkill } from '../src/lib/game/crateGain'
import { give } from '../src/lib/game/inventory'
import type { Slot } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'

const kit = (): Slot[] => [
  { skill: SKILL.RIFLE, amount: -1 },
  { skill: SKILL.GRENADE, amount: 3 }
]

test('#656 R2: the copy is each slot’s skill in slot order, then −1', { tag: '@nodata' }, () => {
  // exe: weapons/suicide.md § `[ai+0x4E4]`; 0x449D90 — the skill of each of
  // the `[pig+0x2E8]` slots in use into `[ai+0x49C]`, and −1 after the last
  // (0x449D99..0x449DCA).
  expect(copySlots(kit())).toEqual([SKILL.RIFLE, SKILL.GRENADE, -1])
  expect(copySlots([])).toEqual([-1])
})

test('#656 R2: a skill new to the pig is what the compare answers', { tag: '@nodata' }, () => {
  const slots = kit()
  const copy = copySlots(slots)
  // A crate of a skill the pig did not have takes a new slot at its place in
  // rising skill order (skills/slot-resort.md, 0x4657CE): between the two here…
  give(slots, SKILL.SNIPER_RIFLE, 5)
  expect(slots.map((slot) => slot.skill)).toEqual([SKILL.RIFLE, SKILL.SNIPER_RIFLE, SKILL.GRENADE])
  // exe: 0x449DE0 — the skill of the first slot in use that differs from the
  // copy (0x449E06..0x449E25).
  expect(gainedSkill(copy, slots)).toBe(SKILL.SNIPER_RIFLE)
  // …and after the last, where the copy holds the −1.
  const wider = copySlots(slots)
  give(slots, SKILL.TNT, 1)
  expect(gainedSkill(wider, slots)).toBe(SKILL.TNT)
})

test('#656 R2: a crate of a skill already held, or nothing at all, answers none', { tag: '@nodata' }, () => {
  const slots = kit()
  const copy = copySlots(slots)
  // Added to its own slot: no skill differs (skills/notes.md, `Pig::GiveSkill`).
  give(slots, SKILL.GRENADE, 2)
  // exe: 0x449DE0 — no slot differs: 0 (0x449E19).
  expect(gainedSkill(copy, slots)).toBeNull()
  // …and a pig with no slot in use answers 0 at once (0x449DF4 → 0x449E2F).
  expect(gainedSkill(copySlots([]), [])).toBeNull()
})
