// CREDITS' rules (lib/game/credits.ts).
//
// Every number asserted here is read out of the exe; the comment beside each
// says where (`frontend/credits.md` in the disasm repo, and the addresses).

import { test, expect } from '@playwright/test'

import {
  CREDIT_ROWS,
  DRAWN_FROM,
  DRAWN_TO,
  MS_PER_UNIT,
  NAME_X,
  ROLE_X,
  ROW_PITCH,
  START_Y,
  WRAP_UNDER,
  creditsLeaveTick,
  creditsTick,
  drawnRows,
  freshCredits,
  nameText,
  roleText
} from '../src/lib/game/credits'

test('the list is record 45 own: 18 rows, names 503 + 2i, roles 504 + 2i, two boxes', { tag: '@nodata' }, () => {
  // exe: the per-screen item count [0x4C0EE8 + 4·45] = 0x12 (0x4C0F9C), the
  // count the item loop walks (0x427B4C..0x427B8B).
  expect(CREDIT_ROWS).toBe(18)
  // exe: lea ecx,[esi+esi+0x1F7] (0x42911B) and [esi+esi+0x1F8] (0x42914E).
  expect(nameText(0)).toBe(0x1f7)
  expect(roleText(0)).toBe(0x1f8)
  expect(nameText(17)).toBe(537)
  expect(roleText(17)).toBe(538)
  // exe: the boxes (100, 80i) and (500, 80i), 500 × 60 (0x429129..0x429165).
  expect(NAME_X).toBe(100)
  expect(ROLE_X).toBe(500)
  expect(ROW_PITCH).toBe(80)
})

test('the scroll is the wall clock: 1000, then one unit every 10 ms', { tag: '@nodata' }, () => {
  const state = freshCredits()
  // exe: the enter preamble's start pair, [0x4C0A58] = 1000 (0x41B3F1).
  expect(state.y).toBe(START_Y)
  expect(START_Y).toBe(1000)
  // exe: the first tick restarts the clock and writes 1000 − 0/10 − 1
  // (0x424AEC..0x424B1A).
  creditsTick(state, 5000)
  expect(state.y).toBe(999)
  // exe: (timeGetTime − start) / 10, unsigned (0x424B08..0x424B14).
  expect(MS_PER_UNIT).toBe(10)
  creditsTick(state, 5000 + 1234)
  expect(state.y).toBe(1000 - 123 - 1)
  // The ticks themselves move nothing: a second tick at the same moment
  // leaves the y where it is.
  creditsTick(state, 5000 + 1234)
  expect(state.y).toBe(876)
  // 100 units a second whatever the frame rate: ten seconds is 1000 units.
  creditsTick(state, 15000)
  expect(state.y).toBe(1000 - 1000 - 1)
})

test('under −9440 the list starts again from 1000 and the clock restarts', { tag: '@nodata' }, () => {
  const state = freshCredits()
  creditsTick(state, 0)
  // exe: cmp eax, 0xFFFFDB20 (0x424AD8) — −9440; still on it, no wrap yet.
  expect(WRAP_UNDER).toBe(-9440)
  creditsTick(state, 104_400)
  expect(state.y).toBe(-9441)
  // exe: the next tick puts it back to 1000 (0x424AE1), restarts the clock
  // because the y IS the start (0x424AEE), and writes 999.
  creditsTick(state, 104_440)
  expect(state.y).toBe(999)
  creditsTick(state, 104_440 + 500)
  expect(state.y).toBe(949)
})

test('the words wait ten ticks and show on the eleventh', { tag: '@nodata' }, () => {
  const state = freshCredits()
  // exe: the preamble hides them, [0x512EA0] = 100 (0x41B36C); widget 0
  // steps 10 a tick while under 100 and the words are unhidden on the tick
  // it is found at 100 (0x424B1F..0x424B33).
  for (let tick = 1; tick <= 10; tick++) {
    creditsTick(state, tick * 40)
    expect(state.wordsShown, `tick ${tick}`).toBe(false)
  }
  creditsTick(state, 440)
  expect(state.wordsShown).toBe(true)
})

test('a row is drawn only while its y is −50..900', { tag: '@nodata' }, () => {
  // exe: cmp eax, 0x384 / cmp eax, −0x32 on [+0x3C] + 80i (0x4290E8, 0x4290EF).
  expect(DRAWN_FROM).toBe(-50)
  expect(DRAWN_TO).toBe(900)
  const state = freshCredits()
  for (let tick = 1; tick <= 11; tick++) creditsTick(state, 0)
  expect(drawnRows(state), 'at 999 the first row is still under 900').toEqual([])
  creditsTick(state, 990)
  expect(state.y).toBe(900)
  expect(drawnRows(state)).toEqual([{ row: 0, y: 900 }])
  // The last row, 17, sits 1360 under the first: drawn from y −460 down to
  // y −1410, and after it nothing until the wrap.
  creditsTick(state, (999 + 460) * 10)
  expect(drawnRows(state).map((r) => r.row)).toContain(17)
  creditsTick(state, (999 + 1410) * 10)
  expect(drawnRows(state).map((r) => r.row)).toEqual([17])
  creditsTick(state, (999 + 1411) * 10)
  expect(drawnRows(state)).toEqual([])
})

test('the leave hides the words at once and is done eleven ticks on', { tag: '@nodata' }, () => {
  const state = freshCredits()
  for (let tick = 1; tick <= 20; tick++) creditsTick(state, tick * 40)
  expect(state.wordsShown).toBe(true)
  // exe: [0x512EA0] = 100 on every leave tick (0x425E27); the frame steps
  // 100 → 0 by 10 (0x425E43), and the tick it is found at 0 says done
  // (0x425E3D → 0x425654).
  for (let tick = 1; tick <= 10; tick++) {
    expect(creditsLeaveTick(state), `leave tick ${tick}`).toBe(false)
    expect(state.wordsShown).toBe(false)
    expect(drawnRows(state)).toEqual([])
  }
  expect(creditsLeaveTick(state)).toBe(true)
})
