// THE LOADING PAGE a battle loads under (`pigmap/loading-page.md` and
// `pigmap/notes.md` § The briefing page, in the disasm repo). Every expected
// value is the exe's, cited beside it.

import { test, expect } from '@playwright/test'

import { LOAD_BAR, MULTI_PLAYER_PAGE, barFill, holdsForKey, pageArt } from '../src/lib/game/loadPage'

test('R1 a battle of more than one side loads under loadmult, whatever the position', { tag: '@nodata' }, () => {
  // exe: pigmap/loading-page.md, 0x47E095 → 0x47E0EE `push esi` (1), and
  // 0x47E905 → 0x47E981 `push 1`: any side count but 1 is mode 1, whose name
  // is [0x4CFB18] = 0x4CFB68, `language\tims\loadmult.bmp` (0x45CBED).
  expect(MULTI_PLAYER_PAGE).toBe('loadmult')
  for (const sides of [2, 3, 4]) {
    expect(pageArt(sides, 0)).toBe('loadmult')
    expect(pageArt(sides, 7)).toBe('loadmult')
  }
})

test('UNCHANGED one side keeps the campaign page of its position', { tag: '@nodata' }, () => {
  // exe: pigmap/notes.md § The briefing page — mode 2 is
  // `briefing\level%d.bmp` with %d the position; mode 5, the training ground
  // (map 10, position 0), `level0.bmp` (0x47E0DE..0x47E0EC).
  expect(pageArt(1, 0)).toBe('level0')
  expect(pageArt(1, 1)).toBe('level1')
  expect(pageArt(1, 25)).toBe('level25')
})

test('R1 a battle of more than one side starts with no PRESS ANY KEY hold', { tag: '@nodata' }, () => {
  // exe: pigmap/loading-page.md, 0x47E2BC..0x47E2D2 — the hold 0x45D2E0 is
  // called only when [g+0x398], the side count, is 1.
  expect(holdsForKey(1)).toBe(true)
  for (const sides of [2, 3, 4]) expect(holdsForKey(sides)).toBe(false)
})

test('R1 the bar is the exe\'s: at (152, 451), 15 source rows drawn 16 high, in 17 steps', { tag: '@nodata' }, () => {
  // exe: pigmap/loading-page.md, 0x45CD5C..0x45CDD5 — [0x4BC8F0] = 152,
  // [0x4BC8F8] = 451, the source (0, 0)-(fill, 15) (`push 0xf`, 0x45CD99),
  // the destination's bottom top - trunc(-15) + 1 ([0x4BC900] = -15), and the
  // counter capped at 17 (0x45CFB0).
  expect(LOAD_BAR.x).toBe(152)
  expect(LOAD_BAR.y).toBe(451)
  expect(LOAD_BAR.sourceHeight).toBe(15)
  expect(LOAD_BAR.height).toBe(16)
  expect(LOAD_BAR.steps).toBe(17)
})

test('R1 the fill is the step count times the float 1/17 times 328, truncated', { tag: '@nodata' }, () => {
  // exe: pigmap/loading-page.md, 0x45CD5C..0x45CD6E — [0x4BC8E0] = 1/17 as a
  // float, [0x4BC8E8] = 328.0, made whole by 0x4AE390, which truncates.
  expect(LOAD_BAR.width).toBe(328)
  expect(barFill(0)).toBe(0)
  // 328 / 17 = 19.29…: the first step is 19, not 19.29 nor 20.
  expect(barFill(1)).toBe(19)
  // 16 × 19.294… = 308.70…: truncated, not rounded to 309.
  expect(barFill(16)).toBe(308)
  // The last stage fills the bar whole: the float 1/17 times 17 is a hair
  // over 1, so the truncation still gives 328.
  expect(barFill(17)).toBe(328)
})
