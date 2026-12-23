// The damage numbers, PROJECTED.
//
// Where each is and how old are the engine's (`lib/game/damage.ts`); what only
// this side can do is turn a point in the world into a place on the screen,
// because that needs the camera. The projection is the same one the name
// plates use (three/squad.ts), and it goes through the battle's own converted
// root.

import * as THREE from 'three'
import { PARTICLE_DEAD } from '../../../lib/game/particleDraw'
import type { FloatingDamage } from '../../../lib/game/damage'
import type { FloatingNumber } from '../contracts/overlay'

/**
 * Where each of them is on a view this big, oldest first. `root` is the group
 * everything game-space hangs in.
 */
export function projectDamage(
  live: readonly FloatingDamage[],
  camera: THREE.Camera,
  root: THREE.Object3D,
  width: number,
  height: number
): FloatingNumber[] {
  const at = new THREE.Vector3()
  const out: FloatingNumber[] = []
  for (const one of live) {
    at.set(one.x, one.y, one.z)
    root.localToWorld(at)
    at.project(camera)
    if (at.z > 1) continue // behind the camera
    out.push({
      x: (at.x * 0.5 + 0.5) * width,
      y: (-at.y * 0.5 + 0.5) * height,
      value: one.value,
      // It fades in step with its life, to nothing at its end (0x489DDE..0x489E06).
      age: one.age / PARTICLE_DEAD,
      style: one.style
    })
  }
  return out
}
