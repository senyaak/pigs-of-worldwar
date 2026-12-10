// PHASE 002 (domain) — MODE 16, the hurt pig watched: how long the camera stays
// on a pig the turn's end left under twenty points. Pure, no Electron.
//
// The exe's shape (`turns/mode-machine.md` § Modes 15 and 16 in the disasm
// repo): the pass stamps `[game+0x4B0]` (0x49785C), and mode 16's arm
// (0x4919DD..0x491A6C) measures against `[game+0x4AC]`, 298 hundredths: no key
// ends it before half (0x491A2F), any key but the pause bit does after
// (0x491A37..0x491A43), and with none it runs past the whole (0x491A45).

import { test, expect } from '@playwright/test'

import {
  HURT_WATCH_FLOOR_SECONDS,
  HURT_WATCH_SECONDS,
  cutHurtWatch,
  hurtWatchOver,
  watchHurt
} from '../src/lib/game/hurtWatch'

/** The battle's step, 1/25 s. */
const STEP = 1 / 25

test('the watch is 298 hundredths, and half of it takes no key', { tag: '@nodata' }, () => {
  // exe: turns/notes.md § The start-of-turn timeout — `[game+0x4AC]` is 0x12A,
  // 298 hundredths; mode 16 halves it (`sar eax, 1`, 0x491A2D).
  expect(HURT_WATCH_SECONDS).toBeCloseTo(2.98, 9)
  expect(HURT_WATCH_FLOOR_SECONDS).toBeCloseTo(1.49, 9)
})

test('with no key the watch runs past the whole of it', { tag: '@nodata' }, () => {
  const watch = watchHurt(7)
  let steps = 0
  while (!hurtWatchOver(watch, STEP)) steps++
  // exe: 0x491A45 — `jbe` stays while the hundredths are 298 or fewer, so the
  // watch ends on the first step past 2.98 s: the 75th of 40 ms.
  expect(steps + 1).toBe(75)
  expect(watch.pig).toBe(7)
})

test('a key in the first half is not taken, and one after it ends the watch', { tag: '@nodata' }, () => {
  const watch = watchHurt(7)
  hurtWatchOver(watch, 1)
  // exe: 0x491A2F — `jbe` back to the step's end while the hundredths are half
  // of 298 or fewer: no key is read.
  expect(cutHurtWatch(watch), 'a second in').toBe(false)
  expect(hurtWatchOver(watch, STEP)).toBe(false)
  hurtWatchOver(watch, 0.5)
  // exe: 0x491A37..0x491A43 — past the half, any input without the pause bit.
  expect(cutHurtWatch(watch), 'past the half').toBe(true)
  expect(hurtWatchOver(watch, STEP), 'the watch is over').toBe(true)
})
