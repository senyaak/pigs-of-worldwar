// The puffs the hooves throw, DRAWN: the little cloud of every hoof's entry in the
// engine's list of effects (lib/game/hoofPuff.ts, the snapshot's `effects`).
//
// Each record goes through `cloudSprite`, the same layout every cloud has
// (three/cloudSprite.ts, three/flatSquare.ts): a flat square of the ground's colour,
// added to the picture, shrinking from twice its size.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import type { Effect } from '../../../lib/game/effects'
import { cloudSprite } from './cloudSprite'
import type { DrawnBlob } from './effects'
import { buildFlatSquare } from './flatSquare'

export interface HoofPuffArt {
  /** Lay out the hoof puffs of exactly these effects and hide the rest; with none,
   * the picture has none. Once a frame, and a paint check's two draws of one frozen
   * world (e2e/002/hoof-puff.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every sprite the last layout put up, with its cloud's colour and age. */
  drawn(): readonly DrawnBlob[]
  dispose(): void
}

export function createHoofPuffArt(root: THREE.Object3D): HoofPuffArt {
  const sprites: THREE.Sprite[] = []
  let drawn: DrawnBlob[] = []

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(buildFlatSquare())
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  return {
    draw(effects) {
      let n = 0
      drawn = []
      for (const { hoof } of effects) {
        if (hoof === null || hoof.cloud === null) continue
        const { cloud } = hoof
        for (const blob of cloud.blobs) {
          const shown = cloudSprite(cloud, blob)
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(shown.x, shown.y, shown.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          drawn.push({ at: { x: shown.x, y: shown.y, z: shown.z }, colour: cloud.colour, age: cloud.age })
        }
      }
      for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
    },
    drawn: () => drawn,
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      sprites.length = 0
      drawn = []
    }
  }
}
