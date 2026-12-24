// THE PARTICLES of the effects, DRAWN: a pool of squares (three/squarePool.ts), one for every
// setter particle of the effects it is handed, tinted and added as the library does it.
//
// Which particles, and what they wear, is its caller's: the target marker's
// (three/targetMarkerArt.ts), a chimney's smoke (three/chimneySmokeArt.ts), the bursts, the
// jets, the streamers and the gas (three/effects.ts), the coloured puffs
// (three/colouredPuffArt.ts), the fire-rain flame (three/dropletFlames.ts), the trails
// (three/trailArt.ts), the grey smoke (three/hurtSmokeArt.ts) and the jetpack's
// (three/packSmokeArt.ts).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import type { Mote } from '../../../lib/game/motes'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { moteSprite } from './moteSprite'
import type { MoteSprite } from './moteSprite'
import { createSquarePool, filedAt } from './squarePool'
import type { SquareParts } from './squarePool'

/** One particle as the last layout left it: its type, the effect it is of, by its place in
 * the list handed over, where its sprite stands, game space, its age, its drawn width and
 * the colour it was drawn in, 0..1. */
export interface DrawnPuff {
  kind: Mote['kind']
  effect: number
  at: Point
  age: Mote['age']
  width: number
  colour: [number, number, number]
}

export interface PuffPool {
  /** Lay out exactly the particles `motesOf` finds on these effects, the whole of the
   * engine's list in its order, and hide the rest. */
  draw(effects: readonly Effect[], motesOf: (effect: Effect) => readonly Mote[]): void
  /** Of what the last layout put up, show the particles that pass and hide the rest, until
   * the next one. */
  show(which: (one: DrawnPuff) => boolean): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** `art` is the puff out of `EXPLTIMS.MAD`; null is a battle that failed to load
 * it, which draws nothing rather than anything standing in for one. `look` is how one
 * is laid out: the draw's own law, unless said otherwise. */
export function createPuffPool(
  parts: SquareParts,
  art: TimImage | null,
  look: (one: Mote, height: number, effect: Effect) => MoteSprite = moteSprite
): PuffPool {
  const pool = art === null ? null : createSquarePool(parts, art)
  let drawn: DrawnPuff[] = []

  return {
    draw(effects, motesOf) {
      if (pool === null) return
      const height = parts.squares.height()
      const laid = effects.flatMap((effect, e) =>
        motesOf(effect).map((one, n) => ({ one, effect: e, place: filedAt(e, n), ...look(one, height, effect) }))
      )
      pool.draw(laid)
      drawn = laid.map(({ one, effect, x, y, z, width, colour }) => ({
        kind: one.kind,
        effect,
        at: { x, y, z },
        age: one.age,
        width,
        colour
      }))
    },
    show: (which) => pool?.show((nth) => which(drawn[nth])),
    drawn: () => drawn,
    dispose() {
      pool?.dispose()
      drawn = []
    }
  }
}
