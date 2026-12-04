// Which way a ROCKET points — the bazooka's, the mortar's shell, the 15
// ROCKET's round, the GUIDED MISSILE: nose first, turned to the way it moved,
// as the exe turns it.
//
// `[exe]` `weapons/fire/projectile-pose.md` (the disasm repo): the draw places
// the model by the body's own 3×3 (0x45E1FA..0x45E246), and a row whose +0x26
// is 1 has that 3×3 rewritten every frame it moves, to `Ry(yaw) · Rz(tilt)`
// of the frame's movement (0x4361F2..0x436297; the angles are
// lib/game/flightFacing.ts). With the model built Y-flipped (0x45E3F5), that
// puts the model's file −y end along the movement — and fixes how the rest of
// it stands round that axis: tilted over from upright, then swung round to
// the heading.
//
// The file −y end is the NOSE of both rockets, measured off the models out of
// the MAP's archive (docs/facts/weapons/projectile-models.md):
// - `WE_BAZZ` (the bazooka's and the mortar's): thirteen vertices, long axis
//   **Y** (−196..191), **one** vertex at the −196 end against **six** at +191
//   — an apex over a hexagonal body;
// - `WE_ROCKT` (15 ROCKET's round and 16 GUIDED MISSILE's): long axis **Y**
//   (−370..372), one vertex on the axis at −370 and three fins at the +Y end
//   (e2e/002/rocket-model.spec.ts).
//
// The exe measures the movement over the frame; a rocket here flies a straight
// step along its velocity (lib/game/bullets.ts, lib/game/guided.ts,
// lib/game/lobs.ts), so the velocity is that movement's direction.
//
// Game space (Y-down), under the battle's converted root. The exe's world is
// the same with y negated, so its `Ry(a) · Rz(b)` is `Ry(a) · Rz(−b)` here.

import type * as THREE from 'three'
import { Vector3 } from 'three'
import { facingRadians, flightFacing } from '../../../lib/game/flightFacing'

/** Where a rocket model's nose points, in its own model space (game space,
 * y down: the file's −y end). */
export const NOSE_AXIS = new Vector3(0, -1, 0)

/** Turn `mesh` as the exe turns a body that moved by (vx, vy, vz). One that
 * did not move keeps the pose it had (0x4361DF). */
export const noseAlong = (mesh: THREE.Object3D, vx: number, vy: number, vz: number): void => {
  const facing = flightFacing(vx, vy, vz)
  if (facing === null) return
  mesh.rotation.set(0, facingRadians(facing.yaw), -facingRadians(facing.tilt), 'YZX')
}
