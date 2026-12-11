// Drawing the TARGET MARKER, effect 5: five rings of forty dim puffs hopping on
// a circle round the point 34 HOMING MISSILE or an air call was put down on.
//
// The rules are pure and next door (`lib/game/targetMarker.ts`). Each particle
// goes through the setter's law (three/moteSprite.ts) ADDED to what is behind
// it, as the exe draws every effect particle — flags 0x5A (0x489D9D;
// `effects/marker.md` § How it is drawn) — so the marker only brightens the
// picture, and fades on its colour. Its texture is the soft blob every effect
// sprite wears (three/effects.ts, `buildPuffTexture`), not the exe's `ptp1`.
// This file is the sprite pool and nothing else.
//
// Kept beside the scene, as the hurt pig's puffs are (three/hurtSmokeArt.ts):
// nothing in the battle waits for a marker, and WHERE it goes is the engine's
// (`targetPlaced`). Its rolls take the renderer's own `Math.random`, so
// drawing never shifts the battle's stream.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import { advanceMarker, markerSpent, placeMarker } from '../../../lib/game/targetMarker'
import type { TargetMarker } from '../../../lib/game/targetMarker'
import { buildPuffTexture } from './effects'
import { moteGlow } from './moteSprite'

/** One particle as the last layout left it: where its sprite stands, game
 * space, its age, its drawn width and the colour it was drawn in, 0..1. */
export interface DrawnMarkerPuff {
  at: Point
  age: Mote['age']
  width: number
  colour: [number, number, number]
}

export interface TargetMarkerArt {
  /** A target was put down here: the marker is made where it stands. */
  place(at: Point): void
  /** Step whichever exe frames have come due and lay the sprites out. Once a
   * frame. */
  draw(delta: number): void
  /** Lay them out as they are, or as if none were up: a paint check's two
   * draws of one frozen world. The next `draw` shows them again. */
  paint(live: boolean): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnMarkerPuff[]
  dispose(): void
}

export function createTargetMarkerArt(root: THREE.Object3D): TargetMarkerArt {
  const markers: TargetMarker[] = []
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnMarkerPuff[] = []
  /** Exe frames owed and not stepped yet. */
  let carry = 0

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

  const layout = (live: boolean): void => {
    let n = 0
    drawn = []
    if (live) {
      for (const marker of markers) {
        for (const ring of marker.rings) {
          for (const one of ring.motes) {
            const shown = moteGlow(one)
            // A ring's particles are kept about the marker's point.
            const at = { x: marker.at.x + shown.x, y: marker.at.y + shown.y, z: marker.at.z + shown.z }
            const sprite = spriteAt(n++)
            sprite.visible = true
            sprite.position.set(at.x, at.y, at.z)
            sprite.scale.setScalar(shown.width)
            setByteColour(sprite.material.color, shown.colour)
            sprite.material.opacity = shown.opacity
            drawn.push({ at, age: one.age, width: shown.width, colour: shown.colour })
          }
        }
      }
    }
    for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
  }

  return {
    place(at) {
      markers.push(placeMarker(at, Math.random))
    },
    draw(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const marker of markers) advanceMarker(marker, Math.random)
        for (let i = markers.length - 1; i >= 0; i--) if (markerSpent(markers[i])) markers.splice(i, 1)
      }
      layout(true)
    },
    paint: layout,
    drawn: () => drawn,
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      texture.dispose()
      sprites.length = 0
      markers.length = 0
      drawn = []
    }
  }
}
