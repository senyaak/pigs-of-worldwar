// Drawing the rocket's trail, effect 0x14 — behind a bazooka or mortar shell
// and a jetpack's pack let go.
//
// The rules are pure and next door (`lib/game/rocketTrail.ts`): two grey
// type-0x14 puffs a frame along the way the thing came. Its puffs are setter
// particles, laid out by the same law as every other (three/moteSprite.ts);
// this file is the sprite pool and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { Point } from '../../../lib/game/pose'
import { advanceRocketTrail, beginRocketTrail, rocketTrailSpent } from '../../../lib/game/rocketTrail'
import type { RocketTrail } from '../../../lib/game/rocketTrail'
import { moteSprite } from './moteSprite'

export interface RocketTrails {
  /** Follow one projectile, keyed by its id (a snapshot is a fresh object
   * every step). Call once a frame per live one, with where it is DRAWN. */
  follow(who: number, at: Point): void
  /** Anything not followed this frame lays nothing more and its puffs age
   * out. Call after every `follow` for the frame. */
  update(delta: number): void
  /** How many puffs are up — what a spec can count. */
  live(): number
  /** Every puff sprite up, for a paint check. */
  sprites(): THREE.Sprite[]
  /** Take every puff off the picture, or put it back: a paint check's with
   * and without. */
  show(visible: boolean): void
  /** Everything dropped at once: a warp, a turn handed over. */
  clear(): void
  dispose(): void
}

/** The soft blob every particle sprite is painted with. */
function buildTexture(): THREE.CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (context) {
    const half = size / 2
    const fade = context.createRadialGradient(half, half, 0, half, half, half)
    fade.addColorStop(0, 'rgba(255,255,255,1)')
    fade.addColorStop(0.5, 'rgba(255,255,255,0.5)')
    fade.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = fade
    context.fillRect(0, 0, size, size)
  }
  return new THREE.CanvasTexture(canvas)
}

export function createRocketTrails(root: THREE.Object3D): RocketTrails {
  const trails = new Map<number, RocketTrail>()
  const where = new Map<number, Point>()
  const pool: THREE.Sprite[] = []
  const texture = buildTexture()
  /** Fractional exe frames carried over between renderer steps. */
  let carry = 0
  let shown = true

  const spriteAt = (i: number): THREE.Sprite => {
    while (pool.length <= i) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }))
      root.add(sprite)
      pool.push(sprite)
    }
    return pool[i]
  }

  const redraw = (): void => {
    let n = 0
    for (const trail of trails.values()) {
      for (const one of trail.motes) {
        const sprite = spriteAt(n++)
        const look = moteSprite(one)
        sprite.visible = shown
        sprite.position.set(look.x, look.y, look.z)
        sprite.scale.setScalar(look.width)
        sprite.material.color.setRGB(...look.colour)
        sprite.material.opacity = look.opacity
      }
    }
    for (let rest = n; rest < pool.length; rest++) pool[rest].visible = false
  }

  const count = (): number => {
    let n = 0
    for (const trail of trails.values()) n += trail.motes.length
    return n
  }

  return {
    follow(who, at) {
      where.set(who, { x: at.x, y: at.y, z: at.z })
      if (!trails.has(who)) trails.set(who, beginRocketTrail())
    },
    update(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const [who, trail] of trails) {
          const at = where.get(who) ?? null
          // The renderer's own jitter: the battle's seeded stream is the
          // engine's, and this is only smoke.
          advanceRocketTrail(trail, at, Math.random)
          if (at === null && rocketTrailSpent(trail)) trails.delete(who)
        }
      }
      where.clear()
      redraw()
    },
    live: count,
    sprites: () => pool.slice(0, count()),
    show(visible) {
      shown = visible
      redraw()
    },
    clear() {
      trails.clear()
      where.clear()
      redraw()
    },
    dispose() {
      for (const sprite of pool) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      texture.dispose()
      pool.length = 0
      trails.clear()
    }
  }
}
