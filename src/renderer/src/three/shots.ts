// Bullets, DRAWN.
//
// Where they are and what they hit is the engine's (`lib/game/bullets.ts`);
// this file owns a pool of spheres and nothing else. It used to own the flight
// too, which meant a shot could not be resolved anywhere a scene graph was not.
//
// A round with a model of its own — the 15 ROCKET's `WE_ROCKT` — gets no
// sphere here, only its smoke (three/rocketArt.ts).
//
// The smoke is the trail effect each round's kind carries
// (lib/game/trailMap.ts): the guns' and darts' 0x15, the shotguns' 0x16, the
// ROCKET's 0x14 hung 200 behind it, the flame throwers' 0x1B its line ahead
// of the flame (lib/game/flameTrail.ts), which takes the round's velocity.
//
// The bullet has a real body: `0x4a8ed5` is the only place a projectile's size
// is decided and it reads the KIND — 35 model units for every gun but the
// pistol's 100 — so this is a sized sphere rather than a streak. The colour is
// the remake's: the factory takes it out of the palette at 0x4de9d0 and that
// has not been read.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { bulletSize, projectileOf } from '../../../lib/game/projectile'
import type { FlightShot } from '../../../lib/game/snapshot'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { Point } from '../../../lib/game/pose'
import { projectileModel } from '../../../lib/game/ammo'
import { createTrailArt } from './trailArt'
import { trailOf } from '../../../lib/game/trailMap'

export interface BulletArt {
  /**
   * Show exactly these, and hide whatever the last frame left over.
   *
   * `where` says where to put one: the engine steps in quanta and the screen
   * does not, so what is drawn is the point between the last two steps
   * (three/tween.ts). The shot's own x/y/z is where the RULES have it.
   */
  draw(live: readonly FlightShot[], delta: number, where: (shot: FlightShot) => Point): void
  /** How many puffs its trails have up (lib/game/trail.ts) — a spec cannot see a
   * transparent quad. */
  trail(): number
  /** Whether anything of it is drawn at all — the debug surface's paint
   * check takes it off and puts it back (three/battle/debugSurface.ts). */
  show(live: boolean): void
  /** Where each sphere drawn this frame is, WORLD space — what a paint check
   * projects through a lens. */
  drawn(): Point[]
  dispose(): void
}

const BULLET_GEOMETRY = new THREE.SphereGeometry(1, 8, 6)

/** A round's arming frames, its row's `+0x14`: none for every fired round
 * (`weapons/fire/round-trails.md`). */
const ROUND_ARMING = 0

export function createBulletArt(root: THREE.Object3D): BulletArt {
  const meshes: THREE.Mesh[] = []
  const material = new THREE.MeshBasicMaterial({ color: 0xfff0b0, fog: false })
  /** **A BULLET SMOKES TOO**: the projectile update hangs its kind's trail on
   * it on its second frame (0x436766, lib/game/trailMap.ts). A round's row
   * arms in no frames (`+0x14` is 0, `weapons/fire/round-trails.md`). */
  const trails = createTrailArt(root)
  /** `show`'s switch. */
  let shown = true

  const meshAt = (i: number): THREE.Mesh => {
    while (meshes.length <= i) {
      const mesh = new THREE.Mesh(BULLET_GEOMETRY, material)
      mesh.renderOrder = 1
      root.add(mesh)
      meshes.push(mesh)
    }
    return meshes[i]
  }

  return {
    draw(live, delta, where) {
      // The trail follows what is still flying, at the point being DRAWN rather
      // than the stepping one; anything gone fades on its own.
      for (const shot of live) {
        const kind = projectileOf(shot.skill)
        const hang = kind === null ? null : trailOf(kind.kind)
        // A round's velocity is a distance a second; a trail's step is a frame.
        const velocity = { x: shot.vx * FRAME_SECONDS, y: shot.vy * FRAME_SECONDS, z: shot.vz * FRAME_SECONDS }
        if (hang !== null) trails.follow(shot.id, where(shot), hang, ROUND_ARMING, velocity)
      }
      trails.update(delta)
      let i = 0
      for (const shot of live) {
        // A round that wears a model of its own is drawn as that, nose and
        // all (three/rocketArt.ts) — the sphere is for the rest. Its smoke
        // is still laid above.
        if (projectileModel(shot.skill) !== null) continue
        const mesh = meshAt(i++)
        const kind = projectileOf(shot.skill)
        const at = where(shot)
        mesh.visible = shown
        mesh.position.set(at.x, at.y, at.z)
        mesh.scale.setScalar((kind ? bulletSize(kind) : 35) * MODEL_SCALE)
      }
      for (let rest = i; rest < meshes.length; rest++) meshes[rest].visible = false
    },
    trail: () => trails.live(),
    drawn: () =>
      meshes
        .filter((mesh) => mesh.visible)
        .map((mesh) => {
          const at = mesh.getWorldPosition(new THREE.Vector3())
          return { x: at.x, y: at.y, z: at.z }
        }),
    show(live) {
      shown = live
      for (const mesh of meshes) if (!live) mesh.visible = false
    },
    dispose() {
      trails.dispose()
      for (const mesh of meshes) root.remove(mesh)
      meshes.length = 0
      material.dispose()
    }
  }
}
