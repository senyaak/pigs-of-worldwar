// The MESHES of the lobs in the air — one per live lob, made for its skill and
// put on the scene. What each one wears is three/grenades.ts's to say (its
// `flying`); this file only keeps them.

import * as THREE from 'three'
import { MODEL_SCALE } from '../../../lib/game/scale'
import type { LobShot } from '../../../lib/game/snapshot'

/** What the pool needs to know of a live lob. */
export type LiveLob = Pick<LobShot, 'id' | 'skill'>

export interface LobMeshes {
  /** The mesh on the scene for each of this frame's live lobs, in the list's
   * order — made on demand, and null for one whose model has not arrived. */
  sync(live: readonly LiveLob[]): (THREE.Mesh | null)[]
  /** Every mesh on the scene. */
  all(): THREE.Mesh[]
  clear(): void
}

export function createLobMeshes(
  root: THREE.Object3D,
  /** A fresh mesh of what flies for this skill, or null while it is loading. */
  make: (skill: LiveLob['skill'] | null) => THREE.Mesh | null,
  /** Take one off the scene again. */
  release: (mesh: THREE.Mesh) => void
): LobMeshes {
  /** The mesh drawn for each live grenade, by its index — null while the model
   * is still loading, which is the one state that draws nothing at all. */
  const meshes: (THREE.Mesh | null)[] = []

  /** Take every mesh off the scene — the list is index-aligned with the live
   * one, so anything going away shifts the rest. */
  const clear = (): void => {
    for (const mesh of meshes) if (mesh) release(mesh)
    meshes.length = 0
  }

  const at = (i: number, skill: LiveLob['skill'] | null): THREE.Mesh | null => {
    while (meshes.length <= i) meshes.push(null)
    if (meshes[i]) return meshes[i]
    const mesh = make(skill)
    if (!mesh) return null
    mesh.scale.setScalar(MODEL_SCALE)
    root.add(mesh)
    meshes[i] = mesh
    return mesh
  }

  return {
    sync(live) {
      // Index-aligned with the engine's list, and a splice shifts everything
      // after it, so the simplest correct thing is to rebuild rather than track
      // identities: there is never more than a handful in the air.
      if (meshes.length > live.length) clear()
      return live.map((shot, i) => at(i, shot.skill))
    },
    all: () => meshes.flatMap((mesh) => (mesh ? [mesh] : [])),
    clear
  }
}
