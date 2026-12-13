// The boots a dead pig leaves — `BOOTS`, a model every one of the 61 map
// archives carries (measured 2026-08-20, `grep -l BOOTS Maps/*.MAD`), spawned
// off the map's own model set the way a trodden mine's `WE_APMIN` is
// (three/mineArt.ts).
//
// The engine says WHERE and WHEN (`remains`, lib/game/corpses.ts); this
// module only stands the art up. Game space (Y-down), under the battle's
// converted root.

import * as THREE from 'three'
import { REMAINS_MODEL } from '../../../lib/game/ammo'
import { MODEL_SCALE } from '../../../lib/game/scale'
import { PIG_HEADING_OFFSET } from '../../../lib/game/skeleton'
import type { SpawnModel } from './mineArt'

export interface RemainsArt {
  /** Stand a pair at this point — the boots' own, their box's centre
   * (lib/game/corpses.ts, `bootsAt`) — `heading` the way the pig faced. */
  leave(at: { x: number; y: number; z: number }, heading: number): void
  /** How many pairs stand on the map — what a spec counts. */
  standing(): number
  dispose(): void
}

export function createRemainsArt(root: THREE.Object3D, spawn: SpawnModel): RemainsArt {
  const standing: THREE.Mesh[] = []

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
      standing.push(mesh)
    },
    standing: () => standing.length,
    dispose() {
      // The geometry and materials are the map's shared ones (three/props.ts
      // owns their teardown); only the meshes are this module's.
      for (const mesh of standing) root.remove(mesh)
      standing.length = 0
    }
  }
}
