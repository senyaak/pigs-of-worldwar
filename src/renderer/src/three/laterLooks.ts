// THE LOOKS A BATTLE WEARS FROM ITS FIRST FRAME and makes only in it: what
// casts a shadow, puffs smoke or flies over is known once the battle steps, and
// its mesh is made there and then. A shader is compiled ahead only for what is
// in the scene (three/shaders.ts), so one of each stands in it from the start,
// hidden, and stays as long as the battle: a program goes with the last
// material that wears it.
//
// `[measured]` #1520: these three are every look the first frames of CAMP,
// TRENCH and a GENERATE level were still short of. The shadow and the model are
// made by the makers of the real ones, so a change of theirs is a change here.
// The puff is not: its material is a copy of the one each art of a puff writes
// out for itself (three/effects.ts, hurtSmokeArt.ts, hoofPuffs.ts, trailArt.ts,
// packSmokeArt.ts, colouredPuffArt.ts), and only the texture is shared. A change
// there that makes another shader, the fog or the encoding, is made here too, or
// the first frame compiles it again.

import * as THREE from 'three'
import { buildPuffTexture } from './effects'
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
  // A puff: the smoke's, the gas's, the hoofs' and the trails' alike.
  const puff = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: buildPuffTexture(), transparent: true, depthWrite: false })
  )

  const looks = [square, model, puff]
  for (const look of looks) {
    look.visible = false
    root.add(look)
  }
  return {
    dispose() {
      for (const look of looks) {
        root.remove(look)
        // A sprite's geometry is three's own, shared by them all.
        if (look instanceof THREE.Mesh) look.geometry.dispose()
        const worn = look.material as THREE.MeshBasicMaterial | THREE.SpriteMaterial
        if (worn.map !== null) worn.map.dispose()
        worn.dispose()
      }
    }
  }
}
