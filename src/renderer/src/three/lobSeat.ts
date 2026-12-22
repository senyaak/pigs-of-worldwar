// How a lob's MESH sits where it is drawn: turned to the pose the engine
// gives it (three/lobPose.ts), its origin on the body's centre; a planted
// charge lifted so it rests ON the ground instead, and one drawn with the
// hand's model stood on its end.
//
// Which mesh, and everything around it — the trail, the fuse's flame — is
// three/grenades.ts; this is the one mesh at one point.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { LobShot } from '../../../lib/game/snapshot'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { Point } from '../../../lib/game/pose'
import { isPlanted, lobOf } from '../../../lib/game/grenade'
import { bodyCentre } from '../../../lib/game/shellShove'
import { projectileModel } from '../../../lib/game/ammo'
import { poseLob } from './lobPose'

/**
 * Where a lob of `skill` whose place is drawn at `at` has its body's centre:
 * the point its model, its smoke and a droplet's flame are all put on.
 *
 * `[exe]` `weapons/fire/grenade-centre.md` § The draw: 0x45E110 puts a
 * projectile's model at its body's position with nothing added
 * (0x45E20E..0x45E21C), and the trail hangs on the projectile at no offset
 * (`weapons/fire/grenade-trail-and-friction.md`, 0x4324AC). A grenade's is 63
 * over the place the rules keep (lib/game/lobFlight.ts), so one lying on flat
 * ground hangs with its underside 35 up: that is the original's, not a gap.
 */
export function lobDrawnAt(skill: number, at: Point): Point {
  const row = lobOf(skill)
  if (row === null) {
    console.warn(`lobSeat: a lob of skill ${skill} has no row`)
    return at
  }
  return bodyCentre(at, row.kind)
}

/**
 * **A planted charge drawn with the HAND's model stands, fuse up.** Play: "тнт
 * лежит боком на земле — должна стоять фитилём вверх."
 *
 * Only one with no projectile model of its own wears it — 38 SUPER TNT's
 * `WE_BANG` out of `Chars/WEAPONS.MAD` today. TNT is drawn with the map's
 * `WE_TNT2` (lib/game/ammo.ts), which the exe draws as it lies, turned by
 * nothing but the engine's pose (`weapons/laid-mine-draw.md`, 0x45E3A0;
 * `weapons/fire/projectile-pose.md`, 0x45E1FA..0x45E246).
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

/** Scratch, reused: posing a mesh must not allocate once a frame. */
const posed = new THREE.Box3()
const pose = new THREE.Matrix4()

/**
 * How far to lift a PLANTED charge's mesh so it sits ON the ground rather than
 * half in it: **the lowest point of the model AS POSED**.
 *
 * Asked of the rotation the mesh is actually wearing, so the lift cannot drift
 * from the pose: the hand's `WE_TNT` stood on its end reached down to the far
 * end of its bundle (model x 77), the map's `WE_TNT2` as it lies to its model
 * y 143 (docs/facts/weapons/projectile-models.md).
 */
const plantedLift = (mesh: THREE.Mesh): number => {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
  const box = mesh.geometry.boundingBox
  if (!box) {
    console.warn(`lobSeat: ${mesh.name} has no extent to stand on the ground by`)
    return 0
  }
  // Y-DOWN: the LOWEST corner is the greatest y, and that is what has to come
  // off the ground.
  return posed.copy(box).applyMatrix4(pose.makeRotationFromEuler(mesh.rotation)).max.y
}

/** Whether this skill's charge is stood on its end (`STAND`): planted, and
 * with no projectile model of its own to be drawn with as it lies. */
const standsOnEnd = (skill: number): boolean => isPlanted(skill) && projectileModel(skill) === null

/**
 * Turn `mesh` to the pose `shot` wears this frame and put it where it goes,
 * `at` being its place as it is drawn: on its centre (`lobDrawnAt`), or for a
 * planted charge on the ground at `at`. Answers how far a planted one was
 * lifted, in the root's game units — what its lowest corner is under its
 * mesh's origin — and 0 for the rest.
 */
export function seatLob(mesh: THREE.Mesh, shot: LobShot, at: Point): number {
  // How it SITS in the air: in the pose it was born in, and nose first
  // along its movement for a row with +0x26 set — every lob but the
  // grenades, mines and charges (three/lobPose.ts;
  // `weapons/fire/projectile-pose.md`). A laid charge wears the layer's
  // yaw while it drops and none once it has come down, so it lies turned
  // the same way on the map whoever laid it (lib/game/projectilePose.ts,
  // `lobPose`). One drawn with the hand's model stands on its end in that
  // pose (`STAND`); one with its own projectile model is drawn as it lies.
  poseLob(mesh, shot)
  if (standsOnEnd(shot.skill)) mesh.rotation.z = STAND
  if (!isPlanted(shot.skill)) {
    const centre = lobDrawnAt(shot.skill, at)
    mesh.position.set(centre.x, centre.y, centre.z)
    return 0
  }
  // …and the lift comes after the pose, because it is measured FROM it.
  // Y-down, so lifting is subtracting.
  const lift = plantedLift(mesh) * MODEL_SCALE
  mesh.position.set(at.x, at.y - lift, at.z)
  return lift
}
