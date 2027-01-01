// PHASE 002 (domain) — how a cloud's record is laid out on screen: its width and its
// colour (three/cloudSprite.ts), and the square it is drawn as (three/squareMaterial.ts).
// No Electron: the squares are built and not drawn.

import { test, expect } from '@playwright/test'

import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CLOUD_DEAD } from '../src/lib/game/cloud'
import { createEffectField } from '../src/lib/game/effectField'
import { BLAST_EFFECT } from '../src/lib/game/effects'
import { cloudSprite } from '../src/renderer/src/three/cloudSprite'
import { createHoofPuffArt } from '../src/renderer/src/three/hoofPuffs'
import { createSquareList } from '../src/renderer/src/three/squareList'
import { loneEffect } from './loneEffect'

/** A seeded stream, so the spread is the same every run. */
const seeded = (): (() => number) => {
  let state = 7
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648
    return state / 2147483648
  }
}

const AT = { x: 1000, y: -200, z: 3000 }

test("a fireball sprite is the exe width, its size figure over the screen's height", { tag: '@nodata' }, () => {
  const random = seeded()
  const effect = loneEffect(BLAST_EFFECT, AT)
  const seen = new Set<number>()
  for (let frame = 0; frame < 30; frame++) {
    effect.step(random)
    for (const cloud of effect.clouds) {
      // exe: effects/cloud.md, 0x489FA0 — `(200 − age) × [+0x7e] × 12.5` is the
      // quad's whole width, both w and h; library/notes.md, § The SIZE unit,
      // _d3d.dll 0x1000F1B4 — divided by the depth alone, so over the battle's
      // focal length, the screen's height (0x44E0FE), in world units. Row 0's [+0x7e]
      // is 4 on both clouds (effects/rows.md).
      expect(cloud.size).toBe(4)
      for (const [n, blob] of cloud.blobs.entries()) {
        for (const height of [480, 600, 768]) {
          const { width } = cloudSprite(cloud, blob, cloud.colours[n], height)
          expect(width).toBeCloseTo(((200 - cloud.age) * 4 * 12.5) / height, 9)
        }
      }
      seen.add(cloud.age)
    }
  }
  // Both ends of the life were drawn: at 640x480, born at 21 units across (10000 / 480) and
  // gone at 11 (5250 / 480), against a pig of 320 (library/notes.md, § The SIZE
  // unit: "a fireball's 10000 down to 5250 is 21 down to 11").
  // The flash is first drawn as it was made (effects/child-first-update.md).
  expect(Math.min(...seen)).toBe(0)
  expect(Math.max(...seen)).toBe(CLOUD_DEAD - 5)
})

test("a fireball's record is drawn where it has flown, not half as far", { tag: '@nodata' }, () => {
  const random = seeded()
  const effect = loneEffect(BLAST_EFFECT, AT)
  for (let frame = 0; frame < 20; frame++) effect.step(random)
  let flown = 0
  for (const cloud of effect.clouds) {
    for (const [n, blob] of cloud.blobs.entries()) {
      // exe: effects/cloud.md — every record starts on the effect's own packed
      // position (0x489740, `[edi+0xa8]`), its velocity is added on each step
      // (0x48A7E0), and the draw hands the record's x, y and z to the sort list as
      // they are (0x489FA0): world units, with no scale between. The exe's pig is
      // this one, 320 at half size in both worlds (docs/facts/space-and-scale.md,
      // 0x45de90, 0x45e443), so the remake draws the record where it stands.
      const shown = cloudSprite(cloud, blob, cloud.colours[n], 480)
      expect([shown.x, shown.y, shown.z]).toEqual([blob.x, blob.y, blob.z])
      flown = Math.max(flown, Math.hypot(blob.x - AT.x, blob.y - AT.y, blob.z - AT.z))
    }
  }
  // …and the records did fly: a record standing on the blast proves nothing.
  expect(flown).toBeGreaterThan(100)
})

/** The squares a hoof on sand puts up, as they are drawn at `updates` frames old. */
const sandSquares = (updates: number): THREE.Sprite[] => {
  const field = createEffectField(seeded())
  // Terrain type 7, sand: effect 0x29, (7,5,0) — too dark for the line that laid a
  // cloud over the picture (exe: effects/hoof-puff.md, 0x475421, 0x4892e5).
  field.hoof(7, AT)
  for (let n = 0; n < updates; n++) field.update(FRAME_SECONDS)
  const root = new THREE.Group()
  createHoofPuffArt({ root, squares: createSquareList(() => ({ width: 640, height: 480 })) }).draw(field.all())
  return root.children.filter((one) => one instanceof THREE.Sprite).filter((one) => one.visible)
}

/** A square's colour in the byte it lands on the canvas as (three/squareMaterial.ts). */
const byteOf = (square: THREE.Sprite): number[] => {
  const { r, g, b } = square.material.color
  return [r, g, b].map((c) => Math.round(c * 255))
}

test('R1 (#1558): a record is a square of one colour, with no image and no fog on it', { tag: '@nodata' }, () => {
  const squares = sandSquares(1)
  // exe: effects/hoof-puff.md, 0x489268 — twenty records.
  expect(squares).toHaveLength(20)
  for (const square of squares) {
    // exe: effects/cloud.md, 0x489FED — the texture field is −1: no image, so no rim.
    expect(square.material.map).toBeNull()
    expect(square.material.alphaMap).toBeNull()
    // exe: effects/particle-sprite.md § No fog on it, _d3d.dll 0x1000F40F — every
    // corner is nearer than any fog begins.
    expect(square.material.fog).toBe(false)
    // exe: effects/hoof-puff.md, 0x1CA0 is (7,5,0); effects/cloud.md,
    // 0x48A03E..0x48A086 — `c × 400 >> 6`: 7 → 43, 5 → 31.
    expect(byteOf(square)).toEqual([43, 31, 0])
  }
})

test('R2 (#1558): a record is added to the picture whole, however dark its colour', { tag: '@nodata' }, () => {
  for (const square of sandSquares(1)) {
    // exe: effects/cloud.md, 0x489FF5 — the flags 0x5A for every record, whatever its
    // colour; library/notes.md, _d3d.dll 0x1000ECC8..0x1000ED2F — ONE : ONE.
    expect(square.material.blending).toBe(THREE.CustomBlending)
    expect([square.material.blendSrc, square.material.blendDst]).toEqual([THREE.OneFactor, THREE.OneFactor])
  }
  // …and the blast's near-black cloud is (25,18,0) of light.
  const random = seeded()
  const effect = loneEffect(BLAST_EFFECT, AT)
  for (let frame = 0; frame < 2; frame++) effect.step(random)
  const [, black] = effect.clouds
  // exe: effects/cloud.md, 0x48A03E..0x48A086 — `c × 400 >> 6`: 4 → 25, 3 → 18.
  expect(cloudSprite(black, black.blobs[0], black.colours[0], 480).colour.map((c) => Math.round(c * 255))).toEqual([25, 18, 0])
})

test('R3 (#1558): a cloud is drawn whole to its last step and is gone at age 100', { tag: '@nodata' }, () => {
  const random = seeded()
  const effect = loneEffect(BLAST_EFFECT, AT)
  const ages: number[] = []
  for (let frame = 0; frame < 30; frame++) {
    effect.step(random)
    const fire = effect.clouds.find(({ colours }) => colours[0][0] === 15)
    if (fire === undefined) continue
    ages.push(fire.age)
    // exe: effects/cloud.md, 0x489FB5 — the one test on the age is against 100, and
    // the colour takes nothing off for it: a record's 15 of red is 93 at every age
    // (`c × 400 >> 6`, 0x48A04A) and its green what it rolled (0x489855). What
    // is laid out is a place, a width and a colour, and nothing that thins them.
    const { x, y, z } = fire.blobs[0]
    const [, green] = fire.colours[0]
    expect(cloudSprite(fire, fire.blobs[0], fire.colours[0], 480)).toEqual({
      x,
      y,
      z,
      width: ((200 - fire.age) * 4 * 12.5) / 480,
      colour: [93 / 255, Math.floor((green * 400) / 64) / 255, 0]
    })
  }
  // exe: effects/cloud.md, 0x48C118 — five a step, so 95 is the last one drawn.
  expect(ages.at(-1)).toBe(95)
  // The hoof's puff steps by twenty (exe: effects/hoof-puff.md, 0x48946F): whole at
  // 80, and no square at all a step later.
  expect(sandSquares(4).map(byteOf)).toEqual(Array.from({ length: 20 }, () => [43, 31, 0]))
  expect(sandSquares(5)).toHaveLength(0)
})
