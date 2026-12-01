// Which way a ROCKET points — the bazooka's, the 15 ROCKET's round, the GUIDED
// MISSILE: its nose along its flight.
//
// Nothing has been read about how the exe poses a projectile's mesh — the
// constructor hands the body a yaw and a pitch and the drawing half is not
// decoded — so the pose is the remake's, and it rests on each model's own
// geometry, measured rather than guessed.
//
// **The nose is model −Y.** Play: "прожектайл кривой при выстреле базуки",
// twice. The old pose was a yaw and a pitch that assumed the nose ran along
// +Z, a guess and a wrong one.
// - `WE_BAZZ` (the bazooka's and the mortar's), out of the MAP's archive:
//   thirteen vertices, long axis **Y** (−196..191), with **one** vertex at the
//   −196 end against **six** at +191 — an apex over a hexagonal body. A single
//   vertex at one end of a rocket is the nose.
// - `WE_ROCKT` (15 ROCKET's round and 16 GUIDED MISSILE's), the map's too:
//   long axis **Y** (−370..372), one vertex on the axis at −370 and three fins
//   at the +Y end (docs/facts/weapons/projectile-models.md, measured by
//   e2e/002/rocket-model.spec.ts).
//
// Turning that onto the velocity is the whole pose, and it is right for a ball
// as well: `WE_GRE2` is symmetric about every axis, so spinning it costs
// nothing.
//
// Game space (Y-down): the mesh hangs under the battle's converted root.

import type * as THREE from 'three'
import { Vector3 } from 'three'

/** Where a rocket model's nose points, in its own model space. */
export const NOSE_AXIS = new Vector3(0, -1, 0)

/** Scratch, reused: posing a mesh must not allocate once a frame. */
const heading = new Vector3()

/** Turn `mesh` so its nose points along (vx, vy, vz). A standing one — no
 * velocity to point along — keeps the pose it had. */
export const noseAlong = (mesh: THREE.Object3D, vx: number, vy: number, vz: number): void => {
  heading.set(vx, vy, vz)
  if (heading.lengthSq() > 1e-6) mesh.quaternion.setFromUnitVectors(NOSE_AXIS, heading.normalize())
}
