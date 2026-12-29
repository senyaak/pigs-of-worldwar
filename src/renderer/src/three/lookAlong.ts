// A camera turned along the exe's yaw and pitch from where it stands.

import * as THREE from 'three'

import { lookRadians } from '../../../lib/game/handLook'

/** Look from `at`, in the world's frame: forward `(cos a, sin a)` on the game's
 * ground plane, the pitch above level, both 4096ths. Three's z is the game's
 * negated. */
export const lookAlong = (camera: THREE.Camera, at: THREE.Vector3, yawUnits: number, pitchUnits: number): void => {
  const yaw = lookRadians(yawUnits)
  const pitch = lookRadians(pitchUnits)
  const reach = 1000
  camera.lookAt(
    new THREE.Vector3(
      at.x + Math.cos(yaw) * Math.cos(pitch) * reach,
      at.y + Math.sin(pitch) * reach,
      at.z - Math.sin(yaw) * Math.cos(pitch) * reach
    )
  )
}
