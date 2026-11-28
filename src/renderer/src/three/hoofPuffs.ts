// The puffs the hooves throw, DRAWN: a little cloud off every step
// (lib/game/hoofPuff.ts has which, and why).
//
// Kept here and not in the engine's effect field, the way the fuse's flame is
// (three/fuse.ts): a puff is drawn rather than played. Nothing in the battle
// waits for one — the field's `busy()` is what the beat after a blow and the end
// of a turn wait on, and a pig still stepping would hold both — and its rolls
// stay off the battle's seeded stream, so a step never shifts the next blast's.
//
// Each record goes through `cloudSprite`, the same layout every cloud has
// (three/cloudSprite.ts): flat, the ground's colour, shrinking from twice its size.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { EXE_FRAME_SECONDS } from '../../../lib/game/ballistics'
import { advanceCloud, cloudSpent } from '../../../lib/game/cloud'
import type { Cloud } from '../../../lib/game/cloud'
import type { BattleEvent } from '../../../lib/game/events'
import { throwHoofPuff } from '../../../lib/game/hoofPuff'
import type { Point } from '../../../lib/game/pose'
import { cloudSprite } from './cloudSprite'
import { buildPuffTexture } from './effects'
import type { DrawnBlob } from './effects'

type Step = Extract<BattleEvent, { kind: 'stepped' }>

/** One puff in the air: its records, and the hoof they left. */
interface Puff {
  cloud: Cloud
  at: Point
}

export interface HoofPuffArt {
  /** A hoof landed here, on this ground: throw its puff, if the ground has one. */
  throw(at: Step['at'], surface: Step['surface']): void
  /** Step them in the engine's frames and lay them out. Once a frame. */
  draw(delta: number): void
  /** Lay them out as they are, or as if none were up — a paint check's two
   * draws of the same frozen world (e2e/002/hoof-puff.spec.ts). Next frame's
   * draw decides again. */
  paint(live: boolean): void
  /** Every sprite the last layout put up, with its cloud's colour and age. */
  drawn(): readonly DrawnBlob[]
  dispose(): void
}

/**
 * `night` is the map's mood (lib/game/sky.ts `isNight`): on a night map only the
 * water puffs (0x48936c..0x489396).
 */
export function createHoofPuffArt(root: THREE.Object3D, night: boolean): HoofPuffArt {
  const puffs: Puff[] = []
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnBlob[] = []
  /** Engine frames owed and not stepped yet. */
  let carry = 0

  const spriteAt = (i: number, lit: boolean): THREE.Sprite => {
    const blending = lit ? THREE.AdditiveBlending : THREE.NormalBlending
    while (sprites.length <= i) {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, blending })
      )
      root.add(sprite)
      sprites.push(sprite)
    }
    const sprite = sprites[i]
    if (sprite.material.blending !== blending) {
      sprite.material.blending = blending
      sprite.material.needsUpdate = true
    }
    return sprite
  }

  const layout = (live: boolean): void => {
    let n = 0
    drawn = []
    if (live) {
      for (const { cloud, at } of puffs) {
        for (const blob of cloud.blobs) {
          const shown = cloudSprite(cloud, blob, at)
          const sprite = spriteAt(n++, shown.lit)
          sprite.visible = true
          sprite.position.set(shown.x, shown.y, shown.z)
          sprite.scale.setScalar(shown.width)
          sprite.material.color.setRGB(...shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ at: { x: shown.x, y: shown.y, z: shown.z }, colour: cloud.colour, age: cloud.age })
        }
      }
    }
    for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
  }

  return {
    throw(at, surface) {
      const cloud = throwHoofPuff(surface, night, at, Math.random)
      if (cloud !== null) puffs.push({ cloud, at: { ...at } })
    },
    draw(delta) {
      carry += delta / EXE_FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const { cloud } of puffs) advanceCloud(cloud)
        for (let i = puffs.length - 1; i >= 0; i--) if (cloudSpent(puffs[i].cloud)) puffs.splice(i, 1)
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
      puffs.length = 0
      drawn = []
    }
  }
}
