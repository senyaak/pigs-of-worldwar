// PHASE 002 (domain) — the particle FLOOR: every particle of every effect goes
// through one per-frame pass, and in it a particle whose y falls under the exe's
// −5000 is retired that step, whatever its age. Pure, no Electron.
//
// exe: effects/system.md, § The particle (0x48CB60, the retire); effects/
// streamers.md, § The particles, step 3: after `x += dx, y += dy` a y under −5000
// (0xEC78, a signed compare) sets the age to 100 (0x48A75A..0x48A762); `jge` at
// 0x48A760, so a y of exactly −5000 lives on. The exe's y is up; the remake's game
// space is Y-down and a height goes through `fromExeY`, so the floor is a game y
// past fromExeY(5000).
//
// The smoke jets step through lib/game/streamers.ts, whose floor is held by
// unit/smokeJets.spec.ts ("the floor at exe y −5000 retires a jet's head…") and
// unit/streamers.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { advanceEffect, beginEffect } from '../src/lib/game/effects'
import type { BurstStage, HitEffect } from '../src/lib/game/effects'
import { MOTE_DEAD, advanceMotes, moteSpent, stepMote } from '../src/lib/game/motes'
import type { Mote, MoteKind } from '../src/lib/game/motes'
import { fromExeY } from '../src/lib/game/terrain'

/** exe: 0x48A75A — `cmp word [y], 0xEC78`, −5000, the exe's y up-positive. */
const FLOOR = fromExeY(5000)

/** No jitter, so the pass draws nothing (effects/particle-setter.md, a4 zero
 * clears flag bit 0) and no gravity: the mote moves on its velocity alone. A
 * slow age, so the age limit is nowhere near. */
const STILL: MoteKind = { type: 0, size: 1, growth: 0, ageStep: 1, jitter: 0, gravity: 0, colour: [16, 16, 16], brightness: 16 }

const noDraw = (): number => {
  throw new Error('the pass drew from the stream with no jitter')
}

/** A mote standing `above` (game units) over the floor, falling `fall` a frame. */
const falling = (above: number, fall: number): Mote => ({
  x: 0,
  y: FLOOR - above,
  z: 0,
  dx: 0,
  dy: fall,
  dz: 0,
  age: 10,
  kind: STILL
})

test('R1: a mote that falls under exe y −5000 is retired that step, young as it is', { tag: '@nodata' }, () => {
  // exe: effects/streamers.md step 3, 0x48A75A..0x48A762 — the age goes to 100 on
  // the step the y passes the floor, and the pass retires it (0x48CB60).
  const motes = [falling(1, 2)]
  expect(advanceMotes(motes, noDraw)).toEqual([])
  // Its age of 10 would have kept it ninety more steps; the retire writes 100
  // (exe: 0x48CB60, effects/streamers.md step 4).
  expect(motes[0].age).toBe(MOTE_DEAD)
})

test('R1: a mote on exactly exe y −5000 lives; half an exe unit past it does not', { tag: '@nodata' }, () => {
  // exe: 0x48A760 — `jge`: a y of −5000 is not under the floor. In game space an
  // exe unit is fromExeY(1), so exe −5001 is FLOOR + fromExeY(1).
  const on = falling(1, 1)
  expect(advanceMotes([on], noDraw)).toEqual([on])
  expect(on.y).toBe(FLOOR)
  const past = falling(1, 1 + fromExeY(1))
  expect(advanceMotes([past], noDraw)).toEqual([])
})

test('R1: the floor is the per-frame step itself, so a flame trail\'s drops take it too', { tag: '@nodata' }, () => {
  // exe: effects/system.md — one pass, 0x48A6AB..0x48A790, for every effect's
  // particles. lib/game/flameTrail.ts steps its slots by `stepMote` and counts a
  // slot dead by `moteSpent`; so does lib/game/streamers.ts.
  const one = falling(5, 10)
  stepMote(one, noDraw)
  expect(moteSpent(one)).toBe(true)
  // Above the floor the same step only moves it and ages it by its step.
  const high = falling(50, 10)
  stepMote(high, noDraw)
  expect(moteSpent(high)).toBe(false)
  expect(high.age).toBe(11)
})

test('R1: a burst\'s puff that falls under exe y −5000 is retired that step', { tag: '@nodata' }, () => {
  // exe: effects/burst.md — a burst's puffs are id 0x1a's particles, stepped by the
  // same pass (effects/system.md, 0x48A6AB..0x48A790), so the floor (0x48A75A)
  // retires them as it does any other. One puff, no climb, no jitter, falling
  // under a gravity of 10 a frame; an age step of 1, so a hundred frames of life.
  const stage: BurstStage = { at: 1, count: 1, colour: [16, 16, 16], out: 0, up: 0, jitter: 0, gravity: 10, step: 1 }
  const row: HitEffect = { id: 0x1a, kind: 0, rings: [], bursts: [stage] }
  // 15 over the floor: the frame it goes off on it falls 10, the next 20 more.
  const effect = beginEffect(row, { x: 0, y: FLOOR - 15, z: 0 })
  const random = (): number => 0.5
  advanceEffect(effect, FRAME_SECONDS, random)
  expect(effect.smoke).toHaveLength(1)
  expect(effect.smoke[0].y).toBe(FLOOR - 5)
  advanceEffect(effect, FRAME_SECONDS, random)
  expect(effect.smoke).toHaveLength(0)
})
