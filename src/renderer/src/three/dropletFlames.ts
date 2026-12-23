// Drawing the fire-rain droplets' FLAMES, effect 0x23: all a droplet is on screen. The
// entries of the engine's list that have one (lib/game/dropletFlame.ts, the snapshot's
// `effects`).
//
// Each particle goes through the setter's law (three/moteSprite.ts) ADDED to what is
// behind it, as the exe draws it — flags 0x5A (0x489D9D; `effects/fire-rain-flame.md`
// § Particle type 0x1C) — so it brightens the picture and fades away rather than going
// black. Its texture is the soft blob every effect sprite wears (three/effects.ts,
// `buildPuffTexture`), not the exe's `ptp0` (senyaak/pigs-of-worldwar#910).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import type { Effect } from '../../../lib/game/effects'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import { buildPuffTexture } from './effects'
import { moteGlow } from './moteSprite'

/** One particle as the last layout left it: where its sprite stands, game
 * space, its age, its drawn width and the colour it was drawn in, 0..1. */
export interface DrawnFlame {
  at: Point
  age: Mote['age']
  width: number
  colour: [number, number, number]
}

export interface DropletFlameArt {
  /** Lay out the flames of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world (e2e/002/droplet-flame.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnFlame[]
  dispose(): void
}

export function createDropletFlameArt(root: THREE.Object3D): DropletFlameArt {
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnFlame[] = []

  const spriteAt = (i: number): THREE.Sprite => {
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: texture,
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
      drawn = []
      for (const { hung } of effects) {
        if (hung === null || !('flame' in hung.art)) continue
        for (const one of liveMotes(hung.art.flame.slots)) {
          const shown = moteGlow(one)
          const at = { x: shown.x, y: shown.y, z: shown.z }
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(at.x, at.y, at.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ at, age: one.age, width: shown.width, colour: shown.colour })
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
