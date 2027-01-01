// A PIG'S THREE BODIES ON ONE SKELETON (three/pigBodies.ts, three/soldiers.ts,
// issue #702 R3): which models each class has, and that a change of body is of
// the body alone. Pure three.js, no Electron.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import type { Model } from '../src/lib/formats/model'
import { BodyModel, threeBodies } from '../src/lib/game/detailLevel'
import type { Bone, Texture } from '../src/renderer/src/api'
import { buildWholePig } from '../src/renderer/src/three/pigBodies'
import type { BodyArts } from '../src/renderer/src/three/pigBodies'
import { bodyNames, classArt } from '../src/renderer/src/three/soldiers'

test('every class has the three models of its family, finest first', { tag: '@nodata' }, () => {
  // exe: frontend/notes.md — ClassToModel 0x4C2E50 is `1 2 2 2 6 5 5 5 7 7 8 4 4
  // 4 3 3`, a kind per class; the kinds are british.mad's families in file order,
  // three models each, finest, middle and coarsest (dll 0x1000D94B;
  // frontend/detail-level.md § The two distances).
  const KINDS = [1, 2, 2, 2, 6, 5, 5, 5, 7, 7, 8, 4, 4, 4, 3, 3]
  const ARCHIVE = [
    ['pcace_hi', 'pcace_me', 'ac_hi'],
    ['pcgru_hi', 'pcgru_me', 'gr_hi'],
    ['pchvy_hi', 'pchvy_me', 'hv_hi'],
    ['pcleg_hi', 'pcleg_me', 'le_hi'],
    ['pcmed_hi', 'pcmed_me', 'me_hi'],
    ['pcsap_hi', 'pcsap_me', 'sa_hi'],
    ['pcsab_hi', 'pcsab_me', 'sb_hi'],
    ['pcsni_hi', 'pcsni_me', 'sn_hi'],
    ['pcspy_hi', 'pcspy_me', 'sp_hi']
  ]
  KINDS.forEach((kind, pigClass) => {
    const names = bodyNames(classArt(pigClass))
    expect([names[BodyModel.Finest], names[BodyModel.Middle], names[BodyModel.Coarsest]], `class ${pigClass}`).toEqual(
      ARCHIVE[kind]
    )
  })
})

/** A body of `triangles`, so that the three can be told apart by their size. */
const model = (triangles: number): Model => ({
  positions: new Float32Array(triangles * 9),
  normals: new Float32Array(triangles * 9),
  uvs: new Float32Array(triangles * 6),
  boneIndices: new Int16Array(triangles * 3),
  lightBone: 0,
  groups: [{ texture: 0, start: 0, count: triangles * 3 }],
  triangleCount: triangles,
  sourceTriangles: triangles,
  sourceQuads: 0,
  vertexCount: triangles * 3
})
const EYES: Texture = { name: 'EYES000.TIM', width: 1, height: 1, rgba: new Uint8Array([255, 255, 255, 255]) }
const SKELETON: Bone[] = [
  { parentIndex: 0, x: 0, y: 0, z: 0 },
  { parentIndex: 0, x: 0, y: -10, z: 0 }
]

test('R3: a change of body leaves the hat and the hands alone', { tag: '@nodata' }, () => {
  // exe: frontend/detail-level.md § The two distances — the attached pieces go to
  // the draw with no choice of their own (dll 0x1000DC03, 0x1000DC37, 0x1000DC6B).
  const size: Record<BodyModel, number> = { [BodyModel.Finest]: 6, [BodyModel.Middle]: 4, [BodyModel.Coarsest]: 2 }
  const arts: BodyArts = threeBodies((which) => ({ model: model(size[which]), textures: [EYES] }))
  const { pig, bodies } = buildWholePig(arts, SKELETON, BodyModel.Middle)
  const hat = new THREE.Mesh()
  pig.bones[1].add(hat)
  const held = hat.geometry

  for (const which of [BodyModel.Finest, BodyModel.Coarsest, BodyModel.Middle]) {
    bodies.wear(which)
    expect(bodies.worn()).toBe(which)
    expect(pig.mesh.geometry.getAttribute('position').count).toBe(size[which] * 3)
    expect(hat.parent).toBe(pig.bones[1])
    expect(hat.geometry).toBe(held)
  }
  // The face is painted on all three at once, so that a pig keeps its expression
  // as it walks off; the one shown is the body's own.
  expect(bodies.faces.length).toBe(3)
  expect(bodies.shownFaces().map((slot) => slot.part)).toEqual(['eyes'])
})
