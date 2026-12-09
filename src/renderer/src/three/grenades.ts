// Grenades, DRAWN — the weapon's own model on each one, and the smoke behind
// it.
//
// Where they are, what they bounce off and what a blast catches is the
// engine's (`lib/game/lobs.ts`); this file owns meshes. It used to own the
// flight as well, which meant a grenade could not be thrown anywhere a scene
// graph was not.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { LobShot } from '../../../lib/game/snapshot'
import { LOB_STEP } from '../../../lib/game/lobs'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { Point } from '../../../lib/game/pose'
import { WEAPON_TABLE, weaponModelName } from '../../../lib/game/weapons'
import { projectileModel } from '../../../lib/game/ammo'
import { isLobbed, isPlanted, lobOf } from '../../../lib/game/grenade'
import { drawsNothing } from '../../../lib/game/droplet'
import { createLobArt } from './lobArt'
import { NOSE_AXIS } from './noseAlong'
import { poseLob } from './lobPose'
import { createFuseFlames } from './fuse'
import { createDropletFlames } from './dropletFlames'
import type { DrawnFlame } from './dropletFlames'
import { FlameCue, flameCue } from '../../../lib/game/dropletFlame'
import { createLobTrails } from './lobTrail'
import { createRocketTrails } from './rocketTrail'
import { HUNG_TRAIL_KINDS, TRAILLESS_KINDS } from '../../../lib/game/rocketTrail'
import { fromExeY } from '../../../lib/game/terrain'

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

/** A PLANTED charge as it was last drawn — which is a thing about the mesh and
 * not about the rules, so this is the only place it can be asked. */
export interface DrawnCharge {
  /** Where its FUSE points, a unit vector in game space: (0, −1, 0) is straight
   * up, since up is −Y. */
  fuse: Point
  /** The world y of its LOWEST corner — what has to be the ground under it. */
  base: number
}

/** A lob's mesh as it was last drawn: the model's name, off the node itself,
 * where the node stands, where its model −y (a rocket's nose,
 * three/noseAlong.ts) and its own +x point, all in the root's game space, and
 * the extent of its geometry in MODEL units — which tells two models of one
 * name apart, as the map's `WE_ROLL` and the hand's are (lib/game/ammo.ts). */
export interface DrawnLob {
  name: string
  at: Point
  nose: Point
  side: Point
  box: { min: Point; max: Point }
}

export interface GrenadeArt {
  /** Show exactly these, and lay their smoke. Once a frame. */
  /** `where` is where to DRAW one — between the last two steps
   * (three/tween.ts); the lob's own x/y/z is where the rules have it. */
  draw(live: readonly LobShot[], delta: number, where: (shot: LobShot) => Point): void
  /** How every planted charge is standing, as of the last frame — a spec cannot
   * look at it, and "standing" is not something the engine's list knows. */
  charges(): DrawnCharge[]
  /** How many puffs the trails have up (lib/game/trail.ts). */
  trail(): number
  /** …and how many fuses are alight: one per planted charge with its flame up
   * (three/fuse.ts). */
  burning(): number
  /** Where each of those flames sits, in the root's game space: the fuse tip
   * (`tipOf`). What a spec aims at to look at the canvas beside it. */
  tips(): Point[]
  /** Every particle of the fire-rain droplets' flames as last laid out
   * (three/dropletFlames.ts): all a droplet is on screen. */
  dropletFlames(): readonly DrawnFlame[]
  /** Lay those flames out as they are, or as if none were up, until the next
   * `draw` — a paint check's with and without over one frozen frame. */
  paintDropletFlames(live: boolean): void
  /** Every lob's mesh on the scene — what a spec reads to know WHICH model is
   * drawn, since the engine's list only knows the skill. */
  drawn(): DrawnLob[]
  /** Take every lob's mesh off the picture, or put it back, until the next
   * `draw` — a paint check's with and without over one frozen frame. */
  show(visible: boolean): void
  clear(): void
  dispose(): void
}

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

/** Scratch, reused: posing a mesh must not allocate once a frame. */
const posed = new THREE.Box3()
const pose = new THREE.Matrix4()
/** The model's fuse axis, before the pose turns it into a world direction. */
const FUSE_AXIS = new THREE.Vector3(-1, 0, 0)
const facing = new THREE.Vector3()
/** …and the model's own +x, read back off a drawn lob with its −y (`drawn`). */
const SIDE_AXIS = new THREE.Vector3(1, 0, 0)
const nose = new THREE.Vector3()
const side = new THREE.Vector3()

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
 * **WHERE THE FUSE TIP IS**, as an offset from the mesh's own origin — the
 * posed box's HIGHEST point, which in Y-down is its least y.
 *
 * Play: "искры идут из фитиля а не из самого динамита." They were: the sparks
 * were laid `FUSE_LIFT` (0x3C, the exe's own offset) above the projectile's
 * ORIGIN, and the origin is where the bundle sits on the ground. Sixty units up
 * from there is the middle of the sticks. Standing, the model's highest point
 * IS the black stub the fuse is (`STAND` above measures the same model the
 * other way), so the art answers this rather than a number.
 */
const tipOf = (mesh: THREE.Mesh): number => posedBox(mesh)?.min.y ?? 0

/**
 * **Every model a lob flies as out of the HAND's archive** — each lobbed skill
 * with no projectile model of its own wired yet (lib/game/ammo.ts), TNT's
 * `WE_TNT` among them — asked for the moment the art is made.
 *
 * The exe's model builder 0x45E3A0 stores a projectile's model at `[obj+0x58]`
 * (0x45E412) and the frame's draw shows it with no other test, so a charge is
 * drawn from the frame it appears (`weapons/laid-mine-draw.md`). Asked for on the first draw instead, the load
 * went over IPC while that frame drew nothing, and on a busy machine nothing
 * for a good while after (#481). The map's models need none of this: they come
 * with the map (`SPAWNED_MODELS`).
 */
const HELD_LOB_MODELS = [
  ...new Set(
    [...WEAPON_TABLE.keys()]
      .filter((skill) => isLobbed(skill) && projectileModel(skill) === null)
      .flatMap((skill) => weaponModelName(skill) ?? [])
  )
]

export function createGrenadeArt(
  root: THREE.Object3D,
  /** A fresh mesh of one of the MAP's models by name — where the engine's own
   * spawned art lives (lib/game/ammo.ts). The bazooka's rocket is `WE_BAZZ` and
   * it is not in `Chars/WEAPONS.MAD` at all, so without this a fired rocket had
   * nothing to be drawn as. */
  spawn?: (name: string) => THREE.Mesh | null
): GrenadeArt {
  /** The mesh drawn for each live grenade, by its index — null while the model
   * is still loading, which is the one state that draws nothing at all. */
  const meshes: (THREE.Mesh | null)[] = []
  const art = createLobArt()
  for (const name of HELD_LOB_MODELS) art.want(name)
  /** How the planted ones came out this frame — rebuilt every draw, since the
   * meshes are a pool and there is nothing to keep. */
  const standing: DrawnCharge[] = []
  /** The smoke behind each one. The engine hangs it off the projectile in the
   * CONSTRUCTOR — a parented effect of id 0x15 — so it is born with the grenade
   * and dies a few frames after it (lib/game/trail.ts). */
  const trails = createLobTrails(root)
  /** …and a contact round's, the rocket's effect 0x14 the projectile update
   * hangs on it (lib/game/rocketTrail.ts). */
  const rockets = createRocketTrails(root)
  /** A planted charge's fuse, which burns rather than trails (lib/game/fuse.ts). */
  const flames = createFuseFlames(root)
  /** …and a fire-rain droplet's flame, effect 0x23, which is all of it that is
   * drawn (lib/game/dropletFlame.ts). */
  const droplets = createDropletFlames(root)
  /** Where each fuse tip came out this frame, so the flame stands off the MESH's
   * own origin rather than off the lob's ground point — the lift is counted once. */
  const alight = new Map<number, { x: number; y: number; z: number }>()

  /** A fresh mesh of what flies for this skill. A projectile model the name
   * table gives comes off the MAP's archive and nowhere else, as the engine's
   * model builder takes it (0x45E3A0 → 0x4A6D00, lib/game/ammo.ts): a map
   * without it draws nothing, never the hand's copy of the same name. A skill
   * with none read yet still flies as what was in the hand, out of the weapon
   * archive — and the map's if that has never heard of the name: `take` caches
   * its miss, so this asks WEAPONS.MAD once and the map after. */
  const flying = (skill: number | null): THREE.Mesh | null => {
    const own = projectileModel(skill)
    if (own !== null) return spawn?.(own) ?? null
    const held = weaponModelName(skill)
    if (!held) return null
    return art.take(held) ?? spawn?.(held) ?? null
  }

  /** The mesh for the i-th live grenade, made on demand. Null until its model
   * has arrived. */
  const meshAt = (i: number, skill: number | null): THREE.Mesh | null => {
    while (meshes.length <= i) meshes.push(null)
    if (meshes[i]) return meshes[i]
    const mesh = flying(skill)
    if (!mesh) return null
    mesh.scale.setScalar(MODEL_SCALE)
    root.add(mesh)
    meshes[i] = mesh
    return mesh
  }

  /** Take every mesh off the scene — the list is index-aligned with the live
   * one, so anything going away shifts the rest. */
  const clearMeshes = (): void => {
    for (const mesh of meshes) if (mesh) art.release(mesh)
    meshes.length = 0
  }

  return {
    draw(live, delta, where) {
      // Index-aligned with the engine's list, and a splice shifts everything
      // after it, so the simplest correct thing is to rebuild rather than track
      // identities: there is never more than a handful in the air.
      if (meshes.length > live.length) clearMeshes()
      standing.length = 0
      alight.clear()
      for (let i = 0; i < live.length; i++) {
        const shot = live[i]
        // What FLIES is not always what was in the hand — a bazooka's rocket is
        // `WE_BAZZ` and the launcher stays with the pig (lib/game/ammo.ts).
        const mesh = meshAt(i, shot.skill)
        if (!mesh) continue
        mesh.visible = true
        const at = where(shot)
        // How it SITS in the air: in the pose it was born in, and nose first
        // along its movement for a row with +0x26 set — the rockets and shells,
        // not the grenades (three/lobPose.ts;
        // `weapons/fire/projectile-pose.md`). A laid charge wears the layer's
        // yaw while it drops and none once it has come down, so it lies turned
        // the same way on the map whoever laid it (lib/game/projectilePose.ts,
        // `lobPose`) — and stands on its end in that pose (`STAND`).
        poseLob(mesh, shot)
        if (isPlanted(shot.skill)) mesh.rotation.z = STAND
        // …and the lift comes after the pose, because it is measured FROM it.
        // Y-DOWN, so lifting is subtracting.
        const lift = liftOf(mesh, shot.skill) * MODEL_SCALE
        mesh.position.set(at.x, at.y - lift, at.z)
        if (isPlanted(shot.skill)) {
          facing.copy(FUSE_AXIS).applyEuler(mesh.rotation)
          standing.push({
            fuse: { x: facing.x, y: facing.y, z: facing.z },
            base: mesh.position.y + lift
          })
          // …and its flame stands on the FUSE TIP rather than on the bundle —
          // the exe hangs effect 0x1D on the projectile with an offset of 0x3C
          // (`FUSE_LIFT`), which is measured from the charge's own base and
          // lands in the middle of the sticks. Play saw that and it is the art
          // that answers it (`tipOf`).
          alight.set(shot.id, {
            x: mesh.position.x,
            y: mesh.position.y + tipOf(mesh) * MODEL_SCALE,
            z: mesh.position.z
          })
        }
        // Nothing special for a SINKING one: the water sheet is see-through, so
        // it is simply visible under it (three/terrain.ts, `WATER_ALPHA`).
      }
      // The trail follows what is still up; anything gone stops laying and its
      // last few fade out on their own. Keyed by the lob itself, and laid at the
      // point being DRAWN or the puffs would come off a stepping position. A
      // planted charge has its flame instead, off the tip worked out above —
      // which is why this is the end of the frame and not the top of it.
      for (const shot of live) {
        if (isPlanted(shot.skill)) continue
        // …and a contact round — the bazooka's kind 10 among them — lays the
        // rocket's, effect 0x14 (0x43676D; lib/game/rocketTrail.ts), unless
        // its kind lays none at all, the GAS SHELL's (`TRAILLESS_KINDS`). The
        // MINE SHELL's children lay the rocket's too, hung on them by the
        // shell (`HUNG_TRAIL_KINDS`).
        // A fire-rain DROPLET lays none: the arm that makes it hangs its flame
        // and nothing else (lib/game/droplet.ts, `drawsNothing`), on its centre
        // as it is drawn — until water douses it, which finishes the flame at
        // once (lib/game/dropletFlame.ts, `flameCue`).
        const cue = flameCue(shot)
        if (cue === FlameCue.Burns) droplets.follow(shot.id, where(shot))
        else if (cue === FlameCue.Doused) droplets.douse(shot.id)
        const row = lobOf(shot.skill)
        if (row !== null && drawsNothing(row.kind)) continue
        if (row !== null && HUNG_TRAIL_KINDS.has(row.kind)) rockets.follow(shot.id, where(shot))
        else if (row === null || !row.contact) trails.follow(shot.id, where(shot))
        else if (!TRAILLESS_KINDS.has(row.kind)) rockets.follow(shot.id, where(shot))
      }
      trails.update(delta)
      rockets.update(delta)
      for (const [id, tip] of alight) flames.follow(id, tip)
      flames.update(delta)
      droplets.update(delta)
    },
    charges: () => standing,
    trail: () => trails.live() + rockets.live(),
    burning: () => flames.burning(),
    tips: () => [...alight.values()],
    dropletFlames: () => droplets.drawn(),
    paintDropletFlames: (live) => droplets.paint(live),
    drawn: () =>
      meshes.flatMap((mesh) => {
        if (!mesh) return []
        // Shared geometry, so it is measured once and kept.
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
        const extent = mesh.geometry.boundingBox
        if (!extent) return []
        nose.copy(NOSE_AXIS).applyQuaternion(mesh.quaternion)
        side.copy(SIDE_AXIS).applyQuaternion(mesh.quaternion)
        const { min, max } = extent
        return [
          {
            name: mesh.name,
            at: { x: mesh.position.x, y: mesh.position.y, z: mesh.position.z },
            nose: { x: nose.x, y: nose.y, z: nose.z },
            side: { x: side.x, y: side.y, z: side.z },
            box: { min: { x: min.x, y: min.y, z: min.z }, max: { x: max.x, y: max.y, z: max.z } }
          }
        ]
      }),
    show(visible) {
      for (const mesh of meshes) if (mesh) mesh.visible = visible
    },
    clear() {
      trails.clear()
      rockets.clear()
      flames.clear()
      droplets.clear()
      clearMeshes()
    },
    dispose() {
      trails.dispose()
      rockets.dispose()
      flames.dispose()
      droplets.dispose()
      clearMeshes()
      art.dispose()
    }
  }
}
