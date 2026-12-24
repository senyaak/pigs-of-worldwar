// A HURT PIG's SMOKE, DRAWN, and the same grey puff a pig breathes out on a cold map
// and a clip raises at a hand: the entries of effects 0x26 and 0x10 in the engine's
// list, five particles each (lib/game/hurtPuff.ts, the snapshot's `effects`).
//
// Each particle is drawn as every one is (three/puffPool.ts), in the soft blob
// (three/softBlob.ts).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { PuffId } from '../../../lib/game/hurtPuff'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import { createPuffPool } from './puffPool'
import { softBlob } from './softBlob'
import type { SquareParts } from './squarePool'

/** One particle as the last layout left it: where its sprite stands, game space, its
 * authored colour, age and drawn width. */
export interface DrawnHurtSmoke {
  at: Point
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

export interface HurtSmokeArt {
  /** Lay out the grey puffs of exactly these effects and hide the rest; with none,
   * the picture has none. Once a frame, and a paint check's two draws of one frozen
   * world (e2e/002/hurt-smoke.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every sprite the last layout put up. */
  drawn(): readonly DrawnHurtSmoke[]
  dispose(): void
}

/** The effects drawn grey. */
const GREY: readonly PuffId[] = [PuffId.Hurt, PuffId.Breath]

export function createHurtSmokeArt(parts: SquareParts): HurtSmokeArt {
  const pool = createPuffPool(parts, softBlob())
  return {
    draw: (effects) => pool.draw(effects, ({ puff }) => (puff !== null && GREY.includes(puff.id) ? liveMotes(puff.slots) : [])),
    drawn: () => pool.drawn().map(({ kind, at, age, width }) => ({ at, colour: kind.colour, age, width })),
    dispose: pool.dispose
  }
}
