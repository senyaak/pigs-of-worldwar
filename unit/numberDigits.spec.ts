// PHASE 002 (domain) — THE DIGITS OF A DAMAGE NUMBER ON THE SCREEN (#1710 R2): their size
// by the distance, where each stands round the number's pixel, the depth they have and their
// light (lib/game/numberDigits.ts), and what a view makes of them and of a heal's hearts
// (three/damageNumbers.ts). No Electron: the matrices are worked out and nothing is drawn;
// e2e/002/damage-number.spec.ts reads the canvas.
//
// exe: `effects/damage-number-draw.md`, in the disasm repo, for every claim below.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createDamageNumbers } from '../src/lib/game/damage'
import type { NumberStyle } from '../src/lib/game/damage'
import { createEffectField } from '../src/lib/game/effectField'
import type { SquarePlace } from '../src/lib/game/librarySquare'
import { digitLaw, numberChannel } from '../src/lib/game/numberDigits'
import type { TimImage } from '../src/renderer/src/api'
import { createNumberArt } from '../src/renderer/src/three/damageNumbers'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { createSquareList } from '../src/renderer/src/three/squareList'

const at = (size: number, depth: number, nth = 0, count = 1): SquarePlace => digitLaw(size, nth, count)(1, 480, depth)

test('#1710 R2: a digit is its size × 6000 over twice its depth, and never under ten pixels', { tag: '@nodata' }, () => {
  // exe: 0x489CCB..0x489D16 — 10 at birth and 19 at its end; 0x489E7A..0x489EA5.
  expect([10, 19].map((size) => at(size, 1000).side)).toEqual([30, 56])
  expect([500, 1000, 2000, 2999].map((depth) => at(10, depth).side)).toEqual([60, 30, 14, 10])
  expect([3000, 9000, 32767].map((depth) => at(10, depth).side)).toEqual([10, 10, 10])
  // The depth is cut to a whole number first (_d3d.dll 0x1000FF58).
  expect(at(10, 1000.9)).toEqual(at(10, 1000))
  // Neither the screen nor how wide a square of the world would be is asked.
  expect(digitLaw(10, 0, 1)(500, 960, 1000)).toEqual(at(10, 1000))
  // exe: 0x489EC0 — none behind the eye, nor past a signed word.
  expect([0.9, 0, -5, 32768].map((depth) => at(10, depth).side)).toEqual([0, 0, 0, 0])
})

test('#1710 R2: the digits stand side by side, half a digit left of their point and half over it', { tag: '@nodata' }, () => {
  // exe: 0x489EAA..0x489EBE, _d3d.dll 0x1000F292 — each ABOUT the corner it is given.
  const centres = (count: number, depth: number): [number, number][] =>
    Array.from({ length: count }, (_, nth) => at(10, depth, nth, count)).map(({ right, down }) => [right, down])
  expect(centres(1, 1000)).toEqual([[-15, -15]])
  expect(centres(2, 1000)).toEqual([[-30, -15], [0, -15]])
  expect(centres(3, 1000)).toEqual([[-45, -15], [-15, -15], [15, -15]])
  // An odd side: 31 apart and 30 across.
  expect(centres(2, 967)).toEqual([[-31, -15], [0, -15]])
  expect(at(10, 967).side).toBe(30)
})

test('#1710 R2: a digit stands next to the eye whatever its distance, over what is farther', { tag: '@nodata' }, () => {
  // exe: _d3d.dll 0x1000F3EF — z 0x39200340, ten steps of 16 bits, where a unit of depth is
  // 2e-6; 0x100091A9 — the bucket of what has no point.
  for (const depth of [100, 1000, 30000]) {
    expect(at(10, depth).stand).toBeCloseTo(76.295, 2)
    expect(at(10, depth).bucket).toBe(8)
  }
})

test('#1710 R2: a number goes from three times its colour to nothing', { tag: '@nodata' }, () => {
  // exe: 0x489DDE..0x489E06 — c·(100 − age) >> 4, and 0x489F01..0x489F75, each digit added
  // three times.
  expect([0, 50, 90, 99].map((age) => numberChannel(30, age))).toEqual([561, 279, 54, 3])
  expect([0, 50, 90, 99].map((age) => numberChannel(8, age))).toEqual([150, 75, 15, 0])
  expect(numberChannel(0, 0)).toBe(0)
})

const SCREEN = { width: 640, height: 480 }
const IMAGE: TimImage = { name: 'one', width: 2, height: 2, rgba: new Uint8Array(16).fill(255) }

/** One number up at `depth` ahead of the battle's lens, `frames` old, as it is drawn. */
const shown = (value: number, style: NumberStyle, frames: number, depth = 1000) => {
  const field = createEffectField(() => 0.5)
  const numbers = createDamageNumbers(field)
  numbers.show({ x: 0, y: 0, z: -depth }, value, style, 4)
  for (let n = 0; n < frames; n++) field.update(FRAME_SECONDS)
  const root = new THREE.Group()
  const squares = createSquareList(() => SCREEN)
  const art = createNumberArt({ root, squares }, { digits: Array.from({ length: 10 }, () => IMAGE), heart: IMAGE })
  const worn = root.children as THREE.Sprite[]
  art.draw(field.all())
  root.updateMatrixWorld()
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, SCREEN.width / SCREEN.height, 10, 100_000)
  camera.updateMatrixWorld()
  squares.lay(camera, true)
  return { art, sprites: worn.filter(({ visible }) => visible), all: worn }
}

test('#1710 R2: a view has one digit for each of the value\'s, over everything, and none once it is over', { tag: '@nodata' }, () => {
  const { art, sprites, all } = shown(125, 'damage', 0)
  expect(sprites).toHaveLength(3)
  // Each in its own image: those of 1, 2 and 5, the eleven pools standing in order.
  expect(sprites.map((one) => all.indexOf(one))).toEqual([1, 2, 5])
  for (const { matrixWorld, material } of sprites) {
    const place = new THREE.Vector3().setFromMatrixPosition(matrixWorld)
    expect(-place.z).toBeCloseTo(76.295, 2)
    // 30 pixels of the 480 at that depth.
    const tall = 2 * Math.tan((FIELD_OF_VIEW * Math.PI) / 360) * 76.295
    expect(new THREE.Vector3().setFromMatrixScale(matrixWorld).y).toBeCloseTo((30 / 480) * tall, 2)
    expect(material.depthTest).toBe(true)
  }
  const across = sprites.map(({ matrixWorld }) => new THREE.Vector3().setFromMatrixPosition(matrixWorld).x)
  expect(across[2] - across[1]).toBeCloseTo(across[1] - across[0], 3)
  expect(across[1]).toBeGreaterThan(across[0])
  expect(art.drawn()).toEqual([{ at: { x: 0, y: 0, z: -1000 }, value: 125, style: 'damage', age: 0 }])
  art.draw([])
  expect(all.filter(({ visible }) => visible)).toEqual([])
  expect(art.drawn()).toEqual([])
})

test('#1710 R1: a heal\'s hearts are drawn in the heart, and a hit has none', { tag: '@nodata' }, () => {
  const heal = shown(7, 'heal', 13)
  expect(heal.art.hearts().map(({ age }) => age)).toEqual([40, 10])
  // The tenth pool and on is the heart's.
  expect(heal.sprites.map((one) => heal.all.indexOf(one))).toEqual([7, 10, 11])
  expect(shown(7, 'damage', 13).art.hearts()).toEqual([])
})
