// PHASE 002 (domain) — WHERE A SOUND IS: `Sound::Play`'s duck, falloff and
// pan, and the pan setter's two channels (audio/placing.ts;
// `anim/audio-events.md` § Where the sound is, `anim/moment-sounds.md`).

import { test, expect } from '@playwright/test'

import { bearingPan, ducked, fallen, falloff, panGains } from '../src/renderer/src/audio/placing'

test('the falloff is 100 at the camera, 62 at 10000 units, 0 from 16384', { tag: '@nodata' }, () => {
  // exe: anim/audio-events.md, 0x43ADA5..0x43ADDA — min(10000, d² × 0x4E1FA955
  // >> 45), then (10000 − that) / 100.
  expect(falloff(0)).toBe(100)
  expect(falloff(10000)).toBe(62)
  // exe: anim/ambience.md (`ambience.py levels`) — the ambience's ring is
  // 9998..10000 from the camera and every distance of it falls to 62.
  expect(falloff(9998)).toBe(62)
  expect(falloff(16384)).toBe(0)
  expect(falloff(20000)).toBe(0)
  // exe: 0x43AE0B..0x43AE2C — volume × factor / 100, toward zero: the
  // ambience's 25..40 leave as 15..24.
  expect(fallen(25, 62)).toBe(15)
  expect(fallen(40, 62)).toBe(24)
})

test('a speech line takes a quarter off, never below 1', { tag: '@nodata' }, () => {
  // exe: 0x43AB2D..0x43AB5D — 3v / 4 toward zero, at least 1, a positive
  // volume only, and only while 0x43BB10 answers a line.
  expect(ducked(40, true)).toBe(30)
  expect(ducked(25, true)).toBe(18)
  expect(ducked(1, true)).toBe(1)
  expect(ducked(40, false)).toBe(40)
})

test('the pan is −100 sin of the bearing less the yaw', { tag: '@nodata' }, () => {
  // exe: 0x43AE51..0x43AE86 — 100 × sin(rel − 0x800) in 4096ths, made whole
  // toward zero (0x4AE390).
  expect(bearingPan(0)).toBe(0)
  expect(bearingPan(1024)).toBe(-100)
  expect(bearingPan(2048)).toBe(0)
  expect(bearingPan(3072)).toBe(100)
  expect(bearingPan(512)).toBe(-70)
})

test('the pan setter: ×40 hundredths of a decibel off one side, hard over past 3500', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md, 0x43CA6F..0x43CAD6 — held to −100..100, × 40,
  // past ±3500 snapped to ±10000. In DirectSound's definition a positive pan
  // takes that much off the left channel, a negative one off the right, and
  // ±10000 is that channel silent.
  expect(panGains(0)).toEqual({ left: 1, right: 1 })
  // 50 → 2000 hundredths: 20 dB off the left, a tenth of its amplitude.
  const half = panGains(50)
  expect(half.right).toBe(1)
  expect(half.left).toBeCloseTo(0.1, 10)
  // 87 → 3480, still under the snap: 34.8 dB off.
  expect(panGains(87).left).toBeCloseTo(10 ** -1.74, 10)
  // 88 → 3520, past it: the left is silent.
  expect(panGains(88)).toEqual({ left: 0, right: 1 })
  expect(panGains(-100)).toEqual({ left: 1, right: 0 })
  expect(panGains(-250)).toEqual({ left: 1, right: 0 })
})
