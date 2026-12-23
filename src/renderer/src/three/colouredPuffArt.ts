// THE COLOURED PUFFS, DRAWN: a mad pig's red ear steam and snort and the green of
// a fart, the entries of effects 0x11, 0x12 and 0x24 in the engine's list
// (lib/game/hurtPuff.ts, the snapshot's `effects`); and a lit drum's grey flash and its
// near-white sparks, 0x13 and 0x0A (lib/game/litDrum.ts), added the same way.
//
// Each particle goes through `gasSprite` (three/gasSprite.ts): added to the
// picture, as the exe draws every one (flags 0x5A, 0x489D9D;
// `effects/coloured-puffs.md` § The particle, in the disasm repo), and as wide as
// the screen's height makes it. Its texture is the soft blob every effect sprite
// wears (three/effects.ts, `buildPuffTexture`), not the exe's `ptp1`
// (senyaak/pigs-of-worldwar#1262). This file is the sprite pool and nothing else.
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
import { gasSprite } from './gasSprite'

/** One particle as the last layout left it: where its sprite stands, game space,
 * and its authored colour, age and drawn width. */
export interface DrawnPuffMote {
  at: Point
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

export interface ColouredPuffArt {
  /** Lay out the coloured puffs of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world. */
  draw(effects: readonly Effect[]): void
  /** Every sprite the last layout put up. */
  drawn(): readonly DrawnPuffMote[]
  dispose(): void
}

/** The effects drawn in their own colour, added to the picture. */
const COLOURED: readonly PuffId[] = [PuffId.EarSteam, PuffId.Snort, PuffId.Fart]

/** The puffs under `root`, on a screen `height()` pixels tall. */
export function createColouredPuffArt(root: THREE.Object3D, height: () => number): ColouredPuffArt {
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnPuffMote[] = []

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
      const motes = effects.flatMap(({ puff, lit }) => (puff !== null && COLOURED.includes(puff.id) ? liveMotes(puff.slots) : lit))
      for (const one of motes) {
        const shown = gasSprite(one, height())
        const at = { x: shown.x, y: shown.y, z: shown.z }
        const sprite = spriteAt(n++)
        sprite.visible = true
        sprite.position.set(at.x, at.y, at.z)
        sprite.scale.setScalar(shown.width)
        setByteColour(sprite.material.color, shown.colour)
        sprite.material.opacity = shown.opacity
        drawn.push({ at, colour: one.kind.colour, age: one.age, width: shown.width })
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
