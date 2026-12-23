// A HURT PIG's SMOKE, DRAWN, and the same grey puff a pig breathes out on a cold map
// and a clip raises at a hand: the entries of effects 0x26 and 0x10 in the engine's
// list, five particles each (lib/game/hurtPuff.ts, the snapshot's `effects`).
//
// Each particle goes through `moteSprite`, the layout every setter particle has
// (three/moteSprite.ts), on the puff texture every effect sprite wears.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import type { Effect } from '../../../lib/game/effects'
import { PuffId } from '../../../lib/game/hurtPuff'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import { buildPuffTexture } from './effects'
import { moteSprite } from './moteSprite'

/** One particle as the last layout left it: where its sprite stands, game space,
 * and its authored colour, age and drawn width. */
export interface DrawnHurtSmoke {
  at: Point
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

export interface HurtSmokeArt {
  /** Lay out the grey puffs of exactly these effects and hide the rest; with none,
   * the picture has none. Once a frame, and a paint check's two draws of one frozen
   * world (e2e/002/hurt-smoke.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every sprite the last layout put up. */
  drawn(): readonly DrawnHurtSmoke[]
  dispose(): void
}

/** The effects drawn grey, laid over the picture. */
const GREY: readonly PuffId[] = [PuffId.Hurt, PuffId.Breath]

export function createHurtSmokeArt(root: THREE.Object3D): HurtSmokeArt {
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnHurtSmoke[] = []

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false })
      )
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  return {
    draw(effects) {
      let n = 0
      drawn = []
      for (const { puff } of effects) {
        if (puff === null || !GREY.includes(puff.id)) continue
        for (const one of liveMotes(puff.slots)) {
          const shown = moteSprite(one)
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(shown.x, shown.y, shown.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ at: { x: shown.x, y: shown.y, z: shown.z }, colour: one.kind.colour, age: one.age, width: shown.width })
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
      texture.dispose()
      sprites.length = 0
      drawn = []
    }
  }
}
