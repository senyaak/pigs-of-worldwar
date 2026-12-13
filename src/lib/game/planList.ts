// THE COMPUTER'S LIST OF PLANS — what its scorer keeps, in the order it sorts
// them (`ai/plan-list.md` § The list and its order).
//
// Each deed the lister makes (lib/game/lister.ts) is priced; one priced above
// 0 is kept, sixteen at most, the first sixteen in the lister's order
// (0x443F7F..0x443F85, 0x4423CE..0x4423D5). The list is then sorted highest
// price first by the C runtime's quicksort 0x4AEBE0 with the comparator
// 0x441960, `b − a` on the price; that sort keeps no order among equal
// prices, so a tie falls where its machinery leaves it, not to the first or
// the last listed. The head is the plan, and a head whose price WORD is 0 is
// no plan at all (0x4419E2..0x4419E6).
//
// Pure: priced deeds in, the list out.

import type { Deed } from './lister'

/** A deed the scorer kept, with its price `[+0x1C]`. */
export interface Entry {
  deed: Deed
  price: number
}

/** The list's room: sixteen entries, `[ai+0x120]` to `[ai+0x320]` (0x4423CE). */
export const LIST_ROOM = 16

/** The short sort's reach: up to 8 entries (0x4AEC3D). */
const SHORT = 8

/** **The comparator 0x441960**: `[b+0x1C] − [a+0x1C]`, highest first. */
const comparator = (a: Entry, b: Entry): number => b.price - a.price

/**
 * **0x4AED90, the short sort**: from the last place back, the first entry in
 * the current order that the comparator puts last (`jle` at 0x4AEDC5 keeps
 * the earlier of two equal ones) is swapped into that place (0x4AEDD2).
 */
function shortSort(list: Entry[], lo: number, hi: number): void {
  for (let last = hi; last > lo; last--) {
    let max = lo
    for (let p = lo + 1; p <= last; p++) if (comparator(list[p], list[max]) > 0) max = p
    swap(list, max, last)
  }
}

/** 0x4AEDF0, the byte swap of two entries. */
function swap(list: Entry[], a: number, b: number): void {
  if (a === b) return
  const one = list[a]
  list[a] = list[b]
  list[b] = one
}

/**
 * **0x4AEBE0, the C runtime's `qsort`** (read whole with its helpers,
 * 0x4AEBE0..0x4AED80): up to 8 entries the short sort; more, a partition
 * round the middle entry swapped to the front (0x4AECA2), scanning from both
 * ends with `jle` / `jge` against it (0x4AECC6, 0x4AECDC), the larger side
 * kept on a stack of ranges and the smaller sorted first (0x4AED07..0x4AED80).
 * In place.
 */
export function crtSort(list: Entry[]): void {
  if (list.length < 2) return
  const stack: [number, number][] = []
  let lo = 0
  let hi = list.length - 1
  for (;;) {
    const size = hi - lo + 1
    if (size <= SHORT) {
      shortSort(list, lo, hi)
    } else {
      swap(list, lo + (size >> 1), lo)
      let loGuy = lo
      let hiGuy = hi + 1
      for (;;) {
        do loGuy++
        while (loGuy <= hi && comparator(list[loGuy], list[lo]) <= 0)
        do hiGuy--
        while (hiGuy > lo && comparator(list[hiGuy], list[lo]) >= 0)
        if (hiGuy < loGuy) break
        swap(list, loGuy, hiGuy)
      }
      swap(list, lo, hiGuy)
      if (hiGuy - 1 - lo >= hi - loGuy) {
        if (lo + 1 < hiGuy) stack.push([lo, hiGuy - 1])
        if (loGuy < hi) {
          lo = loGuy
          continue
        }
      } else {
        if (loGuy < hi) stack.push([loGuy, hi])
        if (lo + 1 < hiGuy) {
          hi = hiGuy - 1
          continue
        }
      }
    }
    const next = stack.pop()
    if (next === undefined) return
    ;[lo, hi] = next
  }
}

/**
 * **The list a think makes**: each deed priced in the lister's order, the
 * ones above 0 kept until sixteen are (the count refuses a record before it
 * is priced, 0x4423D5), then sorted (0x441980). The scorer prices a record
 * and may write into it — the spot search of kind 0x2000 its point and, in a
 * game of several players, its crate (0x443979..0x443DA6) — so a price comes
 * back as a number or as the record rewritten with its price.
 */
export function listPlans(deeds: readonly Deed[], price: (deed: Deed) => number | Entry): Entry[] {
  const list: Entry[] = []
  for (const deed of deeds) {
    if (list.length >= LIST_ROOM) break
    const priced = price(deed)
    const entry = typeof priced === 'number' ? { deed, price: priced } : priced
    if (entry.price > 0) list.push(entry)
  }
  crtSort(list)
  return list
}

/** **Whether the list has a plan**: its head's price WORD, the low 16 bits of
 * `[+0x1C]`, is not 0 (0x4419E2..0x4419E6). */
export const hasPlan = (list: readonly Entry[]): boolean => list.length > 0 && (list[0].price & 0xffff) !== 0

/**
 * **The next plan after one answers no path** (0x4416FB..0x441729): the cursor
 * `[ai+0x10E]` moves on one, and the entry there is the plan while the cursor
 * is inside the count and its price is 0 or more. Null when there is none.
 */
export function nextPlan(list: readonly Entry[], cursor: number): number | null {
  const next = cursor + 1
  return next < list.length && list[next].price >= 0 ? next : null
}
