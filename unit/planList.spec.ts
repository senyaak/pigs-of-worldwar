// PHASE 002 (domain) — the computer's list of plans: what the scorer keeps and
// the order the C runtime's quicksort leaves it in (lib/game/planList.ts).
// Pure, no Electron.
//
// The orders below are the exe's own: `ai/scorer-sort.py` runs 0x4AEBE0 with
// the comparator 0x441960 in `tools/xemu.py` on the prices given, and prints
// the listed places in the order they come out.

import { test, expect } from '@playwright/test'

import { Kind, NO_SKILL } from '../src/lib/game/lister'
import type { Deed } from '../src/lib/game/lister'
import { LIST_ROOM, crtSort, hasPlan, listPlans, nextPlan } from '../src/lib/game/planList'
import type { Entry } from '../src/lib/game/planList'

/** A deed whose skill is its listed place, so the sorted order reads it back. */
const deedAt = (place: number): Deed => ({ kind: Kind.Shot, skill: place, target: null, crate: null, mount: null, point: null })

/** The listed places of `prices` in the order the sort leaves them. */
const sortedPlaces = (prices: number[]): number[] => {
  const list: Entry[] = prices.map((price, place) => ({ deed: deedAt(place), price }))
  crtSort(list)
  return list.map((entry) => entry.deed.skill)
}

test('R2: equal prices fall where the C runtime’s quicksort leaves them', { tag: '@nodata' }, () => {
  // exe: ai/scorer-sort.py, "all prices equal" — 0x4AEBE0 with 0x441960
  // (ai/plan-list.md § The list and its order): up to 8 entries the short sort
  // 0x4AED90 puts the second listed first; past 8 the partition round the
  // middle entry (0x4AECA2) puts the middle there.
  const exe: Record<number, number[]> = {
    1: [0],
    2: [1, 0],
    3: [1, 2, 0],
    4: [1, 2, 3, 0],
    5: [1, 2, 3, 4, 0],
    6: [1, 2, 3, 4, 5, 0],
    7: [1, 2, 3, 4, 5, 6, 0],
    8: [1, 2, 3, 4, 5, 6, 7, 0],
    9: [4, 1, 2, 3, 0, 5, 6, 7, 8],
    10: [5, 1, 2, 3, 4, 0, 6, 7, 8, 9],
    11: [5, 1, 2, 3, 4, 0, 6, 7, 8, 9, 10],
    12: [6, 1, 2, 3, 4, 5, 0, 7, 8, 9, 10, 11],
    13: [6, 1, 2, 3, 4, 5, 0, 7, 8, 9, 10, 11, 12],
    14: [7, 1, 2, 3, 4, 5, 6, 0, 8, 9, 10, 11, 12, 13],
    15: [7, 1, 2, 3, 4, 5, 6, 0, 8, 9, 10, 11, 12, 13, 14],
    16: [8, 1, 2, 3, 4, 5, 6, 7, 0, 9, 10, 11, 12, 13, 14, 15]
  }
  for (let n = 1; n <= LIST_ROOM; n++) {
    expect(sortedPlaces(new Array(n).fill(1000)), `${n} equal`).toEqual(exe[n])
  }
})

test('R2: highest price first, and a tie at the top by the sort’s machinery', { tag: '@nodata' }, () => {
  // exe: ai/scorer-sort.py, "two prices" — the comparator `b − a` (0x441960).
  expect(sortedPlaces([5000, 1000])).toEqual([0, 1])
  expect(sortedPlaces([1000, 5000])).toEqual([1, 0])
  // [3000, 3000, 1000] puts the second first, [3000, 1000, 3000] the third.
  expect(sortedPlaces([3000, 3000, 1000])).toEqual([1, 0, 2])
  expect(sortedPlaces([1000, 3000, 3000])).toEqual([1, 2, 0])
  expect(sortedPlaces([3000, 1000, 3000])).toEqual([2, 0, 1])
  expect(sortedPlaces([2000, 4000, 4000, 4000, 1000])).toEqual([1, 2, 3, 0, 4])
})

test('R2: a deed priced above 0 is kept, sixteen at most, the first sixteen listed', { tag: '@nodata' }, () => {
  // exe: ai/plan-list.md § The list and its order — 0 or below is not kept
  // (0x443F7F..0x443F85); the count refuses a record before it is priced once
  // it is 16 (0x4423CE..0x4423D5).
  const prices = [0, -5, 300, ...new Array(20).fill(0).map((_, i) => 100 + i)]
  const deeds = prices.map((_, place) => deedAt(place))
  const priced: number[] = []
  const list = listPlans(deeds, (deed) => {
    priced.push(deed.skill)
    return prices[deed.skill]
  })
  expect(list).toHaveLength(LIST_ROOM)
  // The first sixteen kept are places 2..17; 18 and on are never priced.
  expect(list.map((entry) => entry.deed.skill).sort((a, b) => a - b)).toEqual(
    new Array(16).fill(0).map((_, i) => i + 2)
  )
  expect(priced).toEqual(new Array(18).fill(0).map((_, i) => i))
  expect(list[0].deed.skill).toBe(2)
})

test('R2: the head’s price word 0 is no plan', { tag: '@nodata' }, () => {
  // exe: 0x4419E2..0x4419E6 — the answer is whether the head's 16-bit price
  // word is not 0.
  const at = (price: number): Entry[] => [{ deed: { ...deedAt(0), skill: NO_SKILL }, price }]
  expect(hasPlan([])).toBe(false)
  expect(hasPlan(at(1640))).toBe(true)
  expect(hasPlan(at(0x10000))).toBe(false)
  expect(hasPlan(at(0x10001))).toBe(true)
})

test('R3: the next plan is the next entry, while there is one', { tag: '@nodata' }, () => {
  // exe: ai/walk.md § The turn, 0x4416FB..0x441729 — the cursor `[ai+0x10E]`
  // moves on one; inside the count with a price of 0 or more, that entry.
  const list: Entry[] = [5000, 3000].map((price, place) => ({ deed: deedAt(place), price }))
  expect(nextPlan(list, 0)).toBe(1)
  expect(nextPlan(list, 1)).toBeNull()
})
