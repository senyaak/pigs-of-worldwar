// PHASE 002 (domain) — the beats' quiets: fifteen of the exe's frames.
//
// Every beat's wait — the end of a turn, the aftermath of a blow, and the
// death the turn manager's pass marks after it — asks for fifteen QUIET frames
// while `[game+0x518]` is up, and anything still moving starts the count over
// (turns/aftermath.md, 0x4952BC, 0x415420). At the battle's step of 40 ms
// (scale/frame-rate.md, 0x48F02B) that is 0.6 s.

import { test, expect } from '@playwright/test'

import { BEAT_QUIET_FRAMES, SETTLE, advanceAftermath, beginAftermath } from '../src/lib/game/aftermath'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { DEATH_QUIET } from '../src/lib/game/corpses'
import { WALK_AWAY_QUIET, beginWalkAway } from '../src/lib/game/walkAway'
import { terrain } from './fixture'

/** The end-of-turn beat on dry land with nobody in the water: the wait alone. */
const dryBeat = () =>
  beginWalkAway(
    {
      pigs: () => [],
      query: terrain(() => 0),
      soaked: () => 0,
      walkingHome: () => false,
      wear: () => {},
      emit: () => {}
    },
    WALK_AWAY_QUIET
  )

/** How many exe frames, one `update` each, until `step` reports the wait over. */
const framesUntilDone = (step: (busy: boolean) => boolean, busyFor = 0): number => {
  for (let frame = 1; frame <= 100; frame++) {
    if (step(frame <= busyFor)) return frame - busyFor
  }
  return -1
}

test('the beat waits fifteen quiet frames, 0.6 s', { tag: '@nodata' }, () => {
  // exe: turns/aftermath.md, 0x4952BC — n = 15 with `[game+0x518]` up, counted
  // by 0x415420; scale/frame-rate.md, 0x48F02B — 25 frames a second.
  expect(BEAT_QUIET_FRAMES).toBe(15)
  expect(BEAT_QUIET_FRAMES * FRAME_SECONDS).toBeCloseTo(0.6, 9)
})

test('R1: the turn passes after fifteen quiet frames of the end-of-turn beat', { tag: '@nodata' }, () => {
  // exe: turns/aftermath.md, 0x415420 — 15 quiet frames, 0.6 s (was a second).
  expect(WALK_AWAY_QUIET).toBe(BEAT_QUIET_FRAMES * FRAME_SECONDS)
  const beat = dryBeat()
  expect(framesUntilDone((busy) => beat.update(FRAME_SECONDS, busy))).toBe(15)
})

test('R1: anything still moving starts the fifteen over', { tag: '@nodata' }, () => {
  // exe: turns/aftermath.md, 0x415420 — every bail of the wait zeroes the
  // counter, so the fifteen are counted from the last busy frame.
  const beat = dryBeat()
  expect(framesUntilDone((busy) => beat.update(FRAME_SECONDS, busy), 10)).toBe(15)
})

test("R2: a blow's aftermath settles after fifteen quiet frames", { tag: '@nodata' }, () => {
  // exe: turns/aftermath.md, 0x4952BC, 0x415420 — the same wait, 0.6 s (was 0.5 s).
  expect(SETTLE).toBe(BEAT_QUIET_FRAMES * FRAME_SECONDS)
  const aftermath = beginAftermath({ x: 0, y: 0, z: 0 })
  expect(framesUntilDone((busy) => advanceAftermath(aftermath, FRAME_SECONDS, busy))).toBe(15)
  const again = beginAftermath({ x: 0, y: 0, z: 0 })
  expect(framesUntilDone((busy) => advanceAftermath(again, FRAME_SECONDS, busy), 7)).toBe(15)
})

test('R2: a dead pig waits the same fifteen quiet frames before its dying', { tag: '@nodata' }, () => {
  // exe: damage/dying-body.md, 0x46F62B — on land the dying starts once the
  // turn manager's pass 0x497760 marks the corpse, which runs at the end of
  // the beat's wait (turns/aftermath.md, 0x4952BC): 15 frames, 0.6 s (was a
  // second). The count itself, reset by any interruption, is
  // unit/corpses.spec.ts.
  expect(DEATH_QUIET).toBe(BEAT_QUIET_FRAMES * FRAME_SECONDS)
})
