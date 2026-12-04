// Which way a LOB's model is turned in the air — the pose it was born in, and
// for a row that turns, nose first along its movement.
//
// `[exe]` `weapons/fire/projectile-pose.md` (the disasm repo): the draw places
// the model by the body's own 3×3 (0x45E1FA..0x45E246); the constructor sets
// that to `Rx(pitch) · Ry(yaw)` of the aim (0x432371), and a row whose +0x26
// is 1 has it turned to each frame's movement after that
// (0x4361F2..0x436297; three/noseAlong.ts). Which rows, and the angles, are
// lib/game/projectilePose.ts.
//
// The model is built Y-flipped (0x45E3F5) and the exe's world is the game
// space with y negated, so a model point the exe sends to `M · v` lands here at
// `S · M · S · v`, S negating y. `S · Rx(a) · S` is `Rx(−a)` and `S · Ry(a) · S`
// is `Ry(a)`: the birth pose here is `Rx(−pitch) · Ry(yaw)` — three's Euler
// order 'XYZ'.
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { LobShot } from '../../../lib/game/snapshot'
import type { BirthPose } from '../../../lib/game/projectilePose'
import { turnsToFlight } from '../../../lib/game/projectilePose'
import { facingRadians } from '../../../lib/game/flightFacing'
import { lobOf } from '../../../lib/game/grenade'
import { noseAlong } from './noseAlong'

/** Turn `mesh` to the pose the constructor gives a projectile (0x432371). */
export const wearBirthPose = (mesh: THREE.Object3D, pose: BirthPose): void => {
  mesh.rotation.set(-facingRadians(pose.pitch), facingRadians(pose.yaw), 0, 'XYZ')
}

/**
 * Pose a lob's mesh as the exe has it this frame: born in its aim's pose, and
 * — for a row whose +0x26 is 1, every lob but the grenades, mines and charges
 * (lib/game/projectilePose.ts) — turned nose first along its movement whenever it moves. Both are written
 * every frame: the meshes are a pool, and a slot may have worn another pose
 * last frame.
 */
export const poseLob = (mesh: THREE.Object3D, shot: LobShot): void => {
  wearBirthPose(mesh, shot.pose)
  const row = lobOf(shot.skill)
  if (row === null) {
    console.warn(`lobPose: a lob of skill ${shot.skill} has no row`)
    return
  }
  if (turnsToFlight(row.kind)) noseAlong(mesh, shot.vx, shot.vy, shot.vz)
}
