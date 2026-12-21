// PHASE 002 (domain) — MODES 15 AND 16, the dying and the hurt pig watched: how
// long the camera stays on a pig the turn's end found dying, or left under
// twenty points. Pure, no Electron.
//
// The exe's shape (`turns/mode-machine.md` § Modes 15 and 16 in the disasm
// repo): the pass stamps `[game+0x4A8]` (0x4977F0) or `[game+0x4B0]`
// (0x49785C), and the arms (0x491908..0x4919BA, 0x4919DD..0x491A6C) measure
// against `[game+0x4A4]` or `[game+0x4AC]`, both 298 hundredths: no key ends
// it before half (0x49195E, 0x491A2F), any key but the pause bit does after
// (0x491966..0x491972, 0x491A37..0x491A43), and with none it runs past the
// whole (0x491974, 0x491A45). Then the pig decides: mode 15 goes on only once
// its pig is in state 8 (0x49198A..0x4919B0).

import { test, expect } from '@playwright/test'

import {
  HURT_WATCH_FLOOR_SECONDS,
  HURT_WATCH_SECONDS,
  cutHurtWatch,
  hurtWatchOver,
  watchDying,
  watchHurt
} from '../src/lib/game/hurtWatch'

/** The battle's step, 1/25 s. */
const STEP = 1 / 25

test('the watch is 298 hundredths, and half of it takes no key', { tag: '@nodata' }, () => {
  // exe: turns/notes.md § The start-of-turn timeout — `[game+0x4A4]` and
  // `[game+0x4AC]` are both 0x12A, 298 hundredths; the arms halve it (`sar
  // eax, 1`, 0x491A2D).
  expect(HURT_WATCH_SECONDS).toBeCloseTo(2.98, 9)
  expect(HURT_WATCH_FLOOR_SECONDS).toBeCloseTo(1.49, 9)
})

test('with no key the watch runs past the whole of it', { tag: '@nodata' }, () => {
  const watch = watchHurt(7)
  let steps = 0
  while (!hurtWatchOver(watch, STEP, true)) steps++
  // exe: 0x491A45 — `jbe` stays while the hundredths are 298 or fewer, so the
  // watch ends on the first step past 2.98 s: the 75th of 40 ms.
  expect(steps + 1).toBe(75)
  expect(watch.pig).toBe(7)
})

test('a key in the first half is not taken, and one after it ends the watch', { tag: '@nodata' }, () => {
  const watch = watchHurt(7)
  hurtWatchOver(watch, 1, true)
  // exe: 0x491A2F — `jbe` back to the step's end while the hundredths are half
  // of 298 or fewer: no key is read.
  expect(cutHurtWatch(watch), 'a second in').toBe(false)
  expect(hurtWatchOver(watch, STEP, true)).toBe(false)
  hurtWatchOver(watch, 0.5, true)
  // exe: 0x491A37..0x491A43 — past the half, any input without the pause bit.
  expect(cutHurtWatch(watch), 'past the half').toBe(true)
  expect(hurtWatchOver(watch, STEP, true), 'the watch is over').toBe(true)
})

test('R1 mode 15 runs the same watch, and goes on only with its pig gone', { tag: '@nodata' }, () => {
  const watch = watchDying(9)
  expect(watch.dying).toBe(true)
  let steps = 0
  while (!hurtWatchOver(watch, STEP, false) && steps < 200) steps++
  // exe: 0x49197C..0x4919B0 — past the whole watch (0x491974) the arm asks the
  // pig, and stays while it is not in state 8.
  expect(steps, 'never over while the body lies').toBe(200)
  // exe: 0x49198A..0x4919B0 — state 8, and mode 14 is entered on that step.
  expect(hurtWatchOver(watch, STEP, true), 'the body gone').toBe(true)
})

test('R1 mode 15 with its pig gone early still runs out the whole watch', { tag: '@nodata' }, () => {
  const watch = watchDying(9)
  let steps = 0
  while (!hurtWatchOver(watch, STEP, true)) steps++
  // exe: 0x491974 — the pig is asked only once the watch is over: 2.98 s, the
  // 75th step of 40 ms, however early it died.
  expect(steps + 1).toBe(75)
})

test('R1 a key while the dying pig still lies is spent on that step', { tag: '@nodata' }, () => {
  const watch = watchDying(9)
  hurtWatchOver(watch, 2, false)
  // exe: 0x491966..0x491972 — the key is read past the half, the pig is not in
  // state 8 (0x49198A), and the arm stays: the next step reads the input again.
  expect(cutHurtWatch(watch)).toBe(true)
  expect(hurtWatchOver(watch, STEP, false), 'the key, the body still there').toBe(false)
  expect(hurtWatchOver(watch, STEP, true), 'the body gone, no key, under 2.98 s').toBe(false)
  // …a key with the body gone ends it at once (0x491966 → 0x49198A..0x4919B0).
  expect(cutHurtWatch(watch)).toBe(true)
  expect(hurtWatchOver(watch, STEP, true)).toBe(true)
})
