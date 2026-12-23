// THE SPRITES that wear `ptp1`, the original's grey puff: a pool of them, one for every
// particle it is handed, tinted and added as the library does it (three/puffSprite.ts).
//
// What a particle is, and how wide and how bright, is its caller's: the target marker's
// (three/targetMarkerArt.ts) and a chimney's smoke (three/chimneySmokeArt.ts).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import type { MoteSprite } from './moteSprite'
import { buildPuffMap, buildPuffMaterial, tintPuff } from './puffSprite'

/** One particle as the last layout left it: where its sprite stands, game
 * space, its age, its drawn width and the colour it was drawn in, 0..1. */
export interface DrawnPuff {
  at: Point
  age: Mote['age']
  width: number
  colour: [number, number, number]
}

export interface PuffPool {
  /** Lay out exactly these, each as `look` has it, and hide the rest. */
  draw(motes: readonly Mote[], look: (one: Mote) => MoteSprite): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** `art` is `ptp1` out of `EXPLTIMS.MAD`; null is a battle that failed to load
 * it, which draws nothing rather than anything standing in for one. */
export function createPuffPool(root: THREE.Object3D, art: TimImage | null): PuffPool {
  const sprites: THREE.Sprite[] = []
  const map = art ? buildPuffMap(art) : null
  let drawn: DrawnPuff[] = []

  const spriteAt = (map: THREE.Texture, i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(buildPuffMaterial(map))
      root.add(sprite)
      sprites.push(sprite)
    }
    return sprites[i]
  }

  // One stands hidden from the start, so that its shader is compiled with the battle's
  // others and not at the first puff (three/laterLooks.ts): a chimney smokes from the
  // battle's first frame.
  if (map !== null) spriteAt(map, 0).visible = false

  return {
    draw(motes, look) {
      drawn = []
      if (map !== null) {
        motes.forEach((one, i) => {
          const shown = look(one)
          const at = { x: shown.x, y: shown.y, z: shown.z }
          const sprite = spriteAt(map, i)
          sprite.visible = true
          sprite.position.set(at.x, at.y, at.z)
          sprite.scale.setScalar(shown.width)
          tintPuff(sprite.material, shown.colour)
          drawn.push({ at, age: one.age, width: shown.width, colour: shown.colour })
        })
      }
      for (let rest = drawn.length; rest < sprites.length; rest++) sprites[rest].visible = false
    },
    drawn: () => drawn,
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      map?.dispose()
      sprites.length = 0
      drawn = []
    }
  }
}
