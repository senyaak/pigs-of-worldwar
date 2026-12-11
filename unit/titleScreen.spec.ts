// The title screen, 0x45CFD0 (`frontend/title-screen.md`): PRESS ANY KEY
// over `title.bmp`, once per launch between the opening films and the main
// menu. Every expected value is the exe's, cited beside it.

import { test, expect } from '@playwright/test'

import {
  ANY_X,
  FrontendEntry,
  TITLE_SOUND,
  TITLE_WORDS,
  TitleClock,
  TitlePicture,
  WORDS_Y,
  titleOver,
  titleShows,
  wordPlaces,
  wordXs,
  wordY
} from '../src/lib/game/titleScreen'
import type { WordRow } from '../src/lib/game/titleScreen'

/** The shipped words' widths, PRESS, ANY, KEY: 62, 40 and 39 — measured off
 * the BMP headers of `Language/Tims/Title/PRESS.bmp`, `ANY.bmp`, `KEY.bmp`. */
const SHIPPED: WordRow = [62, 40, 39]

const NO_EXIT = { controlHeld: false, keyCounted: false }

test('R1: the four pictures, the title then PRESS, ANY, KEY', { tag: '@nodata' }, () => {
  // exe: 0x45CFE5, 0x45D014, 0x45D04E, 0x45D07C — `language\tims\title\`
  // title.bmp (0x4D0160), press.bmp (0x4D0140), any.bmp (0x4D0124),
  // key.bmp (0x4D0108), loaded and drawn in that order (0x45D0F4, 0x45D1CD).
  expect([TitlePicture.Title, ...TITLE_WORDS]).toEqual(['title', 'press', 'any', 'key'])
})

test('R1: the words stand on y 443, placed off ANY at 323 with a gap of 10', { tag: '@nodata' }, () => {
  // exe: `mov edx, 0x1bb` 0x45D044, stored as all three words' y.
  expect(WORDS_Y).toBe(443)
  // exe: 0x143 stored as ANY's x (0x45D08F) and read at 0x45D14E.
  expect(ANY_X).toBe(323)
  // exe: 0x45D15D..0x45D170 — PRESS at ANY − width(PRESS) − 10, KEY at
  // ANY + width(ANY) + 10; the stored 0xF8 and 0x176 are never read.
  expect(wordXs(SHIPPED)).toEqual([251, 323, 373])
  expect(wordXs([100, 7, 50])).toEqual([213, 323, 340])
})

test('R1: each word bobs 5 pixels on the sine of the clock, a quarter turn apart', { tag: '@nodata' }, () => {
  // exe: phases 0, 0x400, 0x800 (0x45D10B..0x45D111); the step is the phase
  // plus 5 a millisecond, masked to 0xFFF (0x45D1DE..0x45D1E3); the sine half
  // of the 4096-step table (0x45D1E9) times −5.0 (0x4BC908, 0x45D1F0),
  // truncated (0x45D1F6) and taken off 443 (0x45D20D).
  // At 0 ms: PRESS at sin 0, ANY at the quarter turn, KEY at the half.
  expect([0, 1, 2].map((word) => wordY(word as 0 | 1 | 2, 0))).toEqual([443, 448, 443])
  // At 1024 ms, 5120 steps on: PRESS at the quarter, ANY at the half, KEY at
  // three quarters.
  expect([0, 1, 2].map((word) => wordY(word as 0 | 1 | 2, 1024))).toEqual([448, 443, 438])
  // Truncation: one step past the quarter turn is 4.99999…, drawn as 4.
  expect(wordY(0, 205)).toBe(447)
  // A turn is 4096 / 5 = 819.2 ms; 4096 ms is five turns exactly.
  for (const t of [0, 77, 205, 1500]) expect(wordY(1, t + 4096)).toBe(wordY(1, t))
  // Over 4096 ms, every step of every word: 5 either way, no more.
  const ys = Array.from({ length: 4096 }, (_, t) => [wordY(0, t), wordY(1, t), wordY(2, t)]).flat()
  expect([Math.min(...ys), Math.max(...ys)]).toEqual([438, 448])
  expect(wordPlaces(SHIPPED, 0)).toEqual([
    { x: 251, y: 443 },
    { x: 323, y: 448 },
    { x: 373, y: 443 }
  ])
})

test('R1: a pass draws at the clock of the pass before last; the first two at 0', { tag: '@nodata' }, () => {
  // exe: stamped as it opens (0x45D1AC); each pass that does not leave adds
  // the gap between the two stamps before (0x45D261..0x45D26C) and stamps
  // anew (0x45D290).
  const clock = new TitleClock(1000.6)
  expect(clock.at()).toBe(0)
  clock.pass(1016.2)
  expect(clock.at()).toBe(0)
  clock.pass(1033.9)
  expect(clock.at()).toBe(16)
  clock.pass(1050)
  expect(clock.at()).toBe(33)
})

test('R1: it opens with entry 23 of the front end\'s bank at volume 100', { tag: '@nodata' }, () => {
  // exe: 0x43A780 at 0x45D1C8 with `push 0x17` (0x45D1BC) and `push 0x64`
  // (0x45D1BA); entry 23 of Fesounds.srl is COINFLIP (anim/unplaced-sounds.md).
  expect(TITLE_SOUND).toEqual({ index: 23, gain: 1 })
})

test('R2: a bound control or a counted key leaves it, and nothing else does', { tag: '@nodata' }, () => {
  // exe: 0x480870 at 0x45D243, then `[0x520840]` at 0x45D259; no clock test
  // in the loop, so it waits for ever.
  expect(titleOver(NO_EXIT)).toBe(false)
  expect(titleOver({ controlHeld: true, keyCounted: false })).toBe(true)
  expect(titleOver({ controlHeld: false, keyCounted: true })).toBe(true)
})

test('R3: it shows as the front end opens at launch, not on a return from a battle', { tag: '@nodata' }, () => {
  // exe: 0x427270..0x427297 — called on the argument 0, the launch
  // (0x47DFEA), or the latch `[g+4]`, which the title clears (0x45D0E0); a
  // return from a battle passes 1 or 2 (0x47E82E).
  expect(titleShows(FrontendEntry.Launch)).toBe(true)
  expect(titleShows(FrontendEntry.AfterBattle)).toBe(false)
})
