// Drawing the trails behind projectiles and a jetpack's pack let go —
// effects 0x14, 0x15, 0x16, 0x17 and the flame throwers' 0x1B.
//
// The rules are pure and next door: which effect a carrier lays and where it
// hangs (lib/game/trailMap.ts), when it is made and where it stands each frame
// (lib/game/trailHang.ts), and what it lays (lib/game/trail.ts,
// lib/game/flameTrail.ts). Its puffs
// are setter particles, laid out by the same law as every other
// (three/moteSprite.ts); this file is the sprite pool and nothing else.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { Point } from '../../../lib/game/pose'
import { beginCarrier, carrierMotes, carrierSpent, stepCarrier } from '../../../lib/game/trailHang'
import type { TrailCarrier } from '../../../lib/game/trailHang'
import type { TrailHang } from '../../../lib/game/trailMap'
import { moteSprite } from './moteSprite'

/** What names a carrier: a projectile's id, or a name of its own for a
 * thing that has none (the guided and homing missiles). */
export type CarrierKey = number | string

export interface TrailArt {
  /** Follow one carrier, keyed by its id (a snapshot is a fresh object every
   * step). Call once a frame per live one, with where it is DRAWN, the trail
   * it lays (lib/game/trailMap.ts `trailOf`) and its row's arming frames —
   * and, for a flame (`TrailId.Flame`), its velocity, a distance a frame. */
  follow(who: CarrierKey, at: Point, hang: TrailHang, arming: number, velocity?: Point): void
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

export function createTrailArt(root: THREE.Object3D): TrailArt {
  const carriers = new Map<CarrierKey, TrailCarrier>()
  const where = new Map<CarrierKey, Point>()
  const speeds = new Map<CarrierKey, Point>()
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
    for (const carrier of carriers.values()) {
      for (const one of carrierMotes(carrier)) {
        const sprite = spriteAt(n++)
        const look = moteSprite(one)
        sprite.visible = shown
        sprite.position.set(look.x, look.y, look.z)
        sprite.scale.setScalar(look.width)
        setByteColour(sprite.material.color, look.colour)
        sprite.material.opacity = look.opacity
      }
    }
    for (let rest = n; rest < pool.length; rest++) pool[rest].visible = false
  }

  const count = (): number => {
    let n = 0
    for (const carrier of carriers.values()) n += carrierMotes(carrier).length
    return n
  }

  return {
    follow(who, at, hang, arming, velocity) {
      where.set(who, { x: at.x, y: at.y, z: at.z })
      if (velocity !== undefined) speeds.set(who, { x: velocity.x, y: velocity.y, z: velocity.z })
      if (!carriers.has(who)) carriers.set(who, beginCarrier(hang, arming))
    },
    update(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const [who, carrier] of carriers) {
          const at = where.get(who) ?? null
          // The renderer's own jitter: the battle's seeded stream is the
          // engine's, and this is only smoke.
          stepCarrier(carrier, at, Math.random, speeds.get(who) ?? null)
          if (at === null && carrierSpent(carrier)) carriers.delete(who)
        }
      }
      where.clear()
      speeds.clear()
      redraw()
    },
    live: count,
    sprites: () => pool.slice(0, count()),
    show(visible) {
      shown = visible
      redraw()
    },
    clear() {
      carriers.clear()
      where.clear()
      speeds.clear()
      redraw()
    },
    dispose() {
      for (const sprite of pool) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      texture.dispose()
      pool.length = 0
      carriers.clear()
    }
  }
}
