// PHASE 002 (domain) — THE SQUARE an effect's sprite is on the screen (#803): its size in
// whole pixels, the one depth it stands at and hides by, its place among the others
// (lib/game/librarySquare.ts), what a view makes of it (three/squareList.ts) and how it is
// added to the picture (three/squareMaterial.ts). No Electron: the matrices are worked out
// and nothing is drawn; e2e/002/effect-squares.spec.ts reads the canvas.
//
// exe: `effects/particle-sprite.md`, in the disasm repo, for every claim below.

import { test, expect } from '@playwright/test'

import * as THREE from 'three'

import { squareBucket, squareDepth, squareSide } from '../src/lib/game/librarySquare'
import { particleWidthOn } from '../src/lib/game/particleDraw'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { FADE_ORDER, MARK_ORDER, flakeOrder } from '../src/renderer/src/three/addedOrder'
import { FLAKES } from '../src/renderer/src/three/weatherField'
import { createSquareList } from '../src/renderer/src/three/squareList'
import type { SquareList } from '../src/renderer/src/three/squareList'
import { createSquarePool } from '../src/renderer/src/three/squarePool'
import type { Square } from '../src/renderer/src/three/squarePool'

/** Size 1 with no growth: the law's 10 at every age. */
const TEN = 10

test('#803 R1: a size of 10 is 125 of the world at 640x480, and half that at twice the height', { tag: '@nodata' }, () => {
  // exe: § The size, 0x489D01..0x489D16 and _d3d.dll 0x1000F1B4 — size × 6000 over the
  // depth alone, so over the screen's height in the world.
  expect(particleWidthOn(TEN, 480)).toBe(125)
  expect(particleWidthOn(TEN, 960)).toBe(62.5)
  // …so it is as many pixels on every screen: 60000 over the depth.
  for (const height of [480, 600, 768, 960]) expect(squareSide(particleWidthOn(TEN, height), height, 1000)).toBe(60)
})

test('#803: a square is a whole and even number of pixels a side, or nothing', { tag: '@nodata' }, () => {
  // exe: 0x1000F1B4..0x1000F1CB cuts the size to a whole number, 0x1000F292..0x1000F2BE
  // cuts its half again and goes that far to either side.
  const side = (pixels: number): number => squareSide(pixels, 480, 480)
  expect([5.99, 6, 6.99, 7.99, 8].map(side)).toEqual([4, 6, 6, 6, 8])
  // Under two there is none of it…
  expect([0, 1, 1.99, 2].map(side)).toEqual([0, 0, 0, 2])
  // …nor behind the eye (0x1000F102).
  expect(squareSide(100, 480, -10)).toBe(0)
  expect(squareSide(100, 480, 0)).toBe(0)
  // A fuse's record, 5500 of size, is gone past 2750 off, and a fireball's last, 5250,
  // past 2625 (effects/fuse.md, effects/cloud.md).
  expect([2750, 2751].map((depth) => squareSide(5500 / 480, 480, depth))).toEqual([2, 0])
  expect([2625, 2626].map((depth) => squareSide(5250 / 480, 480, depth))).toEqual([2, 0])
})

test('#803 R2: a square is filed a hundred buckets nearer, and stands at one step of depth', { tag: '@nodata' }, () => {
  // exe: 0x10009193..0x100091A7 — the depth over 8, less 100, and never under 0.
  expect([0, 807, 808, 816, 4000].map(squareBucket)).toEqual([0, 0, 1, 2, 400])
  // exe: library/coplanar-faces.md § Depth — z is the depth × 2e-6 in 16 bits: 1/65535 of
  // it is 7.63 units.
  const step = 1 / (2e-6 * 65535)
  expect(step).toBeCloseTo(7.63, 2)
  expect(squareDepth(100 * step)).toBeCloseTo(100 * step, 6)
  expect(squareDepth(100.4 * step)).toBeCloseTo(100 * step, 6)
  expect(squareDepth(100.6 * step)).toBeCloseTo(101 * step, 6)
})

const SCREEN = { width: 640, height: 480 }

/** The battle's lens, at the world's own origin, looking down −z. */
const lens = (): THREE.PerspectiveCamera => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, SCREEN.width / SCREEN.height, 10, 100_000)
  camera.updateMatrixWorld()
  return camera
}

/** Squares put up `depth` ahead and `x`, `y` off it, laid by the list for one view. */
const laid = (at: readonly Partial<Square>[], cut = true, camera = lens()): { sprites: THREE.Sprite[]; squares: SquareList } => {
  const root = new THREE.Group()
  const squares = createSquareList(() => SCREEN)
  const pool = createSquarePool({ root, squares }, null)
  pool.draw(at.map((one, place) => ({ x: 0, y: 0, z: -1000, width: 125, colour: [1, 1, 1], place, ...one })))
  root.updateMatrixWorld()
  squares.lay(camera, cut)
  return { sprites: root.children as THREE.Sprite[], squares }
}

/** The pixels a square's edges fall on, from the picture's top left, as three's sprite
 * shader makes them of its world matrix. */
const edges = (sprite: THREE.Sprite, camera = lens()): { left: number; top: number; right: number; bottom: number; depth: number } => {
  const centre = new THREE.Vector3().setFromMatrixPosition(sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
  const scale = new THREE.Vector3().setFromMatrixScale(sprite.matrixWorld)
  const at = (x: number, y: number): THREE.Vector3 =>
    new THREE.Vector3(centre.x + (x * scale.x) / 2, centre.y + (y * scale.y) / 2, centre.z).applyMatrix4(camera.projectionMatrix)
  const low = at(-1, 1)
  const high = at(1, -1)
  return {
    left: ((low.x + 1) / 2) * SCREEN.width,
    top: ((1 - low.y) / 2) * SCREEN.height,
    right: ((high.x + 1) / 2) * SCREEN.width,
    bottom: ((1 - high.y) / 2) * SCREEN.height,
    depth: -centre.z
  }
}

test('#803: a view lays a square on whole pixels about the pixel its centre is in', { tag: '@nodata' }, () => {
  // 125 across at 1000 is 60 pixels; the centre is 33.6 right and 14.4 up of the middle,
  // (320, 240), so it is in the pixel (353, 225) (0x1000F177, 0x1000F19C: cut from the top left).
  const { sprites } = laid([{ x: 70, y: 30 }])
  const { left, top, right, bottom, depth } = edges(sprites[0])
  expect([left, top, right, bottom].map((one) => Math.round(one * 1000) / 1000)).toEqual([323, 195, 383, 255])
  expect(depth).toBeCloseTo(squareDepth(1000), 3)
})

test('#803: a magnified view shows a square no bigger', { tag: '@nodata' }, () => {
  // exe: § The size — the size is over the depth alone and the magnification is not in it.
  const near = lens()
  near.fov = FIELD_OF_VIEW / 4
  near.updateProjectionMatrix()
  const { sprites } = laid([{}], true, near)
  const { left, right } = edges(sprites[0], near)
  expect(right - left).toBeCloseTo(60, 3)
})

test('#803: a square nearer than the lens begins is drawn, and one behind the eye is not', { tag: '@nodata' }, () => {
  const { sprites } = laid([{ z: -4, width: 1 }, { z: 4, width: 1 }])
  const { left, right, depth } = edges(sprites[0])
  expect(right - left).toBeCloseTo(120, 3)
  expect(depth).toBeGreaterThan(10)
  expect(new THREE.Vector3().setFromMatrixScale(sprites[1].matrixWorld).length()).toBe(0)
})

test('#803 R2: far to near by the bucket, the one filed last first in it, each hiding what is behind', { tag: '@nodata' }, () => {
  // Buckets 0 (300, 700), 25 (1000, 1001) and 150 (2000).
  const { sprites } = laid([{ z: -300 }, { z: -1000 }, { z: -2000 }, { z: -700 }, { z: -1001 }])
  const order = sprites.map((_, i) => i).sort((a, b) => sprites[a].renderOrder - sprites[b].renderOrder)
  // exe: 0x1000926A, 0x10009286 — a node goes in at the head of its bucket, so 700 goes
  // before 300 here and 1001 before 1000.
  expect(order).toEqual([2, 4, 1, 3, 0])
  // After every ring and shadow, which have none of their own.
  for (const one of sprites) {
    expect(one.renderOrder).toBeGreaterThan(0)
    expect(one.material.depthWrite).toBe(true)
    expect(one.material.depthTest).toBe(true)
  }
  // 1000 and 1001 are one step of the exe's depth, and one number on the card, whose
  // test is less-or-equal: the second drawn passes it.
  expect(squareDepth(1000)).toBe(squareDepth(1001))
  expect(Math.fround(edges(sprites[1]).depth)).toBe(Math.fround(edges(sprites[4]).depth))
  // …and with a prop faded, none cuts (three/battle.ts).
  for (const one of laid([{}, {}], false).sprites) expect(one.material.depthWrite).toBe(false)
})

test('#803 R2: a square near the eye comes after the flakes and the marks, and one afar before them', { tag: '@nodata' }, () => {
  // exe: weapons/fire/mark-over-projectile.md § What is drawn after it — a text is in bucket
  // 1, and every square nearer than 808 in bucket 0 (_d3d.dll 0x1000919B..0x100091A7), so
  // one between the eye and a mark near by adds its light to it and hides nothing of it.
  const [mark, between, afar] = laid([{ z: -807 }, { z: -871 }, { z: -872 }]).sprites.map((one) => one.renderOrder)
  expect(mark).toBeGreaterThan(MARK_ORDER)
  // exe: sky/snow-rain.md § The depth — every flake is in bucket 8, which is a square's from
  // 864 to 871, and the last filed goes first in it (_d3d.dll 0x100090FD): the weather is
  // filed after the effects (0x44E577).
  const flakes = Array.from({ length: FLAKES }, (_, i) => flakeOrder(i))
  expect(between).toBeGreaterThan(Math.max(...flakes))
  expect(between).toBeLessThan(MARK_ORDER)
  expect(afar).toBeLessThan(Math.min(...flakes))
  // …and the remake's faded prop goes down after them all (three/addedOrder.ts).
  expect(mark).toBeLessThan(FADE_ORDER)
})

test('#803 R2: two squares cut each other by the value their depths come to, not by how near they are', { tag: '@nodata' }, () => {
  /** The depths a pair of squares stands at on the card, which keeps 32-bit floats here. */
  const pair = (near: number, far: number): number[] =>
    laid([{ z: -near }, { z: -far }]).sprites.map((one) => Math.fround(edges(one).depth))
  // exe: § What a square hides, _d3d.dll 0x1000F409, 0x1000639B — depth × 2e-6 in 16 bits,
  // LESSEQUAL. 131.5 steps of 7.63 is 1003.28: 1000 and 1003 are under it, 1002 and 1005
  // on either side, each pair three units apart.
  const [one, other] = pair(1000, 1003)
  expect(other, 'two on one value both show').toBe(one)
  const [nearer, farther] = pair(1002, 1005)
  expect(farther, 'the farther is behind the nearer').toBeGreaterThan(nearer)
  // A whole step apart is always two values.
  for (let near = 500; near < 6000; near += 0.5) expect(squareDepth(near + 7.63)).toBeGreaterThan(squareDepth(near))
})

test('#803 R3: a square is added, texel times colour, with no fog and its transparent texels writing', { tag: '@nodata' }, () => {
  const [{ material }] = laid([{ colour: [0.5, 0.25, 0] }]).sprites
  // exe: § What it adds to the screen, _d3d.dll 0x1000ECD3..0x1000ED0E — ONE : ONE.
  expect(material.blending).toBe(THREE.CustomBlending)
  expect([material.blendSrc, material.blendDst]).toEqual([THREE.OneFactor, THREE.OneFactor])
  expect([material.color.r, material.color.g, material.color.b]).toEqual([0.5, 0.25, 0])
  // exe: § No fog on it, 0x1000F40F.
  expect(material.fog).toBe(false)
  // exe: § What hides it — no alpha test.
  expect(material.alphaTest).toBe(0)
})
