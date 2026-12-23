// The pockets themselves — `give`, `spend` and the two sentinels, stepped
// directly. Pure arithmetic over an array of slots: no map, no app, no install.
//
// It exists because `spend`'s last line had no home. "A slot that reaches zero
// is DROPPED rather than kept at nothing" was asserted only by
// `e2e/002/crate.spec.ts`, which needed a whole battle, a real map and a pig
// standing on a crate to reach it — and then could not reach it at all once
// every pig started spawning with its CLASS KIT, because the spy it used walks
// onto GUNS already carrying a charge and one turn allows one plant. The claim
// is `inventory.ts`'s own, so it belongs here.

import { expect, test } from '@playwright/test'

import { UNLIMITED, amountOf, give, resort, spend } from '../src/lib/game/inventory'
import type { Slot } from '../src/lib/game/inventory'
import { outfit } from '../src/lib/game/kits'

const TNT = 37
const BAYONET = 3

test('give STACKS onto a slot that is already there', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [{ skill: TNT, amount: 1 }]
  expect(give(pockets, TNT, 1), 'a slot it already has is STACKED, not taken').toBe('stacked')
  expect(pockets).toHaveLength(1)
  expect(amountOf(pockets, TNT)).toBe(2)
})

test('#1076 R1: a new slot from a crate goes in at its place in rising skill order', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [{ skill: TNT, amount: 1 }]
  expect(give(pockets, BAYONET, 3)).toBe('taken')
  // exe: skills/slot-resort.md, 0x4657CE — the new slot, then the re-sort.
  expect(pockets.map((slot) => slot.skill)).toEqual([BAYONET, TNT])
})

test('spending takes ONE, and a slot that reaches zero is dropped', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [{ skill: TNT, amount: 2 }]
  expect(spend(pockets, TNT)).toBe(true)
  expect(amountOf(pockets, TNT), 'one left').toBe(1)
  expect(spend(pockets, TNT)).toBe(true)
  expect(amountOf(pockets, TNT), 'and then the slot is gone, not sitting at nought').toBe(0)
  expect(pockets).toHaveLength(0)
  expect(spend(pockets, TNT), 'nothing to spend').toBe(false)
})

test('UNLIMITED survives being spent, and never becomes a count', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [{ skill: BAYONET, amount: UNLIMITED }]
  expect(spend(pockets, BAYONET)).toBe(true)
  expect(amountOf(pockets, BAYONET)).toBe(UNLIMITED)
  // …and the training ground handing one over again leaves it unlimited rather
  // than adding to the sentinel (lib/game/pickups.ts `worthOf`): a slot already
  // endless has nothing to add to, which is `give`'s own 'already'.
  expect(give(pockets, BAYONET, UNLIMITED)).toBe('already')
  expect(amountOf(pockets, BAYONET)).toBe(UNLIMITED)
  // …and a COUNT offered to an endless slot cannot turn it into a number.
  expect(give(pockets, BAYONET, 1)).toBe('already')
  expect(amountOf(pockets, BAYONET)).toBe(UNLIMITED)
})

test('#1076 R1: the re-sort lays the slots in rising skill order and leaves skill 0 out', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [TNT, 0, 57, BAYONET, 19].map((skill) => ({ skill, amount: 1 }))
  resort(pockets)
  // exe: skills/shockwave-held.md, 0x468F80 — the highest skill first into the
  // buffer, laid back from its end; a skill of 0 is skipped (0x469056).
  expect(pockets.map((slot) => slot.skill)).toEqual([BAYONET, 19, TNT, 57])
})

test('#1076 R1: the ACE starts with its fourteen slots in the order the note gives', { tag: '@nodata' }, () => {
  // exe: skills/shockwave-held.md § Where 56 sits — the kit copy is re-sorted at
  // once (0x466D10; the respawn's copy too, 0x46748A), and 56 is the eleventh.
  expect(outfit(16).map((slot) => slot.skill)).toEqual([4, 10, 18, 20, 26, 29, 31, 37, 50, 53, 56, 57, 58, 59])
})

test('#1076 R2: a re-sort cuts an amount above 99 to 99, and never an unlimited one', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [
    { skill: TNT, amount: 100 },
    { skill: 19, amount: 99 },
    { skill: BAYONET, amount: UNLIMITED }
  ]
  resort(pockets)
  // exe: 0x469060..0x469067 — above 0x63, signed, so -1 is under it.
  expect(pockets).toEqual([
    { skill: BAYONET, amount: UNLIMITED },
    { skill: 19, amount: 99 },
    { skill: TNT, amount: 99 }
  ])
})

test('#1076 R2: a stacked slot passes 99 until the next re-sort', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [
    { skill: BAYONET, amount: 2 },
    { skill: TNT, amount: 98 }
  ]
  // exe: skills/slot-resort.md — a crate of a skill already held adds to its
  // slot and re-sorts nothing (0x46577B goes past 0x4657CE).
  give(pockets, TNT, 5)
  expect(amountOf(pockets, TNT)).toBe(103)
  // exe: 0x4697B1 — nor does a spend that leaves the slot something…
  spend(pockets, BAYONET)
  expect(amountOf(pockets, TNT)).toBe(103)
  // …and the spend that empties one re-sorts them all (0x4697CC).
  spend(pockets, BAYONET)
  expect(pockets).toEqual([{ skill: TNT, amount: 99 }])
})

test('#1076 R1: a slot spent to nothing re-sorts the rest', { tag: '@nodata' }, () => {
  // Laid out by hand out of order, so that only the spend's re-sort can order it.
  const pockets: Slot[] = [TNT, 52, 19].map((skill) => ({ skill, amount: 1 }))
  spend(pockets, 52)
  // exe: 0x4697CC, and 0x47BDDE for 52 HEALING HANDS.
  expect(pockets.map((slot) => slot.skill)).toEqual([19, TNT])
})

test('#1076 R3: each slot keeps its byte +8 through a re-sort', { tag: '@nodata' }, () => {
  const pockets: Slot[] = [
    { skill: TNT, amount: 1 },
    { skill: 57, amount: 2, gained: true },
    { skill: 19, amount: 3 }
  ]
  give(pockets, BAYONET, 4)
  // exe: 0x46906D..0x469070 — the byte is laid back with its own slot.
  expect(pockets).toEqual([
    { skill: BAYONET, amount: 4, gained: true },
    { skill: 19, amount: 3 },
    { skill: TNT, amount: 1 },
    { skill: 57, amount: 2, gained: true }
  ])
})
