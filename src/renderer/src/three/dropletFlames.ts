// Drawing the fire-rain droplets' FLAMES, effect 0x23: all a droplet is on
// screen.
//
// The rules are pure and next door (`lib/game/dropletFlame.ts`): one grey puff
// at birth, then two a frame where the droplet is, laid still. Each particle
// goes through the setter's law (three/moteSprite.ts) ADDED to what is behind
// it, as the exe draws it — flags 0x5A (0x489D9D; `effects/fire-rain-flame.md`
// § Particle type 0x1C) — so it brightens the picture and fades away rather
// than going black. Its texture is the soft blob every effect sprite wears
// (three/effects.ts, `buildPuffTexture`); the exe's `ptp0` is not looked at
// (the note's § Still open). This file is the sprite pool and nothing else.
//
// The particles' jitter and age steps roll the renderer's own `Math.random`, as
// the trails do (three/trailArt.ts): drawing never shifts the
// battle's stream.
//
// Game space (Y-down), under the battle's converted root.

import * as THREE from 'three'
import { setByteColour } from './byteColour'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { advanceDropletFlame, beginDropletFlame, dropletFlameSpent } from '../../../lib/game/dropletFlame'
import type { DropletFlame } from '../../../lib/game/dropletFlame'
import type { Mote } from '../../../lib/game/motes'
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

export interface DropletFlames {
  /** A droplet burning here, keyed by its id (a snapshot is a fresh object
   * every step). Call once a frame per burning droplet, with where it is DRAWN;
   * the first call builds its flame. */
  follow(who: number, at: Point): void
  /** Water has doused it: its flame goes now, every particle with it
   * (0x437E0B..0x437E29). */
  douse(who: number): void
  /** Step whichever exe frames have come due and lay the sprites out. A flame
   * not followed since the last call lays no more, and its puffs live out. */
  update(delta: number): void
  /** Lay them out as they are, or as if none were up: a paint check's two draws
   * of one frozen world. The next `update` shows them again. */
  paint(live: boolean): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnFlame[]
  /** Everything dropped at once: a warp, a turn handed over. */
  clear(): void
  dispose(): void
}

export function createDropletFlames(root: THREE.Object3D): DropletFlames {
  const flames = new Map<number, DropletFlame>()
  const where = new Map<number, Point>()
  const sprites: THREE.Sprite[] = []
  const texture = buildPuffTexture()
  let drawn: DrawnFlame[] = []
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
      for (const flame of flames.values()) {
        for (const one of flame.motes) {
          const shown = moteGlow(one)
          const sprite = spriteAt(n++)
          sprite.visible = true
          sprite.position.set(shown.x, shown.y, shown.z)
          sprite.scale.setScalar(shown.width)
          setByteColour(sprite.material.color, shown.colour)
          sprite.material.opacity = shown.opacity
          drawn.push({ at: { x: shown.x, y: shown.y, z: shown.z }, age: one.age, width: shown.width, colour: shown.colour })
        }
      }
    }
    for (let rest = n; rest < sprites.length; rest++) sprites[rest].visible = false
  }

  return {
    follow(who, at) {
      where.set(who, { x: at.x, y: at.y, z: at.z })
      if (!flames.has(who)) flames.set(who, beginDropletFlame(at, Math.random))
    },
    douse(who) {
      flames.delete(who)
      where.delete(who)
    },
    update(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1) {
        carry -= 1
        for (const [who, flame] of flames) {
          const at = where.get(who) ?? null
          advanceDropletFlame(flame, at, Math.random)
          if (at === null && dropletFlameSpent(flame)) flames.delete(who)
        }
      }
      where.clear()
      layout(true)
    },
    paint: layout,
    drawn: () => drawn,
    clear() {
      flames.clear()
      where.clear()
      layout(true)
    },
    dispose() {
      for (const sprite of sprites) {
        root.remove(sprite)
        sprite.material.dispose()
      }
      texture.dispose()
      sprites.length = 0
      flames.clear()
      where.clear()
      drawn = []
    }
  }
}
