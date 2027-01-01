// A MESH DRAWN FADED: a doused projectile's model goes out as it sinks
// (lib/game/sinkFade.ts).
//
// The materials of a model are shared with every other copy of it — the map's
// (three/props.ts), the weapon archive's (three/lobArt.ts), the gun rounds' one
// (three/shots.ts) — so a faded mesh wears its own copies, and one thing going
// under fades nothing else of its kind.

import type * as THREE from 'three'
import { SOLID_ALPHA } from '../../../lib/game/sinkFade'

export interface MeshFade {
  /** Draw `mesh` with this alpha, 0..255, from now on. At `SOLID_ALPHA` it
   * wears its shared materials again and its copies are let go, which is also
   * how a mesh that goes away is let go of. */
  wear(mesh: THREE.Mesh, alpha: number): void
}

/** What a faded mesh wore before, and the copies it wears now. */
interface Faded {
  shared: THREE.Mesh['material']
  own: THREE.Material[]
}

const faint = (one: THREE.Material): THREE.Material => {
  const copy = one.clone()
  copy.transparent = true
  copy.depthWrite = false
  return copy
}

export function createMeshFade(): MeshFade {
  const faded = new Map<THREE.Mesh, Faded>()

  const copiesOf = (mesh: THREE.Mesh): THREE.Material[] => {
    const kept = faded.get(mesh)
    if (kept !== undefined) return kept.own
    const shared = mesh.material
    const own = (Array.isArray(shared) ? shared : [shared]).map(faint)
    faded.set(mesh, { shared, own })
    mesh.material = Array.isArray(shared) ? own : own[0]
    return own
  }

  return {
    wear(mesh, alpha) {
      if (alpha === SOLID_ALPHA) {
        const kept = faded.get(mesh)
        if (kept === undefined) return
        mesh.material = kept.shared
        for (const one of kept.own) one.dispose()
        faded.delete(mesh)
        return
      }
      const opacity = alpha / SOLID_ALPHA
      for (const one of copiesOf(mesh)) {
        one.opacity = opacity
        // A model is built with an alpha test to punch its keyed texels out
        // (three/modelMesh.ts), and the shader discards a fragment whose final
        // alpha is under it: it comes down with the fade, or the fade is the
        // model vanishing. A keyed texel, alpha 0, is still cut. At nought the
        // test stays where it was and cuts the whole model, which is as unseen:
        // a test of 0 is another shader, compiled in the middle of the battle.
        if (opacity > 0 && one.alphaTest > 0) one.alphaTest = opacity / 2
      }
    }
  }
}
