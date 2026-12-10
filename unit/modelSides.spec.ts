// A model's faces are ONE-SIDED, as the original draws them (#170).
//
// exe: library/coplanar-faces.md § Culling, `_d3d.dll` 0x10006404 — the library
// sets CULLMODE to D3DCULL_CCW once at start-up and nothing else ever sets it, so
// every face is drawn only from the side −n points to, n = (p1 − p0) × (p2 − p0)
// worked on the file's own corners in the file's own order, and is never drawn
// from the other. Two faces on one card, wound opposite ways (a tree's leaf card,
// the TANK's track-end plates), so show one each: never both.
//
// This builds such a card from the bytes up — one quad, and the same four corners
// the other way round with another texture, as TREEG's Q0 and Q1 are — through the
// remake's own reader and mesh builder, hangs it the way the battle does (half
// size, under the root's half turn about x), and asks three.js's own culling rule
// (unit/drawnFaces.ts) which of the two it draws from each side. The game's own
// TANK and TREEG are measured the same way in e2e/000/model-sides.spec.ts.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { parseModel } from '../src/lib/formats/model'
import type { Model } from '../src/lib/formats/model'
import { MODEL_SCALE } from '../src/lib/game/scale'
import { buildModelGeometry, buildTextureMaterials } from '../src/renderer/src/three/modelMesh'
import type { Texture } from '../src/renderer/src/api'
import { drawnFrom, trianglesOf } from './drawnFaces'

type Corners = readonly [number, number, number, number]

/** The four corners of a card in the plane z = 0, in model space. */
const CARD: readonly (readonly [number, number, number])[] = [
  [0, 0, 0],
  [100, 0, 0],
  [100, 100, 0],
  [0, 100, 0]
]

/** VTX, NO2 and FAC bytes for quads over CARD's corners, in the layout
 * lib/formats/model.ts reads (docs/formats.md): no triangles, then the quads. */
function cardModel(quads: readonly { corners: Corners; texture: number }[]): Model {
  const vtx = new DataView(new ArrayBuffer(CARD.length * 8))
  CARD.forEach((at, index) => {
    at.forEach((value, axis) => vtx.setInt16(index * 8 + axis * 2, value, true))
    vtx.setInt16(index * 8 + 6, -1, true)
  })
  const no2 = new DataView(new ArrayBuffer(16))
  no2.setFloat32(8, 1, true)
  const facHeader = 16
  const fac = new DataView(new ArrayBuffer(facHeader + 4 + 4 + quads.length * 36))
  fac.setUint32(facHeader, 0, true)
  fac.setUint32(facHeader + 4, quads.length, true)
  quads.forEach((quad, index) => {
    const base = facHeader + 8 + index * 36
    quad.corners.forEach((corner, k) => fac.setUint16(base + 8 + k * 2, corner, true))
    fac.setUint32(base + 24, quad.texture, true)
  })
  const bytes = (view: DataView): Uint8Array => new Uint8Array(view.buffer)
  return parseModel(bytes(vtx), bytes(no2), bytes(fac))
}

const texture = (name: string): Texture => ({ name, width: 1, height: 1, rgba: new Uint8Array([255, 255, 255, 255]) })

/** The card hung as the battle hangs a prop: half size, under the root's half
 * turn about x (three/props.ts, three/battle.ts). */
function hung(model: Model): THREE.Mesh {
  const textures = [texture('FRONT'), texture('BACK')]
  const mesh = new THREE.Mesh(buildModelGeometry(model, textures), buildTextureMaterials(model, textures, { lit: false }))
  mesh.scale.setScalar(MODEL_SCALE)
  const root = new THREE.Group()
  root.rotation.x = Math.PI
  root.add(mesh)
  root.updateMatrixWorld(true)
  return mesh
}

/** The textures of the triangles three draws, seen from a point in MODEL space. */
function seenFrom(mesh: THREE.Mesh, model: Model, at: readonly [number, number, number]): number[] {
  const eye = new THREE.Vector3(...at).applyMatrix4(mesh.matrixWorld)
  const textures = trianglesOf(mesh)
    .filter((triangle) => drawnFrom(mesh, triangle, eye))
    .map((triangle) => model.groups[triangle.group].texture)
  return [...new Set(textures)].sort()
}

test('a card wound both ways shows one texture from each side, never both', { tag: '@nodata' }, () => {
  // Quad 0 runs A B C D: n = (B − A) × (C − A) = +z, so it is drawn from −z.
  // Quad 1 is the same corners A D C B: n = −z, drawn from +z.
  // exe: library/coplanar-faces.md § Culling, _d3d.dll 0x10006404 — drawn from the
  // side −n points to; § So: two faces in one plane — TREEG's Q0 `TREE1B` and Q1
  // `TREE1A` on corners 0..3, one from −z and the other from +z.
  const model = cardModel([
    { corners: [0, 1, 2, 3], texture: 0 },
    { corners: [0, 3, 2, 1], texture: 1 }
  ])
  const mesh = hung(model)
  expect(seenFrom(mesh, model, [50, 50, -500]), 'from −z: quad 0 alone').toEqual([0])
  expect(seenFrom(mesh, model, [50, 50, 500]), 'from +z: quad 1 alone').toEqual([1])
})

test('a lone face is not drawn from behind', { tag: '@nodata' }, () => {
  // exe: library/coplanar-faces.md § What the player sees — every face of a model
  // has one side; seen from behind it is not drawn (_d3d.dll 0x10006404).
  const model = cardModel([{ corners: [0, 1, 2, 3], texture: 0 }])
  const mesh = hung(model)
  expect(seenFrom(mesh, model, [50, 50, -500]), 'from the side −n points to').toEqual([0])
  expect(seenFrom(mesh, model, [50, 50, 500]), 'from behind: nothing').toEqual([])
})
