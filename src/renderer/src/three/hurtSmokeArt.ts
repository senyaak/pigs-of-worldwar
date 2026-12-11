// A HURT PIG's SMOKE, DRAWN: every puff the engine announces (`smoked`), five
// grey particles each, as lib/game/hurtPuff.ts lays and steps them — and the
// same grey puff a heaving pig breathes out on a cold map (`breathed`,
// lib/game/snoutBreath.ts), which sets off with a drift of its own.
//
// Kept here and not in the engine's effect field, as the hoof's puff is
// (three/hoofPuffs.ts): nothing in the battle waits for one — the field's
// `busy()` is what the beat after a blow waits on, and a pig smoking for eight
// seconds would hold it — and WHEN and WHERE a puff goes is the engine's already,
// off the battle's stream (lib/game/hurtSmoke.ts). The particles' own jitter is
// rolled here from the renderer's own `Math.random`, as the jetpack's exhaust
// rolls its own (three/jetpackArt.ts), so drawing never shifts the battle's.
//
// Each particle goes through `moteSprite`, the layout every setter particle has
// (three/moteSprite.ts), on the puff texture every effect sprite wears.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { advanceHurtPuff, beginHurtPuff, hurtPuffSpent } from '../../../lib/game/hurtPuff'
import type { HurtPuff } from '../../../lib/game/hurtPuff'
import type { Mote } from '../../../lib/game/motes'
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
  /** A puff let go here, every particle setting off with `drift` a frame:
   * `NO_DRIFT` for a smoking pig's (lib/game/hurtPuff.ts). */
  puff(at: Point, drift: Point): void
  /** Step them in the exe's frames and lay them out. Once a frame. */
  draw(delta: number): void
  /** Lay them out as they are, or as if none were up — a paint check's two
   * draws of the same frozen world (e2e/002/hurt-smoke.spec.ts). Next frame's
   * draw decides again. */
  paint(live: boolean): void
  /** Every sprite the last layout put up. */
  drawn(): readonly DrawnHurtSmoke[]
  dispose(): void
}

export function createHurtSmokeArt(root: THREE.Object3D): HurtSmokeArt {
  const puffs: HurtPuff[] = []
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnHurtSmoke[] = []
  /** Exe frames owed and not stepped yet. */
  let carry = 0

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

  const layout = (live: boolean): void => {
    let n = 0
    drawn = []
    if (live) {
      for (const puff of puffs) {
        for (const one of puff.motes) {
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
    }
    for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
  }

  return {
    puff(at, drift) {
      puffs.push(beginHurtPuff(at, drift))
    },
    draw(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const puff of puffs) advanceHurtPuff(puff, Math.random)
        for (let i = puffs.length - 1; i >= 0; i--) if (hurtPuffSpent(puffs[i])) puffs.splice(i, 1)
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
