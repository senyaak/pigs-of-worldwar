// Bullets, DRAWN.
//
// Where they are and what they hit is the engine's (`lib/game/bullets.ts`);
// this file owns a pool of spheres and nothing else. It used to own the flight
// too, which meant a shot could not be resolved anywhere a scene graph was not.
//
// A round with a model of its own — the 15 ROCKET's `WE_ROCKT` — gets no
// sphere here (three/rocketArt.ts).
//
// The smoke behind each is the engine's list's (three/trailArt.ts).
//
// The bullet has a real body: `0x4a8ed5` is the only place a projectile's size
// is decided and it reads the KIND — 35 model units for every gun but the
// pistol's 100 — so this is a sized sphere rather than a streak. The colour is
// the remake's: the factory takes it out of the palette at 0x4de9d0 and that
// has not been read.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { bulletSize, projectileOf } from '../../../lib/game/projectile'
import type { FlightShot } from '../../../lib/game/snapshot'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { Point } from '../../../lib/game/pose'
import { projectileModel } from '../../../lib/game/ammo'
import { SOLID_ALPHA } from '../../../lib/game/sinkFade'
import { createMeshFade } from './meshFade'

export interface BulletArt {
  /**
   * Show exactly these, and hide whatever the last frame left over.
   *
   * `where` says where to put one: the engine steps in quanta and the screen
   * does not, so what is drawn is the point between the last two steps
   * (three/tween.ts). The shot's own x/y/z is where the RULES have it.
   */
  draw(live: readonly FlightShot[], where: (shot: FlightShot) => Point): void
  /** Whether anything of it is drawn at all — the debug surface's paint
   * check takes it off and puts it back (three/battle/debugSurface.ts). */
  show(live: boolean): void
  /** Where each sphere drawn this frame is, WORLD space — what a paint check
   * projects through a lens. */
  drawn(): Point[]
  dispose(): void
}

const BULLET_GEOMETRY = new THREE.SphereGeometry(1, 8, 6)

export function createBulletArt(root: THREE.Object3D): BulletArt {
  const meshes: THREE.Mesh[] = []
  const material = new THREE.MeshBasicMaterial({ color: 0xfff0b0, fog: false })
  /** A sinking one goes out (three/meshFade.ts). */
  const fade = createMeshFade()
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
    draw(live, where) {
      let i = 0
      for (const shot of live) {
        // A round that wears a model of its own is drawn as that, nose and
        // all (three/rocketArt.ts) — the sphere is for the rest.
        if (projectileModel(shot.skill) !== null) continue
        const mesh = meshAt(i++)
        const kind = projectileOf(shot.skill)
        const at = where(shot)
        mesh.visible = shown
        fade.wear(mesh, shot.alpha)
        mesh.position.set(at.x, at.y, at.z)
        mesh.scale.setScalar((kind ? bulletSize(kind) : 35) * MODEL_SCALE)
      }
      for (let rest = i; rest < meshes.length; rest++) meshes[rest].visible = false
    },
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
      for (const mesh of meshes) {
        fade.wear(mesh, SOLID_ALPHA)
        root.remove(mesh)
      }
      meshes.length = 0
      material.dispose()
    }
  }
}
