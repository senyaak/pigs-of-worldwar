// EFFECT 0x26, THE PUFF A HURT PIG LETS GO (#332): five grey particles on five
// frames from one spot, each rising faster and faster, swelling from nothing and
// fading out in seven frames. Pure, no Electron.
//
// The reading is `effects/hurt-smoke.md` § What effect 0x26 is, in the disasm repo.
// When a puff goes and where is unit/hurtSmoke.spec.ts.

import { test, expect } from '@playwright/test'

import {
  HURT_PUFF_MOTE,
  HURT_PUFF_TICKS,
  NO_DRIFT,
  advanceHurtPuff,
  beginHurtPuff,
  hurtPuffSpent
} from '../src/lib/game/hurtPuff'
import { moteWidth } from '../src/lib/game/motes'
import { particleChannel } from '../src/lib/game/particleDraw'
import { fromExeY } from '../src/lib/game/terrain'

/** No jitter: `rand() % 1024 · j >> 9 − j` at a draw of exactly half is 0. */
const STILL = (): number => 0.5

const AT = { x: 100, y: -300, z: 50 }

test('R1 the particle is type 0x12, read off its setter', { tag: '@nodata' }, () => {
  // exe: effects/hurt-smoke.md — the type table 0x4871D0 gives type 0x12 the
  // setter 0x486E9C, which calls 0x486B30 with a0 1 (ptp1), a1 0, a2 2, a3 0x0F,
  // a4 5, a5 −2, a9 0x4210 = (16, 16, 16) and a10 8.
  expect(HURT_PUFF_MOTE).toEqual({
    type: 0x12,
    size: 0,
    growth: 2,
    ageStep: 15,
    jitter: 5,
    gravity: -2,
    colour: [16, 16, 16],
    brightness: 8
  })
})

test('R1 five particles on five frames in a row, all from the one spot', { tag: '@nodata' }, () => {
  const puff = beginHurtPuff(AT, NO_DRIFT)
  // exe: effects/hurt-smoke.md — Init 0x488C57 lays one particle (0x488CA8)…
  const counts = [puff.motes.length]
  for (let frame = 0; frame < 4; frame++) {
    advanceHurtPuff(puff, STILL)
    counts.push(puff.motes.length)
  }
  // …and the update arm 0x48AB3D one more on each of ticks 1..4, none from 5.
  expect(HURT_PUFF_TICKS).toBe(5)
  expect(counts).toEqual([1, 2, 3, 4, 5])
  advanceHurtPuff(puff, STILL)
  expect(puff.motes).toHaveLength(5)
  // No velocity of their own (the words × 20/256 are 0) and no jitter on a still
  // draw: every particle stands over the spot, at its own height.
  for (const one of puff.motes) {
    expect(one.x).toBe(AT.x)
    expect(one.z).toBe(AT.z)
  }
})

test('R1 each rises 2, 6, 12, 20, 30, 42 and is retired on its seventh update', { tag: '@nodata' }, () => {
  const puff = beginHurtPuff(AT, NO_DRIFT)
  const first = puff.motes[0]
  const heights: number[] = []
  const ages: number[] = []
  for (let frame = 0; frame < 6; frame++) {
    advanceHurtPuff(puff, STILL)
    heights.push(AT.y - first.y)
    ages.push(first.age)
  }
  // exe: effects/hurt-smoke.md, 0x48A743..0x48A747 — gravity −2 is `dy += 2` a
  // frame, +y up: 2, 6, 12, 20, 30 and 42 above the start after frames 1..6.
  expect(heights).toEqual([2, 6, 12, 20, 30, 42].map(fromExeY))
  // exe: 0x48A783 — age step 15, so 15..90, and at 105 it is gone.
  expect(ages).toEqual([15, 30, 45, 60, 75, 90])
  advanceHurtPuff(puff, STILL)
  expect(puff.motes.includes(first)).toBe(false)
})

test('R1 it swells from nothing to 225 across and fades from grey 50 to 5', { tag: '@nodata' }, () => {
  const one = { ...beginHurtPuff(AT, NO_DRIFT).motes[0] }
  const widths = [0, 15, 30, 45, 60, 75, 90].map((age) => moteWidth({ ...one, age }))
  // exe: effects/hurt-smoke.md, 0x489CCB..0x489D16 — `(a1·10 + a2·age/10) × 6000`
  // over the focal 480: 0, 37.5, 75 … 225 world units, edge to edge.
  expect(widths).toEqual([0, 37.5, 75, 112.5, 150, 187.5, 225])
  // exe: 0x489CFE, 0x489D5E..0x489D90 — 16·8·(100−age)/256 on the 0..255 scale:
  // 50 at birth, 27 at age 45, 5 at age 90.
  expect(particleChannel(16, 8, 0)).toBe(50)
  expect(particleChannel(16, 8, 45)).toBe(27)
  expect(particleChannel(16, 8, 90)).toBe(5)
})

test('R1 the effect is gone with its last particle, ten updates after its birth', { tag: '@nodata' }, () => {
  const puff = beginHurtPuff(AT, NO_DRIFT)
  let frames = 0
  while (!hurtPuffSpent(puff)) {
    advanceHurtPuff(puff, STILL)
    frames++
    expect(frames).toBeLessThan(40)
  }
  // exe: effects/hurt-smoke.md — the fifth particle is laid on tick 4 and lives
  // seven updates; 0x48A796..0x48A7C6 removes the effect at a live count of 0.
  expect(frames).toBe(10)
})
