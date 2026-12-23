// PHASE 002 (domain) — the GUIDED and HOMING MISSILES go off as effects 0x48 and
// 0x49, which both read parameter row 16: a fan of seven smoke jets trailing rust, six puffs
// and six dark particles, and no fireball. Not the grenade's 0x54 on row 0. Pure,
// no Electron.
//
// Every number is out of the original: the destructor arms 0x433133 (kind 34, 16
// GUIDED) and 0x433182 (kind 35, 34 HOMING) (`weapons/missiles.md`, § Destructors),
// and row 16 of the table at 0x4D61E8, scaled by 0x4D6C88 (`effects/rows.md`,
// § Row 16 and its dump; `python effects/row4.py 16` prints it).

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GUIDED_EFFECT_ID, HOMING_EFFECT_ID, LOB_EFFECT_ID } from '../src/lib/game/blast'
import { createEffectField } from '../src/lib/game/effectField'
import { cloudChannel } from '../src/lib/game/cloud'
import { GUIDED_EFFECT, HOMING_EFFECT, puffColour } from '../src/lib/game/effects'
import type { HitEffect } from '../src/lib/game/effects'
import { JET_HEAD_TYPE, JET_PUFFS } from '../src/lib/game/smokeJets'
import { streamerMotes } from '../src/lib/game/streamers'
import { carried, loneEffect } from './loneEffect'
import type { Carried, LoneEffect } from './loneEffect'

const AT = { x: 0, y: 0, z: 0 }

/** Every jet's head particles (lib/game/smokeJets.ts). */
const heads = (effect: Pick<Carried, 'jets'>): number =>
  effect.jets.flatMap((jet) => streamerMotes(jet).filter((one) => one.kind.type === JET_HEAD_TYPE)).length

const frames = (effect: LoneEffect, n: number): void => {
  for (let i = 0; i < n; i++) effect.step(() => 0)
}

const ROW_16: { name: string; effect: HitEffect; id: number }[] = [
  // exe: weapons/missiles.md, § Destructors — kind 34's arm 0x433133 spawns 0x48.
  { name: 'R1, the guided missile', effect: GUIDED_EFFECT, id: 0x48 },
  // exe: weapons/missiles.md, § Destructors — kind 35's arm 0x433182 spawns 0x49.
  { name: 'R2, the homing missile', effect: HOMING_EFFECT, id: 0x49 }
]

for (const row of ROW_16) {
  test(`${row.name}: effect 0x${row.id.toString(16)} is row 16, D I K to the number`, { tag: '@nodata' }, () => {
    // exe: effects/rows.md, § Row 16 — "Read by 0x48 and 0x49".
    expect(row.effect).toMatchObject({ id: row.id, kind: 16 })
    // D: when 0, 7 jets, up 200, out 200 (raw 20 and 20, ×10), gravity 20, colour
    // 17,8,3, size 3 + rand % 2 (effects/rows.md, the ROW 16 dump; effects/smoke-jets.md,
    // § Where they are on). A stage's frame is its `when` + 1 (effects/stages.md, 0x48BC81).
    expect(row.effect.jets).toEqual([
      { at: 1, count: 7, up: 200, out: 200, gravity: 20, colour: [17, 8, 3], size: 3, roll: 2 }
    ])
    // I: when 2, 6, up 20, out 20, jitter 45, gravity 18, step 11, in 0x48c160's
    // hard-coded grey 0x4210 (effects/burst.md). K: when 8, 6, up 30, out 10,
    // jitter 35, gravity 4, step 2, colour 5,5,5 out of the row.
    expect(row.effect.bursts).toEqual([
      { at: 3, count: 6, colour: [16, 16, 16], out: 20, up: 20, jitter: 45, gravity: 18, step: 11 },
      { at: 9, count: 6, colour: [5, 5, 5], out: 10, up: 30, jitter: 35, gravity: 4, step: 2 }
    ])
    // A, E and C are authored with their enable bytes at 0, and B, F, G, H, J, L
    // are empty (effects/rows.md, § Row 16): no fireball and no ring.
    expect(row.effect.clouds).toBeUndefined()
    expect(row.effect.rings).toEqual([])
  })

  test(`${row.name}: the jets on frame 1, the puffs on 3, the particles on 9`, { tag: '@nodata' }, () => {
    const effect = loneEffect(row.effect, AT)
    for (let frame = 1; frame <= 9; frame++) {
      frames(effect, 1)
      // exe: effects/rows.md, § Row 16 — D on when 0, three particles a jet
      // (effects/smoke-jets.md, 0x48C410); they live fifty frames, past frame 9.
      expect(heads(effect), `jet head particles on frame ${frame}`).toBe(7 * JET_PUFFS)
      // exe: effects/rows.md, § Row 16 — I (6) on when 2, K (6) on when 8; I's step
      // of 11 keeps them nine frames, so all six are still up on frame 9.
      const puffs = (frame >= 3 ? 6 : 0) + (frame >= 9 ? 6 : 0)
      expect(effect.smoke, `puffs on frame ${frame}`).toHaveLength(puffs)
      expect(effect.clouds, `fireball on frame ${frame}`).toHaveLength(0)
      expect(effect.rings, `rings on frame ${frame}`).toHaveLength(0)
    }
  })

  test(`#411 R1, ${row.name}: 0x${row.id.toString(16)}'s K puffs are drawn in row 16's (5,5,5)`, { tag: '@nodata' }, () => {
    const effect = loneEffect(row.effect, AT)
    frames(effect, 9)
    // exe: effects/rows.md, § Row 16 — I's six (when 2) and K's six (when 8) are up
    // on frame 9; the K and L spawner 0x48C860 takes its colour out of the row,
    // `param(base+6..8)`, and row 16's K is (5,5,5), while 0x48C160 paints I's in
    // the grey 0x4210 it hard-codes at 0x48c35d (effects/burst.md).
    const colours = effect.smoke.map((one) => one.kind.colour.join(','))
    expect(colours.filter((one) => one === '5,5,5'), 'K puffs in row 16\'s (5,5,5)').toHaveLength(6)
    expect(colours.filter((one) => one === '16,16,16'), "I puffs in 0x48C160's grey").toHaveLength(6)
    // Each is painted its own colour, through the puff's law (`cloudChannel`): K's
    // five comes to 31 of 255, where it was the one grey of sixteen, 100, for all.
    const painted = effect.smoke.map((one) => puffColour(one).map((c) => Math.round(c * 255)).join(','))
    expect(painted.filter((one) => one === `${cloudChannel(5)},${cloudChannel(5)},${cloudChannel(5)}`)).toHaveLength(6)
    expect(painted.filter((one) => one === '100,100,100')).toHaveLength(6)
    expect(cloudChannel(5)).toBe(31)
  })

  test(`${row.name}: the field draws 0x${row.id.toString(16)} with row 16, not the grenade's`, { tag: '@nodata' }, () => {
    const field = createEffectField(() => 0)
    field.blast(AT, row.id)
    field.update(FRAME_SECONDS)
    // exe: effects/rows.md, § Row 16 — frame 1 is D's seven jets alone: no fireball.
    expect(field.fire()).toBe(0)
    expect(field.smoke()).toBe(0)
    expect(heads(carried(field.all()))).toBe(7 * JET_PUFFS)
    field.update(2 * FRAME_SECONDS)
    // exe: effects/rows.md, § Row 16 — I's six puffs on frame 3.
    expect(field.smoke()).toBe(6)
  })
}

test('the destructors name the ids the field reads, and the grenade keeps row 0', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, § Destructors — 0x433133 spawns 0x48, 0x433182 0x49.
  expect(GUIDED_EFFECT_ID).toBe(GUIDED_EFFECT.id)
  expect(HOMING_EFFECT_ID).toBe(HOMING_EFFECT.id)
  // UNCHANGED: 0x54 still draws row 0 — exe: effects/rows.md, § Row 0, B's seventy
  // sprites on frame 1.
  const field = createEffectField(() => 0)
  field.blast(AT, LOB_EFFECT_ID)
  field.update(FRAME_SECONDS)
  expect(field.fire()).toBe(70)
  expect(carried(field.all()).jets).toHaveLength(0)
})
