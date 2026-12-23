// Drawing the JETPACK's SMOKE: its exhaust, effects 0x21 and 0x22, hung on the pack
// (lib/game/packSmoke.ts), and effect 6, the dark puff where the rider lets go, a HIDE
// decoy goes or a dropped crate first touches (lib/game/darkPuff.ts) — the entries of the engine's list that have one (the
// snapshot's `effects`).
//
// Each particle goes through `moteSprite`, the layout every setter particle has
// (three/moteSprite.ts), on the texture every effect sprite wears.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { DARK_PUFF_ID } from '../../../lib/game/darkPuff'
import type { Effect } from '../../../lib/game/effects'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import { buildPuffTexture } from './effects'
import { moteSprite } from './moteSprite'

/** One particle as the last layout left it: the effect it is of, where its sprite
 * stands, game space, its age and its drawn width. */
export interface DrawnPackSmoke {
  effect: number
  at: Point
  age: Mote['age']
  width: number
}

export interface PackSmokeArt {
  /** Lay out the smoke of exactly these effects and hide the rest; with none, the
   * picture has none. Once a frame, and a paint check's two draws of one frozen world
   * (e2e/002/jetpack-art.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPackSmoke[]
  dispose(): void
}

/** What of it one entry has up, and the entry's id. */
const smokeOf = ({ dark, hung }: Effect): { id: number; motes: Mote[] } => {
  if (hung !== null && 'exhaust' in hung.art) return { id: hung.art.exhaust.id, motes: liveMotes(hung.art.exhaust.slots) }
  return { id: DARK_PUFF_ID, motes: dark }
}

export function createPackSmokeArt(root: THREE.Object3D): PackSmokeArt {
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnPackSmoke[] = []

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }))
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  return {
    draw(effects) {
      let n = 0
      drawn = []
      for (const effect of effects) {
        const { id, motes } = smokeOf(effect)
        for (const one of motes) {
          const shown = moteSprite(one)
          const at = { x: shown.x, y: shown.y, z: shown.z }
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(at.x, at.y, at.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ effect: id, at, age: one.age, width: shown.width })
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
