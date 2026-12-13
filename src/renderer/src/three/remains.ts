// The boots a dead pig leaves — `BOOTS`, a model every one of the 61 map
// archives carries (measured 2026-08-20, `grep -l BOOTS Maps/*.MAD`), spawned
// off the map's own model set the way a trodden mine's `WE_APMIN` is
// (three/mineArt.ts).
//
// The engine says WHERE and WHEN (`remains`, lib/game/corpses.ts), and when a
// pair is broken (`taken`, the id the battle gave it: they are a breakable
// prop, lib/game/targets.ts `bootsTarget`); this module only stands the art up
// and takes it down. Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { REMAINS_MODEL } from '../../../lib/game/ammo'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { PIG_HEADING_OFFSET } from '../../../lib/game/skeleton'
import type { SpawnModel } from './mineArt'
import type { Target } from '../../../lib/game/targets'

export interface RemainsArt {
  /** Stand a pair at this point — the boots' own, their box's centre
   * (lib/game/corpses.ts, `bootsAt`) — `heading` the way the pig faced. */
  leave(boots: { id: Target['id']; x: number; y: number; z: number }, heading: number): void
  /** The pair of this id is broken: off the map. Any other id is not a pair
   * of boots, and nothing happens. */
  take(id: Target['id']): void
  /** How many pairs stand on the map — what a spec counts. */
  standing(): number
  dispose(): void
}

export function createRemainsArt(root: THREE.Object3D, spawn: SpawnModel): RemainsArt {
  const standing = new Map<Target['id'], THREE.Mesh>()

  return {
    leave(at, heading) {
      // A map whose archive had no BOOTS after all simply leaves nothing —
      // a stand-in from another archive is the thing three/mineArt.ts just
      // stopped doing. The name is SPAWNED_MODELS' (lib/game/ammo.ts): the
      // loader only parses what that list names, and this module spawning a
      // name the loader was never told about is exactly how the boots went
      // missing for three days.
      const mesh = spawn(REMAINS_MODEL)
      if (!mesh) return
      // The model's origin on the boots' point, as every breakable the map
      // places is drawn on its record's point (three/props.ts).
      mesh.scale.setScalar(MODEL_SCALE)
      mesh.position.set(at.x, at.y, at.z)
      // Facing the way the pig fell, with the model's own forward axis
      // corrected the way every pig's is (lib/game/skeleton.ts).
      mesh.rotation.y = heading + PIG_HEADING_OFFSET
      root.add(mesh)
      standing.set(at.id, mesh)
    },
    take(id) {
      const mesh = standing.get(id)
      if (mesh === undefined) return
      root.remove(mesh)
      standing.delete(id)
    },
    standing: () => standing.size,
    dispose() {
      // The geometry and materials are the map's shared ones (three/props.ts
      // owns their teardown); only the meshes are this module's.
      for (const mesh of standing.values()) root.remove(mesh)
      standing.clear()
    }
  }
}
