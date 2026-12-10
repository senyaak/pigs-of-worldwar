// PHASE 002 (domain) — how a cloud's record is laid out on screen: its width, its
// strength and its blend (three/cloudSprite.ts). Pure, no Electron.
//
// The black smoke was drawn and buried: seventy red sprites a remake-invented
// size each, at a remake-invented alpha, saturated into a ball the near-black
// cloud sat inside for its whole life (#34). The width
// is the exe's now, and so is the strength.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CLOUD_DEAD } from '../src/lib/game/cloud'
import { BLAST_EFFECT, GAS_EFFECT, HEAL_EFFECT, advanceEffect, beginEffect } from '../src/lib/game/effects'
import { cloudSprite } from '../src/renderer/src/three/cloudSprite'

/** A seeded stream, so the spread is the same every run. */
const seeded = (): (() => number) => {
  let state = 7
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const AT = { x: 1000, y: -200, z: 3000 }

test('a fireball sprite is the exe width, a 480th of its size figure', { tag: '@nodata' }, () => {
  const random = seeded()
  const effect = beginEffect(BLAST_EFFECT, AT)
  const seen = new Set<number>()
  for (let frame = 0; frame < 30; frame++) {
    advanceEffect(effect, FRAME_SECONDS, random)
    for (const cloud of effect.clouds) {
      // exe: effects/cloud.md, 0x489FA0 — `(200 − age) × [+0x7e] × 12.5` is the
      // quad's whole width, both w and h; library/notes.md, § The SIZE unit,
      // _d3d.dll 0x1000F1B4 — divided by the depth alone, so over the battle's
      // focal length of 480 (640x480, 0x44E0FE) in world units. Row 0's [+0x7e]
      // is 4 on both clouds (effects/rows.md).
      expect(cloud.size).toBe(4)
      for (const blob of cloud.blobs) {
        expect(cloudSprite(cloud, blob).width).toBeCloseTo(((200 - cloud.age) * 4 * 12.5) / 480, 9)
      }
      seen.add(cloud.age)
    }
  }
  // Both ends of the life were drawn: born at 21 units across (10000 / 480) and
  // gone at 11 (5250 / 480), against a pig of 320 (library/notes.md, § The SIZE
  // unit: "a fireball's 10000 down to 5250 is 21 down to 11").
  expect(Math.min(...seen)).toBe(5)
  expect(Math.max(...seen)).toBe(CLOUD_DEAD - 5)
})

test("a fireball's record is drawn where it has flown, not half as far", { tag: '@nodata' }, () => {
  const random = seeded()
  const effect = beginEffect(BLAST_EFFECT, AT)
  for (let frame = 0; frame < 20; frame++) advanceEffect(effect, FRAME_SECONDS, random)
  let flown = 0
  for (const cloud of effect.clouds) {
    for (const blob of cloud.blobs) {
      // exe: effects/cloud.md — every record starts on the effect's own packed
      // position (0x489740, `[edi+0xa8]`), its velocity is added on each step
      // (0x48A7E0), and the draw hands the record's x, y and z to the sort list as
      // they are (0x489FA0): world units, with no scale between. The exe's pig is
      // this one, 320 at half size in both worlds (docs/facts/space-and-scale.md,
      // 0x45de90, 0x45e443), so the remake draws the record where it stands.
      const shown = cloudSprite(cloud, blob)
      expect([shown.x, shown.y, shown.z]).toEqual([blob.x, blob.y, blob.z])
      flown = Math.max(flown, Math.hypot(blob.x - AT.x, blob.y - AT.y, blob.z - AT.z))
    }
  }
  // …and the records did fly: a record standing on the blast proves nothing.
  expect(flown).toBeGreaterThan(100)
})

test("a fireball's records are drawn whole, the red adding and the black covering", { tag: '@nodata' }, () => {
  const random = seeded()
  const effect = beginEffect(BLAST_EFFECT, AT)
  for (let frame = 0; frame < 2; frame++) advanceEffect(effect, FRAME_SECONDS, random)
  const [red, black] = effect.clouds
  // exe: effects/cloud.md, 0x489FED — the record is a flat quad with no map and
  // nothing in the struct to thin it; 0x489FA0 hands the draw its colour whole.
  // Whatever blends it, a record is not a fraction of itself.
  expect(cloudSprite(red, red.blobs[0]).opacity).toBe(1)
  expect(cloudSprite(black, black.blobs[0]).opacity).toBe(1)
  // Row 0's (16,0,0) is light and its (4,3,0) is shadow: the remake's split
  // (three/cloudSprite.ts, `LIT`), which this issue was told not to touch.
  expect(cloudSprite(red, red.blobs[0]).lit).toBe(true)
  expect(cloudSprite(black, black.blobs[0]).lit).toBe(false)
  // exe: effects/cloud.md, 0x48A04A..0x48A086 — `c × 400 >> 6`: 4 → 25, 3 → 18.
  expect(cloudSprite(black, black.blobs[0]).colour.map((c) => Math.round(c * 255))).toEqual([25, 18, 0])
})

test('the gas and the heal keep the width play ruled on, in the exe unit', { tag: '@nodata' }, () => {
  // [play] "чуть побольше": the gas's records were set a little over the exe's 15
  // and approved at 18 under the remake's old unit, a sixty-fourth halved by the
  // model scale — 18 × 200 × 12.5 / 128 = 351.5625 across at birth. The heal
  // borrowed the gas's grammar (docs/facts/heal.md). Moving to the exe's unit
  // must not move what play saw.
  for (const effect of [GAS_EFFECT, HEAL_EFFECT]) {
    const live = beginEffect(effect, AT)
    advanceEffect(live, FRAME_SECONDS, seeded())
    const [cloud] = live.clouds
    const born = { ...cloud, age: 0 }
    expect(cloudSprite(born, cloud.blobs[0]).width).toBeCloseTo((18 * 200 * 12.5) / 128, 9)
  }
})
