// Drawing the trails behind projectiles and a jetpack's pack let go: effects 0x14,
// 0x15, 0x16, 0x17 and the flame throwers' 0x1B, the entries of the engine's list that
// have one (lib/game/hungEffect.ts, `trailMotes`; the snapshot's `effects`).
//
// Each puff goes through `moteSprite`, the layout every setter particle has
// (three/moteSprite.ts), on the texture every effect sprite wears.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import type { Effect } from '../../../lib/game/effects'
import { hungId, trailMotes } from '../../../lib/game/hungEffect'
import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import { buildPuffTexture } from './effects'
import { moteSprite } from './moteSprite'

/** One puff as the last layout left it: the effect it is of, where its sprite stands,
 * game space, its age and its drawn width. */
export interface DrawnTrailPuff {
  effect: number
  at: Point
  age: Mote['age']
  width: number
}

export interface TrailArt {
  /** Lay out the trails of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world (e2e/002/trail-paint.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every puff the last layout put up. */
  drawn(): readonly DrawnTrailPuff[]
  dispose(): void
}

export function createTrailArt(root: THREE.Object3D): TrailArt {
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnTrailPuff[] = []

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
      for (const { hung } of effects) {
        if (hung === null) continue
        for (const one of trailMotes(hung.art)) {
          const shown = moteSprite(one)
          const at = { x: shown.x, y: shown.y, z: shown.z }
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(at.x, at.y, at.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ effect: hungId(hung.art), at, age: one.age, width: shown.width })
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
