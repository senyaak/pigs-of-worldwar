// Which two props share a plane (#1043): faces lying over each other in one
// plane and turned the same way, the only ones whose winner is the drawing order
// (library/coplanar-faces.md § Depth: the later drawn of two faces at one depth
// shows, `_d3d.dll` 0x1000639B; § Culling: one turned away is never drawn, dll
// 0x10006404). Pure, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { sharingAPlane } from '../src/renderer/src/three/coplanar'

/** A square card a hundred units wide in its own z = 0, facing +z, its middle
 * at (x, y, z). */
function card(x: number, y: number, z: number, turn = 0): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(100, 100).toNonIndexed()
  geometry.addGroup(0, 6, 0)
  const mesh = new THREE.Mesh(geometry, [new THREE.MeshBasicMaterial()])
  mesh.position.set(x, y, z)
  mesh.rotation.y = turn
  return mesh
}

test('(#1043) two cards lying over each other in one plane share it, whatever stands between them in the list', { tag: '@nodata' }, () => {
  expect(sharingAPlane([card(0, 0, 0), card(0, 500, 0), card(60, 60, 0)])).toEqual([[0, 2]])
})

test('(#1043) cards that only meet at an edge, lie apart, or face away share nothing', { tag: '@nodata' }, () => {
  expect(sharingAPlane([card(0, 0, 0), card(100, 0, 0)]), 'edge to edge').toEqual([])
  expect(sharingAPlane([card(0, 0, 0), card(0, 0, 1)]), 'a unit apart').toEqual([])
  expect(sharingAPlane([card(0, 0, 0), card(0, 0, 0, Math.PI)]), 'back to back').toEqual([])
  expect(sharingAPlane([card(0, 0, 0), card(0, 0, 0, Math.PI / 2)]), 'crossed').toEqual([])
})

test('(#1043) a face the model does not draw shares nothing', { tag: '@nodata' }, () => {
  // As a building set's corner stones: their corners stay in the model and
  // their group goes (lib/game/buildingSets.ts, objects/prop-texturing.md).
  const undrawn = card(0, 0, 0)
  undrawn.geometry.clearGroups()
  expect(sharingAPlane([card(0, 0, 0), undrawn])).toEqual([])
})
