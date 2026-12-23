// Of two props that share a plane the later drawn is drawn a hair nearer
// (#1043), so that it covers the other there whole, as the exe's does: its depth
// test is less-or-equal over 16 bits, where two faces in one plane come to one
// depth (library/coplanar-faces.md § Depth: tested and written, `_d3d.dll`
// 0x1000639B, 0x100030FA). The canvas is asserted in
// e2e/002/prop-order-paint.spec.ts. Pure, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { createPlaneLift } from '../src/renderer/src/three/planeLift'

/** The art's depth offset while three draws it with this material, and what the
 * material is left with after. */
function offsetOf(art: THREE.Mesh, material: THREE.Material): { during: number; after: boolean } {
  const args = [undefined, undefined, undefined, undefined, material, undefined] as unknown as Parameters<
    THREE.Mesh['onBeforeRender']
  >
  art.onBeforeRender(...args)
  const during = material.polygonOffset ? material.polygonOffsetUnits : 0
  art.onAfterRender(...args)
  return { during, after: material.polygonOffset }
}

const arts = (count: number): THREE.Mesh[] => Array.from({ length: count }, () => new THREE.Mesh())

/** The offsets of these arts drawn in this order. */
function offsets(lift: ReturnType<typeof createPlaneLift>, all: readonly THREE.Mesh[], orders: readonly number[]): number[] {
  all.forEach((art, i) => (art.renderOrder = orders[i]))
  lift.settle()
  return all.map((art) => offsetOf(art, new THREE.MeshBasicMaterial()).during)
}

test('(#1043) the later drawn of two is nearer, whichever it is in this view', { tag: '@nodata' }, () => {
  const all = arts(2)
  const lift = createPlaneLift()
  lift.tie(all[0], all[1])
  const [under, over] = offsets(lift, all, [10, 20])
  expect(under + 0).toBe(0)
  // A negative offset is nearer (the API's rule).
  expect(over).toBeLessThan(0)
  expect(offsets(lift, all, [20, 10]).map((one) => one + 0)).toEqual([over, 0])
})

test('(#1043) of three in a chain each is over the one it covers', { tag: '@nodata' }, () => {
  const all = arts(3)
  const lift = createPlaneLift()
  lift.tie(all[0], all[1])
  lift.tie(all[1], all[2])
  const [first, second, third] = offsets(lift, all, [30, 20, 10])
  expect(first).toBeLessThan(second)
  expect(second).toBeLessThan(third)
  // The middle one gone, the outer two share nothing.
  lift.remove(all[1])
  expect(offsets(lift, all, [30, 20, 10]).filter((_, i) => i !== 1).map((one) => one + 0)).toEqual([0, 0])
})

test('(#1043) the material, every record of the model\'s, is left as it was, and a faded one alone', { tag: '@nodata' }, () => {
  const all = arts(2)
  const lift = createPlaneLift()
  lift.tie(all[0], all[1])
  offsets(lift, all, [10, 20])
  expect(offsetOf(all[1], new THREE.MeshBasicMaterial()).after).toBe(false)
  // A faded record draws where its depth mask is EQUAL (three/props.ts).
  expect(offsetOf(all[1], new THREE.MeshBasicMaterial({ transparent: true })).during).toBe(0)
})
