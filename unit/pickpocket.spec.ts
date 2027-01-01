// PHASE 002 (domain) — PICK POCKET steals the whole slot. Pure, no Electron.
//
// The exe's shape (`weapons/espionage.md` in the disasm repo): the healing
// hands' cone, a LOOSER filter (no team, no dead, no hidden test), a random
// WHOLE slot crossing, no reaction from the victim, the two P_OWW failure
// exits, the charge spent whiff or not — and the exe's own off-by-one: at 14
// slots the loot silently vanishes while the victim still loses it.

import { test, expect } from '@playwright/test'

import { STEAL_SLOT_CAP, createPockets, stealTarget } from '../src/lib/game/pickpocket'
import { UNLIMITED, amountOf, give } from '../src/lib/game/inventory'
import { outfit } from '../src/lib/game/kits'
import { FIRE_FUSE } from '../src/lib/game/shot'
import { SKILL } from '../src/lib/game/skills'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { die } from '../src/lib/game/health'

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
    name: `P${id}`,
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

const field = (
  pigs: Pig[],
  roll = 0
): { pockets: ReturnType<typeof createPockets>; heard: BattleEvent[] } => {
  const heard: BattleEvent[] = []
  // No clips to time: the verdict lands at the end of the fuse, which is what a
  // bare spec wants.
  const pockets = createPockets({ pigs: () => pigs, clips: [], random: () => roll }, (event) =>
    heard.push(event)
  )
  return { pockets, heard }
}

/** The press, and its fuse run out. */
const steal = (pockets: ReturnType<typeof createPockets>, thief: Pig): void => {
  pockets.begin(thief)
  pockets.update(FIRE_FUSE)
}

test('the WHOLE slot crosses — and the victim does not react', { tag: '@nodata' }, () => {
  const thief = pigAt(0, 0, 1)
  thief.holding = SKILL.PICK_POCKET
  thief.carrying.push({ skill: SKILL.PICK_POCKET, amount: 2 })
  const victim = pigAt(0, 500, 2)
  victim.carrying.push({ skill: SKILL.GRENADE, amount: 3 })
  const { pockets, heard } = field([thief, victim])
  expect(pockets.begin(thief)).toBe(true)
  pockets.update(FIRE_FUSE)
  // The whole three, never one — and the charge went with them.
  expect(amountOf(thief.carrying, SKILL.GRENADE)).toBe(3)
  expect(amountOf(victim.carrying, SKILL.GRENADE)).toBe(0)
  expect(amountOf(thief.carrying, SKILL.PICK_POCKET)).toBe(1)
  const stole = heard.find((one) => one.kind === 'stole')
  expect(stole).toMatchObject({ thief: 1, victim: 2, skill: SKILL.GRENADE, amount: 3 })
})

test('nobody in the cone, and a victim with empty pockets — the two refusals', { tag: '@nodata' }, () => {
  const thief = pigAt(0, 0, 1)
  thief.carrying.push({ skill: SKILL.PICK_POCKET, amount: UNLIMITED })
  // A pig BEHIND the thief is out of the ±45° cone however near it stands.
  const behind = pigAt(0, -300, 2)
  behind.carrying.push({ skill: SKILL.RIFLE, amount: 5 })
  const { pockets, heard } = field([thief, behind])
  steal(pockets, thief)
  expect(heard.find((one) => one.kind === 'stealFailed')).toMatchObject({ reason: 'reach' })
  expect(amountOf(behind.carrying, SKILL.RIFLE)).toBe(5)
  // …and a broke victim in front.
  const broke = pigAt(0, 400, 3)
  const second = field([thief, broke])
  steal(second.pockets, thief)
  expect(second.heard.find((one) => one.kind === 'stealFailed')).toMatchObject({
    reason: 'nothing'
  })
})

test('a DEAD pig is fair game — the exe screens nothing but distance and bearing', { tag: '@nodata' }, () => {
  const thief = pigAt(0, 0, 1)
  const corpse = pigAt(0, 600, 2)
  die(corpse)
  corpse.carrying.push({ skill: SKILL.TNT, amount: 1 })
  expect(stealTarget(thief, [thief, corpse])).toBe(corpse)
})

test('at FOURTEEN slots the loot vanishes — the victim still loses it', { tag: '@nodata' }, () => {
  const thief = pigAt(0, 0, 1)
  // Unlimited, so the spent charge does not free the slot under the test.
  thief.carrying.push({ skill: SKILL.PICK_POCKET, amount: UNLIMITED })
  // Thirteen more junk slots: fourteen in all, the exe's own append cap.
  for (let filler = 0; filler < STEAL_SLOT_CAP - 1; filler++) {
    thief.carrying.push({ skill: 30 + filler, amount: 1 })
  }
  const victim = pigAt(0, 500, 2)
  victim.carrying.push({ skill: SKILL.BAZOOKA, amount: 2 })
  const { pockets, heard } = field([thief, victim])
  steal(pockets, thief)
  expect(amountOf(victim.carrying, SKILL.BAZOOKA)).toBe(0)
  expect(amountOf(thief.carrying, SKILL.BAZOOKA)).toBe(0)
  // The theft still HAPPENED — the event says so, the loot just never
  // arrived, which is the exe's own off-by-one against GiveSkill's 15.
  expect(heard.some((one) => one.kind === 'stole')).toBe(true)
})

test('#1076 R4: the slot is picked by its place in rising skill order', { tag: '@nodata' }, () => {
  // A SPY of the campaign, whose record names 2, 11, 55, 26, 54, 37, 5, robbed
  // after a crate of 19 GRENADE.
  // exe: skills/slot-resort.md — so its slots lie 2, 5, 11, 19, 26, 37, 54, 55.
  const rising = [2, 5, 11, 19, 26, 37, 54, 55]
  for (const [place, skill] of rising.entries()) {
    const thief = pigAt(0, 0, 1)
    const victim = pigAt(0, 500, 2)
    victim.carrying = outfit(10)
    give(victim.carrying, SKILL.GRENADE, 3)
    const { pockets, heard } = field([thief, victim], (place + 0.5) / rising.length)
    steal(pockets, thief)
    // exe: 0x47C46A..0x47C48E lists the slots in order, 0x47C4F6..0x47C504 picks
    // the roll's place on that list.
    expect(heard.find((one) => one.kind === 'stole'), `place ${place}`).toMatchObject({ skill })
  }
})

test('#1076 R1: a theft re-sorts both sides, the loot at its place in the thief’s', { tag: '@nodata' }, () => {
  const thief = pigAt(0, 0, 1)
  thief.carrying = [54, 11, 2].map((skill) => ({ skill, amount: UNLIMITED }))
  const victim = pigAt(0, 500, 2)
  victim.carrying = [SKILL.TNT, 57, SKILL.GRENADE].map((skill) => ({ skill, amount: 1 }))
  steal(field([thief, victim]).pockets, thief)
  // exe: 0x47C652 the thief, 0x47C6A9 the victim with the stolen slot dropped.
  expect(thief.carrying.map((slot) => slot.skill)).toEqual([2, 11, SKILL.TNT, 54])
  expect(victim.carrying.map((slot) => slot.skill)).toEqual([SKILL.GRENADE, 57])
})

test('#1076 R2: a theft caps the thief at 99 even when the loot only stacks, or vanishes', { tag: '@nodata' }, () => {
  const stacker = pigAt(0, 0, 1)
  stacker.carrying = [
    { skill: SKILL.GRENADE, amount: 98 },
    { skill: SKILL.PICK_POCKET, amount: UNLIMITED }
  ]
  const victim = pigAt(0, 500, 2)
  victim.carrying = [{ skill: SKILL.GRENADE, amount: 5 }]
  steal(field([stacker, victim]).pockets, stacker)
  // exe: skills/slot-resort.md — a stacked loot goes to the same re-sort
  // (0x47C5FB to 0x47C650), which cuts 103 to 99 (0x469060..0x469067).
  expect(amountOf(stacker.carrying, SKILL.GRENADE)).toBe(99)

  const full = pigAt(0, 0, 1)
  for (let filler = 0; filler < STEAL_SLOT_CAP - 1; filler++) full.carrying.push({ skill: 30 + filler, amount: 120 })
  full.carrying.push({ skill: SKILL.PICK_POCKET, amount: UNLIMITED })
  const other = pigAt(0, 500, 2)
  other.carrying = [{ skill: SKILL.BAZOOKA, amount: 2 }]
  steal(field([full, other]).pockets, full)
  // exe: …and so does one with no room (0x47C605 to 0x47C650).
  expect(full.carrying).toHaveLength(STEAL_SLOT_CAP)
  expect(amountOf(full.carrying, 30)).toBe(99)
})
