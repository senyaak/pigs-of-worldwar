// THE C RUNTIME'S `qsort`, 0x4AEBE0 (`ai/qsort.md`) — the exe's own sort, for
// the lists it sorts with it: the computer's plans (lib/game/planList.ts) and
// its enemies (lib/game/targetPick.ts).
//
// It keeps no order among equal entries: where a tie falls depends on how many
// entries there are and on every other one's place and key. The player sees
// that as whom the computer goes for and what it does, so a list the exe sorts
// this way is sorted by this module, never by `Array.sort`, which is stable.
//
// Pure: a list in, sorted in place.

/** A comparison: below 0 when `a` goes before `b`, 0 when they are equal. */
export type Compare<T> = (a: T, b: T) => number

/** The short sort's reach: up to 8 entries (0x4AEC3D). */
const SHORT = 8

/**
 * **0x4AED90, the short sort**: from the last place back, the first entry in
 * the current order that the comparison puts last (`jle` at 0x4AEDC5 keeps
 * the earlier of two equal ones) is swapped into that place (0x4AEDD2).
 */
function shortSort<T>(list: T[], lo: number, hi: number, compare: Compare<T>): void {
  for (let last = hi; last > lo; last--) {
    let max = lo
    for (let p = lo + 1; p <= last; p++) if (compare(list[p], list[max]) > 0) max = p
    swap(list, max, last)
  }
}

/** 0x4AEDF0, the byte swap of two entries. */
function swap<T>(list: T[], a: number, b: number): void {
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
export function qsort<T>(list: T[], compare: Compare<T>): void {
  if (list.length < 2) return
  const stack: [number, number][] = []
  let lo = 0
  let hi = list.length - 1
  for (;;) {
    const size = hi - lo + 1
    if (size <= SHORT) {
      shortSort(list, lo, hi, compare)
    } else {
      swap(list, lo + (size >> 1), lo)
      let loGuy = lo
      let hiGuy = hi + 1
      for (;;) {
        do loGuy++
        while (loGuy <= hi && compare(list[loGuy], list[lo]) <= 0)
        do hiGuy--
        while (hiGuy > lo && compare(list[hiGuy], list[lo]) >= 0)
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
