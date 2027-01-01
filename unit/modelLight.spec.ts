// The light on a battle's models (#1894): what each kind of model hands to the
// library's one object light, and the colour its corners come out
// (three/lightNormals.ts, three/objectLight.ts). What the graphics card draws of
// it is e2e/002/model-light-paint.spec.ts. Pure, no Electron.
//
// Every colour here is read off a mesh built the way the battle builds it, so
// the battle's own turns and its half scale are in it.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { parseModel } from '../src/lib/formats/model'
import { MODEL_SCALE } from '../src/lib/game/scale'
import type { Bone, Model } from '../src/renderer/src/api'
import { LitAs } from '../src/renderer/src/three/lightNormals'
import { buildModelGeometry, textureMaterial } from '../src/renderer/src/three/modelMesh'
import { LIGHT_DIRECTION, lightColour } from '../src/renderer/src/three/objectLight'
import type { Rgb } from '../src/renderer/src/three/objectLight'
import { ObjectMaterial } from '../src/renderer/src/three/objectMaterial'
import { buildPig } from '../src/renderer/src/three/pig'

// exe: dll 0x10011600, 0x100082CB..0x10008333 — the two ends of the blend.
const WARM: Rgb = [249, 215, 167]
const COOL: Rgb = [136, 147, 167]

type Three = readonly [number, number, number]

/** One triangle with this normal at every corner. */
const model = (normal: Three, lightBone = 0): Model => ({
  positions: new Float32Array(9),
  normals: new Float32Array([...normal, ...normal, ...normal]),
  uvs: new Float32Array(6),
  boneIndices: new Int16Array([2, 2, 2]),
  lightBone,
  groups: [{ texture: 0, start: 0, count: 3 }],
  triangleCount: 1,
  sourceTriangles: 1,
  sourceQuads: 0,
  vertexCount: 3
})

/** The battle's root: game space is y-down. */
const battle = (child: THREE.Object3D): void => {
  const root = new THREE.Group()
  root.rotation.x = Math.PI
  root.add(child)
  root.updateMatrixWorld(true)
}

/** The colour of a geometry's first corner, its normal turned by `matrix`. */
const colourUnder = (geometry: THREE.BufferGeometry, matrix: THREE.Matrix4): Rgb => {
  const at = new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('normal'), 0)
  const length = at.length()
  at.transformDirection(matrix).multiplyScalar(length)
  // The library's z runs away from the eye.
  return lightColour([at.x, at.y, -at.z])
}

const thing = (normal: Three, yaw = 0): Rgb => {
  const mesh = new THREE.Mesh(buildModelGeometry(model(normal), []))
  mesh.rotation.y = yaw
  mesh.scale.setScalar(MODEL_SCALE)
  battle(mesh)
  return colourUnder(mesh.geometry, mesh.matrixWorld)
}

const SKELETON: Bone[] = [
  { parentIndex: 0, x: 0, y: 0, z: 0 },
  { parentIndex: 0, x: 0, y: -10, z: 0 },
  { parentIndex: 1, x: 0, y: -10, z: 0 }
]

/** A pig's body colour, with one bone turned over. */
const body = (normal: Three, turnedBone: number | null = null): Rgb => {
  const pig = buildPig(model(normal, 1), [], SKELETON)
  if (turnedBone !== null) pig.bones[turnedBone].rotation.z = Math.PI
  battle(pig.mesh)
  const bone = pig.bones[pig.mesh.geometry.getAttribute('lightBone').getX(0)]
  return colourUnder(pig.mesh.geometry, bone.matrixWorld)
}

const piece = (normal: Three): Rgb => {
  const mesh = new THREE.Mesh(buildModelGeometry(model(normal), [], LitAs.Piece))
  mesh.rotation.y = Math.PI
  mesh.scale.setScalar(MODEL_SCALE)
  battle(mesh)
  return colourUnder(mesh.geometry, mesh.matrixWorld)
}

const L = Math.hypot(...LIGHT_DIRECTION)
/** The library's x, y, z, `degrees` off the light about an axis square to it. */
const off = (degrees: number): Three => {
  const r = (degrees * Math.PI) / 180
  const [x, y, z] = LIGHT_DIRECTION
  const side = Math.hypot(x, y)
  const mix = (along: number, across: number): number => (along / L) * Math.cos(r) + (across / side) * Math.sin(r)
  return [mix(x, y), mix(y, -x), mix(z, 0)]
}
/** The file's normal that a body drawn upright shows the light as `at`. */
const fileOf = ([x, y, z]: Three): Three => [x, -y, z]

test('R1 (#1894) a prop is lit by its file normal as it stands, its vertices alone turned over', { tag: '@nodata' }, () => {
  // exe: dll 0x1000D1DF..0x1000D237 negates the vertices' y and no normal's, so
  // the file's own (x, y, z) is what the light meets, y UP: toward it…
  expect(thing(off(0))).toEqual(WARM)
  // …and away.
  expect(thing(off(180))).toEqual(COOL)
  // So a roof, whose file normal is (0, −1, 0) in y-down, is in the cool shade
  // and the underside of a floor in the warm one.
  expect(thing([0, -1, 0])).toEqual(COOL)
  expect(thing([0, 1, 0])).toEqual(WARM)
})

test('R1 (#1894) a wall is warm toward −x and +z, and turns into the shade with its building', { tag: '@nodata' }, () => {
  // exe: dll 0x10011410 — L is (−0.891, 3.482, 0.891): 112 + 248·0.891 is over
  // the ceiling of 248, so a wall square to the axis is fully lit.
  expect(thing([-1, 0, 0])).toEqual(WARM)
  expect(thing([0, 0, 1])).toEqual(WARM)
  expect(thing([1, 0, 0])).toEqual(COOL)
  expect(thing([0, 0, -1])).toEqual(COOL)
  expect(thing([-1, 0, 0], Math.PI)).toEqual(COOL)
})

test('R1 (#1894) a prop corner with no normal in its file is drawn by what stands there', { tag: '@nodata' }, () => {
  // exe: dll 0x10011600 — no check of the number: none and not a number leave the
  // level at 112, a huge one is cut at 248.
  expect(thing([0, 0, 0])).toEqual(COOL)
  expect(thing([NaN, 0, 0])).toEqual(COOL)
  expect(thing([0, 1e30, 0])).toEqual(WARM)
  expect(thing([0, -1e30, 0])).toEqual(COOL)
})

test('R2 (#1894) a pig is lit from above, by normals half as long as a prop\'s', { tag: '@nodata' }, () => {
  expect(body(fileOf(off(0)))).toEqual(WARM)
  expect(body(fileOf(off(180)))).toEqual(COOL)
  expect(body([0, -1, 0])).toEqual(WARM)
  // exe: dll 0x1002ECB0, 0x100114E0 — at half the length the level reaches 248
  // within 72.8° of the light and not 81.5°: 80° off tells the two apart.
  expect(body(fileOf(off(72)))).toEqual(WARM)
  expect(thing(off(80))).toEqual(WARM)
  const half = body(fileOf(off(80)))
  // 112 + 248·0.5·3.703·cos 80° = 191.7 of 255.
  expect(half).toEqual([202, 187, 167])
})

test('R2 (#1894) the whole body takes the turn of its first normal\'s bone', { tag: '@nodata' }, () => {
  // exe: dll 0x100114E9..0x100114FF — the corners here hang on bone 2 and the
  // first normal names bone 1.
  const up: Three = [0, -1, 0]
  expect(body(up, 2), 'an arm turned over keeps the shade').toEqual(WARM)
  expect(body(up, 1), 'the body turned over loses it').toEqual(COOL)

  // The file says which: the fourth float of NO2's first entry.
  const no2 = new Uint8Array(new Float32Array([0, -1, 0, 11, 0, -1, 0, 3]).buffer)
  expect(parseModel(new Uint8Array(0), no2, new Uint8Array(24)).lightBone).toBe(11)
})

test('R2 (#1894) a hat is lit by its file\'s facing, not by the half turn on its mesh', { tag: '@nodata' }, () => {
  // exe: 0x486340 bakes the half turn into the vertices; dll 0x1000DC37 draws it
  // under the head's whole matrix.
  expect(piece([-1, 0, 0])).toEqual(body([-1, 0, 0]))
  expect(piece([1, 0, 0])).toEqual(COOL)
  expect(piece([0, -1, 0])).toEqual(WARM)
})

test('R3 (#1894) no light of the scene reaches a model, nor a clone of its material', { tag: '@nodata' }, () => {
  // exe: sky/weather-values.md — the map and the mood write nothing of this light.
  const material = textureMaterial({ name: 'wall', width: 1, height: 1, rgba: new Uint8Array(4) }, true)
  const fading = material.clone()
  for (const one of [material, fading]) {
    expect(one).toBeInstanceOf(ObjectMaterial)
    const shader = { ...THREE.ShaderLib.basic } as unknown as Parameters<ObjectMaterial['onBeforeCompile']>[0]
    one.onBeforeCompile(shader, null as unknown as THREE.WebGLRenderer)
    expect(shader.vertexShader).toContain('vObjectLight = ')
    expect(shader.vertexShader, 'a body, by its one bone').toContain('getBoneMatrix(lightBone)')
    expect(shader.fragmentShader).toContain('gl_FragColor.rgb *= vObjectLight')
    expect(shader.fragmentShader).not.toContain('directionalLights')
  }
})
