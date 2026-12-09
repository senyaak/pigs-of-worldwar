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
  /**
   * The mesh drawn for each live lob, by the LOB — its id — and the skill it
   * was made for.
   *
   * Each projectile keeps the model built for its own id and is drawn with
   * that one (the builder 0x45E3A0 keeps it on the projectile at 0x45E412, the
   * draw 0x45E110 takes it from there at 0x45E125; `weapons/laid-mine-draw.md`),
   * whatever else is born or goes in the same frame. A pool by POSITION in the
   * engine's list handed the mortar's first sub-shell the shell's `WE_BAZZ`:
   * the shell goes and three are born in one step, so the list grows and
   * nothing was let go (#509). A lob with no entry has no model yet and draws
   * nothing; it is asked again next frame.
   */
  const meshes = new Map<LiveLob['id'], { skill: LiveLob['skill']; mesh: THREE.Mesh }>()

  const clear = (): void => {
    for (const { mesh } of meshes.values()) release(mesh)
    meshes.clear()
  }

  const of = (shot: LiveLob): THREE.Mesh | null => {
    const kept = meshes.get(shot.id)
    if (kept && kept.skill === shot.skill) return kept.mesh
    if (kept) {
      // An id is the engine's count and is never handed out twice in a battle
      // (lib/game/lobs.ts), so this is a state that should not happen.
      console.warn(`lobMeshes: lob ${shot.id} was skill ${kept.skill} and is now ${shot.skill}`)
      release(kept.mesh)
      meshes.delete(shot.id)
    }
    const mesh = make(shot.skill)
    if (!mesh) return null
    mesh.scale.setScalar(MODEL_SCALE)
    root.add(mesh)
    meshes.set(shot.id, { skill: shot.skill, mesh })
    return mesh
  }

  return {
    sync(live) {
      // Whatever is no longer in the air goes off the scene; the rest keep
      // what they were drawn with.
      const ids = new Set(live.map((shot) => shot.id))
      for (const [id, { mesh }] of meshes) {
        if (ids.has(id)) continue
        release(mesh)
        meshes.delete(id)
      }
      return live.map(of)
    },
    all: () => [...meshes.values()].map(({ mesh }) => mesh),
    clear
  }
}
