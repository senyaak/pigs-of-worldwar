// PHASE 002 (domain) — WHERE A SOUND IS: `Sound::Play`'s duck, falloff and
// pan, and the pan setter's two channels (audio/placing.ts;
// `anim/audio-events.md` § Where the sound is, `anim/moment-sounds.md`).

import { test, expect } from '@playwright/test'

import {
  asideOf,
  bearingPan,
  bearingTo,
  distanceBetween,
  ducked,
  fallen,
  falloff,
  loudness,
  mixed,
  panGains,
  placedAt
} from '../src/renderer/src/audio/placing'

const HERE = { x: 0, y: 0, z: 0 }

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

test('R1 the falloff by distance: nothing off close by, three quarters at 8192, none from 16384', { tag: '@nodata' }, () => {
  // exe: anim/audio-events.md, 0x43ADA5..0x43ADDA — (10000 − min(10000,
  // d² / 26843.5)) / 100: at 4096, 10000 − 625 is 93; at 8192, 10000 − 2500 is
  // 75; at 12288, 10000 − 5625 is 43.
  for (const [distance, heard] of [[0, 100], [4096, 93], [8192, 75], [12288, 43], [16384, 0], [30000, 0]] as const) {
    expect(placedAt(100, { distance, bearing: 0 }).volume, `at ${distance}`).toBe(heard)
  }
  // exe: 0x43AE0B..0x43AE2C — of its own volume, rounded toward zero.
  expect(placedAt(70, { distance: 8192, bearing: 0 }).volume).toBe(52)
})

test('R1 the distance counts the height, in the exe\'s doubled space', { tag: '@nodata' }, () => {
  // exe: 0x44E850 — the root of all three differences squared, made whole. The
  // exe's heights are twice ours (docs/facts/space-and-scale.md).
  expect(distanceBetween(HERE, { x: 300, y: 0, z: 400 })).toBe(500)
  expect(distanceBetween(HERE, { x: 300, y: -200, z: 0 })).toBe(500)
  expect(distanceBetween(HERE, { x: 100, y: 0, z: 100 })).toBe(141)
})

test('R2 a sound at the side of the screen it stands at: −100 sin of its bearing less the yaw', { tag: '@nodata' }, () => {
  // exe: 0x44E8E0 — the bearing is atan2(Δz, Δx) in 4096ths, 0 in one spot.
  expect(bearingTo(HERE, { x: 1000, y: 0, z: 0 })).toBe(0)
  expect(bearingTo(HERE, { x: 0, y: 0, z: 1000 })).toBe(1024)
  expect(bearingTo(HERE, { x: 0, y: 0, z: -1000 })).toBe(3072)
  expect(bearingTo(HERE, HERE)).toBe(0)
  // exe: library/handedness.md — a camera that looks along +z has +x on its
  // right; 0x43AE51..0x43AE86 gives it a pan of +100, the right speaker.
  const along = { at: HERE, yaw: Math.PI / 2 }
  const panOf = (x: number, z: number): number => placedAt(100, asideOf({ x, y: 0, z }, along)).pan
  expect(panOf(1000, 0), 'on the right').toBe(100)
  expect(panOf(-1000, 0), 'on the left').toBe(-100)
  expect(Math.abs(panOf(0, 1000)), 'dead ahead').toBe(0)
  expect(Math.abs(panOf(0, -1000)), 'right behind').toBe(0)
})

test('R2 a sound the distance has silenced is left in the middle', { tag: '@nodata' }, () => {
  // exe: 0x43AE29 — the bearing is asked for only when a volume is left.
  expect(placedAt(100, { distance: 16384, bearing: 1024 })).toEqual({ volume: 0, pan: 0 })
})

test('R6 the knobs are taken into the volume and the curve is over both', { tag: '@nodata' }, () => {
  // exe: 0x43DF60..0x43DFBD — volume × master / 100, then × sfx / 100, each
  // rounded toward zero.
  expect(mixed(100, 100, 100)).toBe(100)
  expect(mixed(75, 50, 50)).toBe(18)
  expect(mixed(100, 100, 0)).toBe(0)
  // exe: 0x43DFBE..0x43DFDA — (v − 100) × 35 hundredths of a decibel: 50 is
  // 17.5 dB down, 10 is 31.5, and 9 and under are silent.
  expect(20 * Math.log10(loudness(50))).toBeCloseTo(-17.5, 9)
  expect(20 * Math.log10(loudness(10))).toBeCloseTo(-31.5, 9)
  expect(loudness(9)).toBe(0)
})
