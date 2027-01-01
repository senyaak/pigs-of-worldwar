// PHASE 002 (domain) — THE CANOPY A DRUM LEAVES BEHIND, read off the scene (#1653): one
// that goes up by its own fuse on the way down leaves its canopy hanging where it was, and
// the next drop wears a new one. Pure, no window: the art over props of one made-up model.
//
// `[exe]` 0x46515A, 0x46516D: the fuse's end goes to the blast 0x465200 and the reset
// 0x464680, and neither tells the canopy to finish; 0x46611C: the next release writes its
// own over the pointer (`objects/vehicle-touch.md` § Gone, or back in the score game).
// When a drum does this is unit/deathMatchPickups.spec.ts.

import { expect, test } from '@playwright/test'
import * as THREE from 'three'

import type { Model } from '../src/lib/formats/model'
import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import { aboutY } from '../src/lib/game/quaternion'
import { MODEL_SCALE } from '../src/lib/game/scale'
import { createAirDropArt } from '../src/renderer/src/three/airDrop'
import { buildMapProps } from '../src/renderer/src/three/props'

const DRUM = 4
/** A model of no faces: what is asked is where it hangs. */
const EMPTY: Model = {
  positions: new Float32Array(),
  normals: new Float32Array(),
  uvs: new Float32Array(),
  boneIndices: new Int16Array(),
  lightBone: 0,
  groups: [],
  triangleCount: 0,
  sourceTriangles: 0,
  sourceQuads: 0,
  vertexCount: 0
}

const scene = () => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[3] = DRUM
  const props = buildMapProps([objectFromFields('DRUM', fields)], [{ name: 'DRUM', model: EMPTY, textures: [], boards: [] }])
  const art = createAirDropArt(props, { model: EMPTY, textures: [] })
  /** Every canopy a frame would draw, where it is. */
  const canopies = (): { y: number; turn: number[]; scale: number }[] => {
    const seen: ReturnType<typeof canopies> = []
    props.group.updateMatrixWorld(true)
    props.group.traverseVisible((one) => {
      if (one.name !== 'WE_PARA') return
      const [at, turn, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()]
      one.matrixWorld.decompose(at, turn, scale)
      seen.push({ y: at.y, turn: turn.toArray(), scale: scale.x })
    })
    return seen
  }
  return { props, art, canopies }
}

test('R3 the canopy of a drum its own fuse blew up hangs on, and the next drop has one of its own', { tag: '@nodata' }, () => {
  const { props, art, canopies } = scene()
  props.pose(DRUM, { x: 100, y: -192, z: 50, turn: aboutY(0.7) })
  art.open(DRUM)
  props.raise(DRUM, -2300)
  const [worn] = canopies()
  expect(worn.y).toBeCloseTo(-2300, 6)

  // Up it goes, out of sight and back to its wait.
  art.leave(DRUM, { x: 100, y: -2310, z: 50 })
  props.show(DRUM, false)
  props.pose(DRUM, { x: 0, y: -192, z: 0, turn: aboutY(0) })
  const [left, ...others] = canopies()
  expect(others).toEqual([])
  expect(left.y).toBeCloseTo(-2310, 6)
  expect(left.scale).toBeCloseTo(MODEL_SCALE, 6)
  for (const [k, part] of left.turn.entries()) expect(part).toBeCloseTo(worn.turn[k], 6)

  art.open(DRUM)
  props.raise(DRUM, -2752)
  expect(canopies().map(({ y }) => Math.round(y)).sort()).toEqual([-2310, -2752])
  art.cut(DRUM)
  art.land(DRUM)
  expect(canopies()).toEqual([left])

  art.dispose()
  expect(canopies()).toEqual([])
})
