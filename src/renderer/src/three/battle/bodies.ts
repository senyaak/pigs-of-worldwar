// WHICH OF ITS THREE BODIES EACH PIG IS DRAWN IN, by how far in front of the
// camera it stands (lib/game/detailLevel.ts; `[exe]`
// `frontend/detail-level.md` § The two distances).

import * as THREE from 'three'

import { bodyModel } from '../../../../lib/game/detailLevel'
import type { Soldier } from '../squad'
import type { SceneCore } from './core'

const at = new THREE.Vector3()

/** How far in front of the camera a pig's own place lies: the view space's
 * depth of its model's origin, which is what the library measures
 * (dll 0x10011F87), and not its distance from the eye. */
const depthOf = (camera: THREE.Camera, soldier: Soldier): number =>
  -soldier.node.getWorldPosition(at).applyMatrix4(camera.matrixWorldInverse).z

/** Once a frame, after the camera and every pig have been placed. */
export function chooseBodies({ host, squad, detail }: SceneCore): void {
  // The camera has moved since anything was last drawn through it.
  host.camera.updateMatrixWorld()
  for (const soldier of squad.members) soldier.bodies.wear(bodyModel(detail, depthOf(host.camera, soldier)))
}

/** What the last frame drew each pig in, and how far off it stood — the debug
 * surface's. */
export const drawnBodies = ({ host, squad }: SceneCore): { id: number; model: string; depth: number }[] =>
  squad.members.map((soldier) => ({
    id: soldier.pig.id,
    model: soldier.drawnArt(),
    depth: depthOf(host.camera, soldier)
  }))
