// Drawing a planted charge's burning fuse, effect 0x1D: the entries of the engine's list
// that have one (lib/game/fuse.ts, the snapshot's `effects`).
//
// Ten of the cloud's records, at the cloud's own size and colour laws. It takes nothing
// else of the fireball's: a record is a flat quad with no map and no alpha
// (`effects/cloud.md`, 0x489FED), at the exe's own size (`lib/game/cloud.ts`,
// `cloudWidth`), added to what is behind it: flags 0x5A (`effects/cloud.md`, 0x489FA0),
// and play's "в оригинале там не дым а искры когда он горит".
//
// The exe's records and sizes are world units, and the exe draws its models at half
// size as the remake does (docs/facts/space-and-scale.md, 0x45de90, 0x45e443), so its
// pig is this one: five box units, 320 (`PIG_HEIGHT`, `lib/game/obstacles.ts`). So
// neither is scaled here by `MODEL_SCALE` (docs/facts/effects.md), as a ring's and
// a fireball's are not (`three/effects.ts`, `three/cloudSprite.ts`).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { cloudChannel, cloudWidth } from '../../../lib/game/cloud'
import type { Effect } from '../../../lib/game/effects'
import { fuseOut } from '../../../lib/game/fuse'
import type { Point } from '../../../lib/game/pose'

export interface FuseArt {
  /** Lay out the fuses of exactly these effects and hide the rest; with none, the
   * picture has none. Once a frame. */
  draw(effects: readonly Effect[]): void
  /** Where each fuse still BURNING stands, game space: 0x3C over its charge
   * (lib/game/fuse.ts, `fuseSeat`). One whose charge is gone burns no more, though its
   * last records are drawn a frame longer. */
  burning(): readonly Point[]
  dispose(): void
}

export function createFuseArt(root: THREE.Object3D): FuseArt {
  const sprites: THREE.Sprite[] = []
  let burning: Point[] = []

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending
        })
      )
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  return {
    draw(effects) {
      let n = 0
      burning = []
      for (const { hung } of effects) {
        if (hung === null || !('fuse' in hung.art)) continue
        const { fuse } = hung.art
        if (hung.seat !== null) burning.push(hung.seat.at)
        if (fuseOut(fuse)) continue
        const size = cloudWidth(fuse)
        fuse.blobs.forEach((record, i) => {
          const sprite = spriteAt(n++)
          const [r, g, b] = fuse.colours[i]
          sprite.visible = true
          sprite.position.set(record.x, record.y, record.z)
          sprite.scale.setScalar(size)
          setByteColour(sprite.material.color, [cloudChannel(r) / 255, cloudChannel(g) / 255, cloudChannel(b) / 255])
        })
      }
      for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
    },
    burning: () => burning,
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      sprites.length = 0
      burning = []
    }
  }
}
