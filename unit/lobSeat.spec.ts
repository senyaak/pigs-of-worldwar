// PHASE 002 (domain) — how a laid TNT's mesh SITS: the map's `WE_TNT2` drawn
// as it lies, turned by nothing but the engine's pose (#759). Pure, no
// Electron: the seat over a bare mesh.
//
// exe: weapons/laid-mine-draw.md — the model builder 0x45E3A0 builds a
// projectile's model by its own id, TNT's 441 `WE_TNT2` (objects/name-table.md),
// and the draw shows it with no other test (0x45E110).
// exe: weapons/fire/projectile-pose.md — the draw places the model at its
// body's position and by its body's 3×3 (0x45E1FA..0x45E246); the
// constructor sets that to the aim's pitch and yaw (0x432371), a laid
// charge's pitch is 0 (0x47B3F3), and its landing turns it back to none
// (weapons/laid-charge-rest.md § It stops dead, 0x437FBD).

import { test, expect } from '@playwright/test'
import { BufferGeometry, Float32BufferAttribute, Mesh, Quaternion } from 'three'

import type { LobShot } from '../src/lib/game/snapshot'
import { facingRadians } from '../src/lib/game/flightFacing'
import { seatLob } from '../src/renderer/src/three/lobSeat'

const TNT = 37

/** A mesh with `WE_TNT2`'s extent in CAMP.MAD: x −42..40, y −154..143,
 * z −50..50 (measured, docs/facts/weapons/projectile-models.md). */
const tnt2 = (): Mesh => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([-42, -154, -50, 40, 143, 50], 3))
  const mesh = new Mesh(geometry)
  mesh.name = 'WE_TNT2'
  return mesh
}

/** A laid TNT at the origin wearing `pose`. */
const laid = (pose: LobShot['pose']): LobShot => ({
  id: 1,
  skill: TNT,
  fuse: 5,
  x: 0,
  y: 0,
  z: 0,
  vx: 0,
  vy: 0,
  vz: 0,
  sinking: false,
  alpha: 0xff,
  pose
})

test('R1: a laid TNT that has come down is drawn as it lies, unturned', { tag: '@nodata' }, () => {
  const mesh = tnt2()
  // exe: weapons/laid-charge-rest.md, 0x437FBD — the landing hands slot +0x48
  // (0, 0, 0), so the charge's 3×3 is none (lib/game/projectilePose.ts,
  // `lobPose`), and the draw turns the model by that 3×3 alone
  // (weapons/fire/projectile-pose.md, 0x45E1FA..0x45E246): no stand on its end.
  seatLob(mesh, laid({ pitch: 0, yaw: 0 }), { x: 0, y: 0, z: 0 })
  expect(mesh.quaternion.angleTo(new Quaternion()), 'the charge wears a turn').toBeCloseTo(0, 6)
})

test('R1: a laid TNT dropping wears the layer\'s yaw and nothing else', { tag: '@nodata' }, () => {
  const mesh = tnt2()
  // exe: weapons/fire/projectile-pose.md, 0x432371 — born in `Rx(pitch) · Ry(yaw)`
  // of its aim; weapons/laid-charge-rest.md, 0x47B3F3 — a laid charge's pitch
  // is 0. 1024 is a quarter turn.
  seatLob(mesh, laid({ pitch: 0, yaw: 1024 }), { x: 0, y: 0, z: 0 })
  expect(mesh.rotation.x, 'tipped forward').toBeCloseTo(0, 6)
  expect(mesh.rotation.y, 'the layer\'s yaw').toBeCloseTo(facingRadians(1024), 6)
  expect(mesh.rotation.z, 'stood on its end').toBeCloseTo(0, 6)
})
