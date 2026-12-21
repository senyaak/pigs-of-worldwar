// How a lob's MESH sits where it is drawn: turned to the pose the engine
// gives it (three/lobPose.ts), a planted charge stood on its end, and lifted
// so it rests ON the ground rather than half in it.
//
// Which mesh, and everything around it — the trail, the fuse's flame — is
// three/grenades.ts; this is the one mesh at one point.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { LobShot } from '../../../lib/game/snapshot'
import { LOB_STEP } from '../../../lib/game/lobs'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { Point } from '../../../lib/game/pose'
import { isPlanted } from '../../../lib/game/grenade'
import { poseLob } from './lobPose'

/**
 * How far the MESH is lifted off the point that bounces.
 *
 * The point is the projectile's centre and the model hangs around it, so a
 * grenade resting exactly on the ground is half buried — and on a slope its
 * downhill half is under the surface, which is what play saw ("проваливается
 * под текстуры где наклон"). Lifting by the body's own radius puts it ON the
 * ground instead of in it. In MODEL units, like the mesh's scale.
 */
const MESH_LIFT = LOB_STEP

/**
 * **A planted charge STANDS, fuse up.** Play: "тнт лежит боком на земле — должна
 * стоять фитилём вверх."
 *
 * Which way is up for it is the MODEL'S own fact, measured out of
 * `Chars/WEAPONS.MAD` rather than guessed: `WE_TNT` is 40 vertices in two boxes,
 * the bundle from x −64..77 (its two end caps are flat planes of their own,
 * textures AMMO002 and AMMO003) and a thinner stub from x −148..−64 carrying
 * AMMO001. The bundle's texture corners average rgb 181,82,0 — orange sticks —
 * and the stub's average **0,0,0**. A black stub out of the end of a bundle of
 * dynamite is the fuse, so the fuse points along model **−X**, and the whole
 * thing is authored lying down because a hand is what holds it.
 *
 * Game space is Y-DOWN, so up is −Y: turning +π/2 about Z takes model −X to
 * world −Y. The engine's pose (lib/game/projectilePose.ts, `lobPose`) is put on
 * first, and in three's 'XYZ' order this turn is the model's own, under it: the
 * pose only spins it about the vertical, which is why both can stand.
 */
const STAND = Math.PI / 2

/** The model's fuse axis, before the pose turns it into a world direction. */
const FUSE_AXIS = new THREE.Vector3(-1, 0, 0)

/** Scratch, reused: posing a mesh must not allocate once a frame. */
const posed = new THREE.Box3()
const pose = new THREE.Matrix4()
const facing = new THREE.Vector3()

/**
 * How far to lift THIS mesh so it sits ON the ground rather than half in it — a
 * grenade's own radius for the things that are in the air most of the time, and
 * for a planted charge **the lowest point of the model AS POSED**.
 *
 * Asked of the rotation the mesh is actually wearing, so the lift cannot drift
 * from the pose: standing, the TNT's deepest point is the far end of the bundle
 * (model x 77) rather than the 32 its half-height gave it lying down, which is
 * why the same bundle that used to sink is now on its end and on the ground.
 */
const posedBox = (mesh: THREE.Mesh): THREE.Box3 | null => {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  const box = mesh.geometry.boundingBox
  if (!box) return null
  return posed.copy(box).applyMatrix4(pose.makeRotationFromEuler(mesh.rotation))
}

const liftOf = (mesh: THREE.Mesh, skill: number): number => {
  if (!isPlanted(skill)) return MESH_LIFT
  // Y-DOWN: the LOWEST corner is the greatest y, and that is what has to come
  // off the ground.
  return posedBox(mesh)?.max.y ?? MESH_LIFT
}

/**
 * Turn `mesh` to the pose `shot` wears this frame and stand it at `at`, the
 * point being drawn. Answers how far it was lifted, in the root's game units:
 * what a planted charge's lowest corner is over its mesh's origin.
 */
export function seatLob(mesh: THREE.Mesh, shot: LobShot, at: Point): number {
  // How it SITS in the air: in the pose it was born in, and nose first
  // along its movement for a row with +0x26 set — every lob but the
  // grenades, mines and charges (three/lobPose.ts;
  // `weapons/fire/projectile-pose.md`). A laid charge wears the layer's
  // yaw while it drops and none once it has come down, so it lies turned
  // the same way on the map whoever laid it (lib/game/projectilePose.ts,
  // `lobPose`) — and stands on its end in that pose (`STAND`).
  poseLob(mesh, shot)
  if (isPlanted(shot.skill)) mesh.rotation.z = STAND
  // …and the lift comes after the pose, because it is measured FROM it.
  // Y-down, so lifting is subtracting.
  const lift = liftOf(mesh, shot.skill) * MODEL_SCALE
  mesh.position.set(at.x, at.y - lift, at.z)
  return lift
}

/** Where a seated charge's FUSE points, a unit vector in game space. */
export function fuseOf(mesh: THREE.Mesh): Point {
  facing.copy(FUSE_AXIS).applyEuler(mesh.rotation)
  return { x: facing.x, y: facing.y, z: facing.z }
}
