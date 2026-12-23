// PHASE 002 (domain) — a burst's puffs wobble: every frame each axis of a puff's
// position is nudged by `rand() % 1024 × g >> 9 − g`, so anywhere in ±g, g the
// stage's jitter (the setter's a4, `[+0x1C]`). A stage whose jitter is 0 has
// flag bit 0 clear and moves on its velocity alone. Pure, no Electron.
//
// exe: effects/system.md, § The particle, 0x48A6D6..0x48A735 (the law, flag bit
// 0); effects/particle-setter.md, a4 (non-zero sets bit 0); effects/burst.md
// (`param(base+3)` → `[+0x1C]`).

import { test, expect } from '@playwright/test'

import { BAZOOKA_EFFECT, BOMBLET_EFFECT, BREAK_EFFECT } from '../src/lib/game/effects'
import type { BurstStage, HitEffect } from '../src/lib/game/effects'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { loneEffect } from './loneEffect'
import type { LoneEffect } from './loneEffect'

const AT = { x: 100, y: -50, z: 200 }

/** Burst stage `i` of a row; a row without it is the spec's own mistake. */
const stageOf = (row: HitEffect, i: number): BurstStage => {
  const stage = (row.bursts ?? [])[i]
  if (stage === undefined) throw new Error(`row ${row.kind} has no burst ${i}`)
  return stage
}

/** One burst stage of a row, alone, so nothing else draws on the stream. */
const only = (row: HitEffect, stage: BurstStage): HitEffect => ({ id: row.id, kind: row.kind, rings: [], bursts: [stage] })

const step = (effect: LoneEffect, random: Random): void => effect.step(random)

/** A nudge is a whole number; what the float velocity leaves on the difference
 * is rounded off (and a −0 made 0). */
const whole = (n: number): number => Math.round(n) + 0

/** Step until the stage has gone off, then hand back each puff's nudge on every
 * frame it lives: what the frame moved it less its velocity, in the exe's
 * up-positive y. */
const nudges = (stage: BurstStage, row: HitEffect, random: Random): Array<[number, number, number]> => {
  const effect = loneEffect(only(row, stage), AT)
  for (let frame = 1; frame < stage.at; frame++) step(effect, random)
  // The frame it goes off on puts the puffs at the point; its parent being the last
  // object, they are stepped from the next (effects/child-first-update.md, 0x4A896B).
  step(effect, random)
  expect(effect.smoke).toHaveLength(stage.count)
  for (const one of effect.smoke) expect(one).toMatchObject({ ...AT, age: 0 })
  const out: Array<[number, number, number]> = []
  while (effect.smoke.length > 0) {
    const before = effect.smoke.map((one) => ({ ...one }))
    step(effect, random)
    effect.smoke.forEach((one, i) => {
      out.push([
        whole(one.x - before[i].x - one.dx),
        whole(-(one.y - before[i].y - one.dy)),
        whole(one.z - before[i].z - one.dz)
      ])
    })
  }
  return out
}

/** The law's two ends for an amplitude g: `rand % 1024` at 0 and at 1023. */
const least = (g: number): number => -g
const most = (g: number): number => ((1023 * g) >> 9) - g

// exe: effects/rows.md, § Row 0 — I on frame 2, four puffs, jitter 25.
const ROW0_I = stageOf(BREAK_EFFECT, 0)
// exe: effects/rows.md, § Row 0 — K on frame 3, six puffs, jitter 0.
const ROW0_K = stageOf(BREAK_EFFECT, 2)
// exe: effects/rows.md, § Row 1 — I (jitter 45) on frame 3, K (jitter 35) on frame 1.
const ROW1_I = stageOf(BAZOOKA_EFFECT, 0)
const ROW1_K = stageOf(BAZOOKA_EFFECT, 1)
// exe: effects/rows.md, § Row 6 — K on frame 3, jitter 0.
const ROW6_K = stageOf(BOMBLET_EFFECT, 1)

test('R1: row 0 I nudges every puff in ±25 on each axis, every frame', { tag: '@nodata' }, () => {
  expect(ROW0_I).toMatchObject({ at: 2, count: 4, jitter: 25 })
  const seen = nudges(ROW0_I, BREAK_EFFECT, seeded(252))
  // exe: system.md 0x48A6D6 — `rand % 1024 × 25 >> 9 − 25`, so −25..+24.
  for (const axes of seen) for (const n of axes) expect(n).toBeGreaterThanOrEqual(least(25))
  for (const axes of seen) for (const n of axes) expect(n).toBeLessThanOrEqual(most(25))
  // A wobble, not a stand-still: the stream moves them.
  expect(seen.some((axes) => axes.some((n) => n !== 0))).toBe(true)
})

test('R1: the nudge is the law exactly, at both ends of rand % 1024', { tag: '@nodata' }, () => {
  // exe: system.md 0x48A6D6..0x48A735 — rand 0 gives −g on every axis…
  for (const axes of nudges(ROW0_I, BREAK_EFFECT, () => 0)) expect(axes).toEqual([-25, -25, -25])
  // …and rand 1023 gives 1023·25 >> 9 − 25 = +24.
  for (const axes of nudges(ROW0_I, BREAK_EFFECT, () => 1023 / 1024)) expect(axes).toEqual([24, 24, 24])
})

test('R1: row 1 I nudges in ±45 and its K in ±35', { tag: '@nodata' }, () => {
  expect(ROW1_I).toMatchObject({ at: 3, count: 4, jitter: 45 })
  expect(ROW1_K).toMatchObject({ at: 1, count: 10, jitter: 35 })
  for (const [stage, g] of [
    [ROW1_I, 45],
    [ROW1_K, 35]
  ] as const) {
    const seen = nudges(stage, BAZOOKA_EFFECT, seeded(252))
    for (const axes of seen) for (const n of axes) expect(n).toBeGreaterThanOrEqual(least(g))
    for (const axes of seen) for (const n of axes) expect(n).toBeLessThanOrEqual(most(g))
    expect(nudges(stage, BAZOOKA_EFFECT, () => 0)[0]).toEqual([-g, -g, -g])
  }
})

test('R1: a jittered puff rolls the stream three times a frame', { tag: '@nodata' }, () => {
  // exe: system.md — three `rand() % 1024` draws, one an axis.
  let draws = 0
  const counted: Random = () => {
    draws++
    return 0.5
  }
  const effect = loneEffect(only(BAZOOKA_EFFECT, ROW1_K), AT)
  step(effect, counted)
  draws = 0
  step(effect, counted)
  expect(draws).toBe(3 * ROW1_K.count)
})

test('R1 UNCHANGED: a jitter-0 burst moves on its velocity alone', { tag: '@nodata' }, () => {
  // exe: particle-setter.md, a4 — a jitter of 0 leaves flag bit 0 clear, so the
  // per-frame loop draws nothing and nudges nothing (system.md, 0x48A6D6).
  expect(ROW0_K.jitter).toBe(0)
  expect(ROW6_K.jitter).toBe(0)
  for (const [row, stage] of [
    [BREAK_EFFECT, ROW0_K],
    [BOMBLET_EFFECT, ROW6_K]
  ] as const) {
    for (const axes of nudges(stage, row, seeded(252))) expect(axes).toEqual([0, 0, 0])
    let draws = 0
    const effect = loneEffect(only(row, stage), AT)
    const counted: Random = () => {
      draws++
      return 0.5
    }
    for (let frame = 0; frame < stage.at; frame++) step(effect, counted)
    draws = 0
    step(effect, counted)
    expect(draws).toBe(0)
  }
})
