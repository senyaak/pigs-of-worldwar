// Drawing the trails behind projectiles and a jetpack's pack let go: effects 0x14,
// 0x15, 0x16, 0x17 and the flame throwers' 0x1B, the entries of the engine's list that
// have one (lib/game/hungEffect.ts, `trailMotes`; the snapshot's `effects`).
//
// The smoke, 0x14..0x17: each puff goes through `moteSprite` (three/moteSprite.ts), laid
// over the picture in the soft blob (three/effects.ts, `buildPuffTexture`).
//
// The fire, 0x1B: both its particle types, 0x1A and 0x1B, name texture 0 (0x486FFD,
// 0x486FC9), so each wears `ptp0`, ADDED as the exe draws every effect particle (flags
// 0x5A, 0x489D9D; `weapons/fire/flame-trail.md` § The two particle types), its fade on its
// colour (three/puffPool.ts).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import type { Effect } from '../../../lib/game/effects'
import { hungId, trailMotes } from '../../../lib/game/hungEffect'
import { TrailId } from '../../../lib/game/trail'
import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { buildPuffTexture } from './effects'
import { moteGlow, moteSprite } from './moteSprite'
import { createPuffPool } from './puffPool'

/** One puff as the last layout left it: the effect it is of, where its sprite stands,
 * game space, its age, its drawn width and the colour it was drawn in, 0..1. */
export interface DrawnTrailPuff {
  effect: number
  at: Point
  age: Mote['age']
  width: number
  colour: [number, number, number]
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

/** The trails under `root`, the flame throwers' in `ptp0`. */
export function createTrailArt(root: THREE.Object3D, ptp0: TimImage | null): TrailArt {
  const fire = createPuffPool(root, ptp0)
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
        if (hung === null || 'flameTrail' in hung.art) continue
        for (const one of trailMotes(hung.art)) {
          const shown = moteSprite(one)
          const at = { x: shown.x, y: shown.y, z: shown.z }
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(at.x, at.y, at.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ effect: hungId(hung.art), at, age: one.age, width: shown.width, colour: shown.colour })
        }
      }
      for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
      fire.draw(
        effects.flatMap(({ hung }) => (hung !== null && 'flameTrail' in hung.art ? trailMotes(hung.art) : [])),
        moteGlow
      )
      for (const { at, age, width, colour } of fire.drawn()) drawn.push({ effect: TrailId.Flame, at, age, width, colour })
    },
    drawn: () => drawn,
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      texture.dispose()
      fire.dispose()
      sprites.length = 0
      drawn = []
    }
  }
}
