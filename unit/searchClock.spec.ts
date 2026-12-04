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

test('the time before a search begins is not the search’s', { tag: '@nodata' }, () => {
  // The brain's process draws no picture between the stamp and the search,
  // so its first cell counts from the search's own start (lib/game/
  // searchClock.ts, `begin`): a second of thinking before it costs nothing.
  const { pass, clock } = handClock()
  pass(1000)
  const budget = clock.begin() + SEARCH_BUDGET
  pass(5)
  expect(clock.tick()).toBeLessThan(budget)
})

test('the still clock never moves: every search runs to its end', { tag: '@nodata' }, () => {
  const budget = stillClock.begin() + SEARCH_BUDGET
  for (let cell = 0; cell < 1000; cell++) expect(stillClock.tick()).toBeLessThan(budget)
})
