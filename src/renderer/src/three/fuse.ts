// Drawing a planted charge's burning fuse.
//
// The rules are pure and next door (`lib/game/fuse.ts`): ten of the cloud's
// records, one renewed a frame, on a seat 0x3C over the charge. This file is the sprite pool, with the cloud's own
// size and colour laws. It takes nothing else of the fireball's: a record is a flat
// quad with no map and no alpha (`effects/cloud.md`, 0x489FED), at the exe's own
// size (`lib/game/cloud.ts`, `cloudWidth`), added to what is behind it: flags 0x5A
// (`effects/cloud.md`, 0x489FA0), and play's "в оригинале там не дым а искры когда
// он горит".
//
// The exe's records and sizes are world units, and the exe draws its models at half
// size as the remake does (docs/facts/space-and-scale.md, 0x45de90, 0x45e443), so its
// pig is this one: five box units, 320 (`PIG_HEIGHT`, `lib/game/obstacles.ts`). So
// neither is scaled here, by `MODEL_SCALE` or by `fromExeY` (docs/facts/effects.md),
// as a ring's and a fireball's are not (`three/effects.ts`, `three/cloudSprite.ts`).
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { cloudChannel, cloudWidth } from '../../../lib/game/cloud'
import { advanceFuse, beginFuse, fuseSpent } from '../../../lib/game/fuse'
import type { Fuse } from '../../../lib/game/fuse'
import type { Point } from '../../../lib/game/pose'

export interface FuseFlames {
  /** Where this charge's flame stands this frame (lib/game/fuse.ts, `fuseSeat`).
   * Call once a frame per burning charge,
   * before `update`; one not followed has gone, and its flame goes with it. Keyed
   * by the projectile's id, as `three/trailArt.ts` is and for the same reason. */
  follow(who: number, seat: Point): void
  /** Step whichever frames have come due, and lay the sprites out. */
  update(delta: number): void
  /** How many were followed last frame: what says a fuse is alight. */
  burning(): number
  clear(): void
  dispose(): void
}

export function createFuseFlames(root: THREE.Object3D): FuseFlames {
  /** One flame a charge, and the seat it stands on. The seat outlives the charge
   * by the two frames the flame does. */
  const flames = new Map<number, { fuse: Fuse; seat: Point }>()
  const sprites: THREE.Sprite[] = []
  /** Whichever charges were followed since the last `update`. */
  const followed = new Set<number>()
  let burning = 0
  /** Fractional frames carried over: the engine renews these per FRAME, at its
   * own rate, and a renderer's step is seconds. */
  let carry = 0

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

  const redraw = (): void => {
    let n = 0
    for (const { fuse, seat } of flames.values()) {
      const size = cloudWidth(fuse)
      fuse.blobs.forEach((record, i) => {
        const sprite = spriteAt(n++)
        const [r, g, b] = fuse.colours[i]
        sprite.visible = true
        sprite.position.set(seat.x + record.x, seat.y + record.y, seat.z + record.z)
        sprite.scale.setScalar(size)
        setByteColour(sprite.material.color, [
          cloudChannel(r) / 255,
          cloudChannel(g) / 255,
          cloudChannel(b) / 255
        ])
      })
    }
    for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
  }

  return {
    follow(who, seat) {
      followed.add(who)
      const flame = flames.get(who)
      if (flame) flame.seat = { ...seat }
      else flames.set(who, { fuse: beginFuse(Math.random), seat: { ...seat } })
    },
    update(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const [who, { fuse }] of flames) {
          advanceFuse(fuse, followed.has(who), Math.random)
          if (fuseSpent(fuse)) flames.delete(who)
        }
      }
      burning = followed.size
      followed.clear()
      redraw()
    },
    burning: () => burning,
    clear() {
      flames.clear()
      followed.clear()
      burning = 0
      redraw()
    },
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      sprites.length = 0
      flames.clear()
    }
  }
}
