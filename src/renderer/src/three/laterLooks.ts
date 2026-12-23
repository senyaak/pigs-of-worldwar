// THE LOOKS A BATTLE WEARS FROM ITS FIRST FRAME and makes only in it: what
// casts a shadow, puffs smoke or flies over is known once the battle steps, and
// its mesh is made there and then. A shader is compiled ahead only for what is
// in the scene (three/shaders.ts), so one of each stands in it from the start,
// hidden, and stays as long as the battle: a program goes with the last
// material that wears it.
//
// `[measured]` #1520: the shadow, the model and the puff were every look the first
// frames of CAMP, TRENCH and a GENERATE level were still short of. The hoofs' puffs
// were among the puffs then; they wear a cloud's flat square since #1558, a shader
// of its own. The shadow, the model and the square are made by the makers of the
// real ones, so a change of theirs is a change here. The puff is not: its material
// is a copy of the one each art of a puff writes out for itself (three/effects.ts,
// hurtSmokeArt.ts, trailArt.ts, packSmokeArt.ts), and only the texture is shared. A
// puff in the original's own art has a shader of its own, which three/puffPool.ts stands.
// A change there that makes another shader, the fog or the encoding, is made here too,
// or the first frame compiles it again.

import * as THREE from 'three'
import { buildPuffTexture } from './effects'
import { buildFlatSquare } from './flatSquare'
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
  // A puff: the smoke's and the trails' alike.
  const puff = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: buildPuffTexture(), transparent: true, depthWrite: false })
  )

  // A cloud's record: a hoof's puff, a blast, a fuse.
  const record = new THREE.Sprite(buildFlatSquare())

  const looks = [square, model, puff, record]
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
