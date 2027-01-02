// The engine's pose, written onto a mesh's own bones: three walks the chain and the
// GPU skins. The rules walk the same pose in lib/game/skeleton.ts, and the two have
// to come to the same places (unit/aimTorso.spec.ts).

import * as THREE from 'three'

import { SPINE } from '../../../lib/game/clipPose'
import type { ClipPose } from '../../../lib/game/clipPose'
import type { Point } from '../../../lib/game/pose'

export type PoseBones = (pose: ClipPose, root: Point) => void

/** Poses these bones, in HIR order and standing in the bind pose as they are handed
 * in. `root` is the body's own offset this frame (`rootAt`). */
export function createPoseBones(bones: readonly THREE.Bone[]): PoseBones {
  const placeOf = (index: number): THREE.Vector3 => bones[index]?.position.clone() ?? new THREE.Vector3()
  const [hip, spine] = [placeOf(0), placeOf(SPINE)]
  const turned = new THREE.Quaternion()
  return ({ turns, waist }, root) => {
    bones.forEach((bone, index) => {
      if (index >= turns.length) return
      const { x, y, z, w } = turns[index]
      bone.quaternion.set(x, y, z, w)
    })
    // The body's own offset goes on the ROOT, on top of its bind place (`_d3d.dll`
    // 0x10011B05..0x10011B5F). Every bone is its child, so the whole pig carries it.
    bones[0]?.position.set(hip.x + root.x, hip.y + root.y, hip.z + root.z)
    bones[SPINE]?.position.copy(spine).applyQuaternion(turned.set(waist.x, waist.y, waist.z, waist.w))
  }
}
