// THE LOOKS A BATTLE WEARS FROM ITS FIRST FRAME and makes only in it: what
// casts a shadow, puffs smoke or flies over is known once the battle steps, and
// its mesh is made there and then. A shader is compiled ahead only for what is
// in the scene (three/shaders.ts), so one of each stands in it from the start,
// hidden, and stays as long as the battle: a program goes with the last
// material that wears it.
//
// `[measured]` #1520: the shadow, the model and the puff were every look the first
// frames of CAMP, TRENCH and a GENERATE level were still short of. The shadow and the
// model are made by the makers of the real ones, so a change of theirs is a change here.
// The puffs, and the cloud's squares, stand their own (three/squarePool.ts).

import * as THREE from 'three'
import { groundMaterial, groundMesh, groundTexture } from './groundPieces'
import { textureMaterial } from './modelMesh'

/** One see-through texel: enough for a map, and for a see-through model's. */
const TEXEL = { name: 'later look', rgba: new Uint8Array(4), width: 1, height: 1 }

export interface LaterLooks {
  dispose(): void
}

export function standLaterLooks(root: THREE.Object3D): LaterLooks {
  // A shadow (three/shadowArt.ts), which a mark on the ground is drawn as too.
  const square = groundMesh(groundMaterial(groundTexture(TEXEL), 1))
  // An unlit model with see-through texels: a map without one on its field has
  // it in its birds (three/animalArt.ts).
  const model = new THREE.Mesh(new THREE.BoxGeometry(), textureMaterial(TEXEL, false))

  const looks = [square, model]
  for (const look of looks) {
    look.visible = false
    root.add(look)
  }
  return {
    dispose() {
      for (const look of looks) {
        root.remove(look)
        look.geometry.dispose()
        const worn = look.material as THREE.MeshBasicMaterial
        if (worn.map !== null) worn.map.dispose()
        worn.dispose()
      }
    }
  }
}
