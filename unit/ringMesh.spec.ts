// PHASE 002 (domain) — a ring's mesh (three/ringMesh.ts): which side of it is seen, and
// how strong it is. No Electron: the mesh is built and rays are sent at it, which three.js
// stops at a triangle by the same rule it draws one by, its material's `side`.
//
// exe: effects/ring.md § Only one side of it is drawn: the library drops every triangle
// whose corners turn counter-clockwise on the screen (_d3d.dll 0x10006404), and a segment
// is a fan of four corners (_d3d.dll 0x10004066) in the order 0x48A296..0x48A37D lays them.

import { expect, test } from '@playwright/test'

import * as THREE from 'three'

import { RING_DEAD, RING_QUADS, RING_STEP, hitEffectOf } from '../src/lib/game/effects'
import type { Ring } from '../src/lib/game/effects'
import { buildRing, shapeRing } from '../src/renderer/src/three/ringMesh'
import { loneEffect } from './loneEffect'

const AT = { x: 1000, y: -300, z: 2000 }

enum Eye {
  Above = 1,
  Below = -1
}

const SWORD = 4

/** The sword's second ring on its nth frame. It is born on the blow's fourth and takes its
 * first step on it (`effects/child-first-update.md`). */
const swordsSecond = (frame: number): Ring => {
  const hit = hitEffectOf(SWORD)
  if (hit === null) throw new Error('the sword throws no effect')
  const effect = loneEffect(hit, AT)
  for (let n = 0; n < frame + 3; n++) effect.step()
  const ring = effect.rings.find(({ step }) => step === 2)
  if (ring === undefined) throw new Error(`no second ring on its frame ${frame}`)
  return ring
}

/** The battle's root: a half turn about x (docs/facts/space-and-scale.md). */
const rootOf = (mesh: THREE.Object3D): THREE.Object3D => {
  const root = new THREE.Object3D()
  root.rotation.x = Math.PI
  root.add(mesh)
  root.updateMatrixWorld(true)
  return root
}

/** How many triangles an eye straight over or under a point of game space sees there. */
const seenAt = (root: THREE.Object3D, eye: Eye, x: number, z: number): number => {
  const from = new THREE.Vector3(x, -AT.y + eye * 500, -z)
  return new THREE.Raycaster(from, new THREE.Vector3(0, -eye, 0)).intersectObject(root).length
}

/** …and whether it sees any. */
const sees = (root: THREE.Object3D, eye: Eye, x: number, z: number): boolean => seenAt(root, eye, x, z) > 0

/** How many bearings of the ring's own are looked along in a segment. */
const A_SEGMENT = 16

/** Those bearings, none on a segment's boundary, and none in the first segment and the
 * last, which lie over each other. */
const BEARINGS = Array.from({ length: (RING_QUADS - 2) * A_SEGMENT }, (_, n) => A_SEGMENT + n + 0.5)

/** The bearings, in segments, the eye sees lit `out` from the ring's point along them:
 * past the point and out the other side below 0, as the ring's own radius is. */
const litBearings = (ring: Ring, eye: Eye, out: number): number[] => {
  const drawn = buildRing()
  shapeRing(drawn, ring)
  const root = rootOf(drawn.mesh)
  return BEARINGS.filter((n) => {
    const angle = (n / A_SEGMENT) * RING_STEP
    return sees(root, eye, AT.x + Math.cos(angle) * out, AT.z + Math.sin(angle) * out)
  }).map((n) => n / A_SEGMENT)
}

/** …and how much of those bearings that is, 0..1. */
const litAt = (ring: Ring, eye: Eye, out: number): number => litBearings(ring, eye, out).length / BEARINGS.length

test('the rays know above from below: a floor is seen from over it alone', { tag: '@nodata' }, () => {
  // A square of game space whose front is turned up, game −y.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshBasicMaterial())
  floor.position.set(AT.x, AT.y, AT.z)
  floor.rotation.x = Math.PI / 2
  const root = rootOf(floor)
  expect(floor.localToWorld(new THREE.Vector3(0, 0, 1)).y).toBeCloseTo(-AT.y + 1, 6)
  expect(sees(root, Eye.Above, AT.x, AT.z)).toBe(true)
  expect(sees(root, Eye.Below, AT.x, AT.z)).toBe(false)
})

test('R2 (#1731): a plain ring is seen whole from below it and not at all from above', { tag: '@nodata' }, () => {
  // exe: effects/ring.md, the table — radius above the width. Frame 9: 234 and 54.
  const ring = swordsSecond(9)
  expect(ring).toMatchObject({ radius: 234, width: 180 })
  for (const out of [60, 140, 230]) {
    expect(litAt(ring, Eye.Below, out), `${out} out, from below`).toBe(1)
    expect(litAt(ring, Eye.Above, out), `${out} out, from above`).toBe(0)
  }
})

test('a ring is closed: thirty-three quads, the last lying over the start of the first', { tag: '@nodata' }, () => {
  // exe: effects/ring.md § It is drawn FLAT — quads 0..32, the count's own included
  // (0x48A1B8, 0x48A3AD..0x48A3B4), 50 each of the 1638.4 in a turn. So the last goes
  // from 1600 to 1650, 11.6 past the whole turn, and two quads lie there. How much of the
  // second the exe's depth test lets through is not held here (docs/facts/effects.md).
  const drawn = buildRing()
  shapeRing(drawn, swordsSecond(9))
  const root = rootOf(drawn.mesh)
  const quadsAt = (bearing: number): number => {
    const angle = (bearing / 1638.4) * 2 * Math.PI
    return seenAt(root, Eye.Below, AT.x + Math.cos(angle) * 140, AT.z + Math.sin(angle) * 140)
  }
  const once = Array.from({ length: 1626 }, (_, n) => n + 12.25)
  expect(once.filter((bearing) => quadsAt(bearing) !== 1)).toEqual([])
  for (const bearing of [0.25, 5.25, 11.25]) expect(quadsAt(bearing), `at ${bearing}`).toBe(2)
})

test("R2 (#1731): a ring turned out past its point, the sword's second from its 18th frame, is seen from above alone", { tag: '@nodata' }, () => {
  // exe: effects/ring.md, the table — radius below 0, the band from 18 out to 378.
  const ring = swordsSecond(18)
  expect(ring).toMatchObject({ radius: -18, width: 360 })
  for (const out of [-25, -200, -370]) {
    expect(litAt(ring, Eye.Above, out), `${out} out, from above`).toBe(1)
    expect(litAt(ring, Eye.Below, out), `${out} out, from below`).toBe(0)
  }
})

test('R2 (#1731): between the two each side shows a star of needles, one the other end about', { tag: '@nodata' }, () => {
  // exe: effects/ring.md, the table — the radius between 0 and the width. From above the
  // second triangles, as wide as the segment at the inner edge, past the centre, and a
  // point at the radius; from below the first ones, the ends exchanged. How much of a
  // circle a needle covers follows from its corners: its wide end is `edge` out, its point
  // the whole width away, so `(from its point / width) × edge / out`.
  const opening = swordsSecond(12)
  expect(opening).toMatchObject({ radius: 204, width: 240 })
  // From above the wide ends are 36 past the centre and the points 204 out.
  expect(litAt(opening, Eye.Above, -35)).toBeGreaterThan(0.9)
  expect(litAt(opening, Eye.Above, 60)).toBeCloseTo((144 / 240) * (36 / 60), 1)
  expect(litAt(opening, Eye.Above, 200)).toBeLessThan(0.05)
  expect(litAt(opening, Eye.Below, 200)).toBeGreaterThan(0.95)
  // exe: 0x48A296..0x48A37D, a fan from the outer corner at the segment's start — so its
  // point is there, and it leans back from it over the segment before, 0.36 of one at 60
  // out, where a cut the other way would lean on over the one after.
  for (const bearing of litBearings(opening, Eye.Above, 60)) expect(bearing % 1).toBeGreaterThan(0.6)

  const closing = swordsSecond(16)
  expect(closing).toMatchObject({ radius: 80, width: 320 })
  // From below the wide ends are 80 out and the points 240 past the centre.
  expect(litAt(closing, Eye.Below, 75)).toBeGreaterThan(0.9)
  expect(litAt(closing, Eye.Below, -120)).toBeCloseTo((120 / 320) * (80 / 120), 1)
  expect(litAt(closing, Eye.Below, -235)).toBeLessThan(0.05)
  expect(litAt(closing, Eye.Above, -235)).toBeGreaterThan(0.95)
})

test('R4 (#1731): in the last tenth of its life a ring is as strong as ever, its colour alone thinning', { tag: '@nodata' }, () => {
  // exe: effects/ring.md § …and it FADES by division, 0x48A134..0x48A1A3 — the figure over
  // the age and nothing else; the blend is ONE : ONE (_d3d.dll 0x10003FB3, 0x10003FC2).
  const drawn = buildRing()
  const ring = swordsSecond(49)
  expect(ring.age).toBe(98)
  expect(ring.age).toBeGreaterThan(RING_DEAD * 0.9)
  shapeRing(drawn, ring)
  expect(drawn.material.opacity).toBe(1)
  expect(drawn.material.blending).toBe(THREE.AdditiveBlending)
  // exe: effects/ring-frames.py, row 12 stage G, its 49th frame — 44, 24, 60.
  const { r, g, b } = drawn.material.color.clone().convertLinearToSRGB()
  expect([r, g, b].map((channel) => Math.round(channel * 255))).toEqual([44, 24, 60])
})
