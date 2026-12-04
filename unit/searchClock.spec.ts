// The battle clock the path search's budget runs on, driven by hand. Pure, no
// Electron.
//
// Every number asserted is the exe's 0x481140, read whole in
// `ai/path-search.md` § The budget (0x481140..0x4811A0), and the budget it is
// held to, the clock + 8 (0x461B1E..0x461B27).

import { test, expect } from '@playwright/test'

import { CELL_CAP_MS, SEARCH_BUDGET, millisecondClock, stillClock } from '../src/lib/game/searchClock'

/** A millisecond reader the spec moves, and the clock over it. */
const handClock = (): { pass: (ms: number) => void; clock: ReturnType<typeof millisecondClock> } => {
  let ms = 5000
  return {
    pass: (by) => {
      ms += by
    },
    clock: millisecondClock(() => ms)
  }
}

test('R1: the budget is 8 hundredths, and a cell over 200 ms counts as 200', { tag: '@nodata' }, () => {
  // exe: 0x461B24 — `add ecx, 8`.
  expect(SEARCH_BUDGET).toBe(8)
  // exe: 0x481155..0x48115C — `cmp eax, 0xC8` / `jle`, else 0xC8.
  expect(CELL_CAP_MS).toBe(200)
  const { pass, clock } = handClock()
  clock.begin()
  pass(5000)
  // 200 ms counted: 200 × 100 / 1000 = 20 hundredths (0x48116F..0x48118E).
  expect(clock.tick()).toBe(20)
  pass(200)
  expect(clock.tick()).toBe(40)
  pass(201)
  expect(clock.tick()).toBe(60)
})

test('R1: a cell under 10 ms still counts in the total; only the hundredths are rounded', { tag: '@nodata' }, () => {
  // exe: 0x481161..0x481169 adds the time to the running total [host+0x494],
  // and 0x48116F..0x48118E writes the clock from the total, rounded down: ten
  // cells of 9 ms are 90 ms, 9 hundredths, not 0.
  const { pass, clock } = handClock()
  clock.begin()
  const seen: number[] = []
  for (let cell = 0; cell < 10; cell++) {
    pass(9)
    seen.push(clock.tick())
  }
  expect(seen).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
})

test('R1: a search gets 71 to 80 ms: where the total stood in its hundredth', { tag: '@nodata' }, () => {
  // exe: the budget is the clock + 8 (0x461B1E..0x461B27) and a cell is
  // refused once the clock is at or past it (0x4638C6..0x4638D3); the clock
  // is the total ÷ 10, rounded down. `ai/path-search.md` § The budget: "71 to
  // 80 ms of real time (the total stood anywhere in its hundredth when the
  // budget was set)".
  const reaches = (phase: number, after: number): boolean => {
    const { pass, clock } = handClock()
    clock.begin()
    pass(phase)
    clock.tick()
    const budget = clock.begin() + SEARCH_BUDGET
    pass(after)
    return clock.tick() >= budget
  }
  expect(reaches(0, 79)).toBe(false)
  expect(reaches(0, 80)).toBe(true)
  expect(reaches(9, 70)).toBe(false)
  expect(reaches(9, 71)).toBe(true)
})

test('R1: a search never stamps: its first cell counts the work since the last stamp', { tag: '@nodata' }, () => {
  // exe: 0x461B1E..0x461B27 — the budget is `[0x520878]` + 8, read, with no
  // call of 0x481140 and no store to [host+0x490]; the first cell's 0x481140
  // counts from the stamp last written (0x47FC66, the driver pass's end; in
  // the brain's process the decision's start). `ai/path-search.md` § The
  // budget: the step's think and plan run before the search.
  const thought = (ms: number): { budget: number; first: number } => {
    const { pass, clock } = handClock()
    clock.stamp()
    pass(ms)
    const budget = clock.begin() + SEARCH_BUDGET
    return { budget, first: clock.tick() }
  }
  // 70 ms of thinking: 7 hundredths at the first cell, one short of 8.
  expect(thought(70)).toEqual({ budget: 8, first: 7 })
  // 80 ms: the first cell is at the budget and refused (0x4638C6..0x4638D3).
  expect(thought(80)).toEqual({ budget: 8, first: 8 })
  // A second of it counts as 200 ms, one call's most (0x481155..0x48115C).
  expect(thought(1000)).toEqual({ budget: 8, first: 20 })
})

test('R1: between two searches the work counts in the second’s first cell', { tag: '@nodata' }, () => {
  // exe: the first search's last cell re-stamps (0x481194) and the second's
  // budget is set without a stamp (0x461B1E..0x461B27): the work between
  // them — a chooser's search, then the walk's — is the second's first cell.
  const { pass, clock } = handClock()
  clock.stamp()
  clock.begin()
  pass(30)
  expect(clock.tick()).toBe(3)
  pass(50)
  const budget = clock.begin() + SEARCH_BUDGET
  expect(budget).toBe(11)
  pass(0)
  expect(clock.tick()).toBe(8)
})

test('a stamp drops the time before it, as the driver pass’s end does', { tag: '@nodata' }, () => {
  // exe: 0x47FC66 writes [host+0x490] and leaves the total [host+0x494]
  // alone: the time before the stamp is never counted by 0x481140. In the
  // brain's process the stamp is each decision's start, so the time between
  // two decisions is not the next one's.
  const { pass, clock } = handClock()
  pass(1000)
  clock.stamp()
  const budget = clock.begin() + SEARCH_BUDGET
  expect(budget).toBe(8)
  pass(5)
  expect(clock.tick()).toBe(0)
})

test('the still clock never moves: every search runs to its end', { tag: '@nodata' }, () => {
  const budget = stillClock.begin() + SEARCH_BUDGET
  for (let cell = 0; cell < 1000; cell++) expect(stillClock.tick()).toBeLessThan(budget)
})
