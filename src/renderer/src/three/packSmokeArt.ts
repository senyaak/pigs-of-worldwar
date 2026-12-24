// Drawing the JETPACK's SMOKE: its exhaust, effects 0x21 and 0x22, hung on the pack
// (lib/game/packSmoke.ts), and effect 6, the dark puff where the rider lets go, a HIDE
// decoy goes or a dropped crate first touches (lib/game/darkPuff.ts) — the entries of the engine's list that have one (the
// snapshot's `effects`).
//
// Each particle is drawn as every one is (three/puffPool.ts), in the soft blob
// (three/softBlob.ts).
//
// Game space (Y-down), under the battle's converted root.

import { DARK_PUFF_ID } from '../../../lib/game/darkPuff'
import type { Effect } from '../../../lib/game/effects'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import { createPuffPool } from './puffPool'
import { softBlob } from './softBlob'
import type { SquareParts } from './squarePool'

/** One particle as the last layout left it: the effect it is of, where its sprite
 * stands, game space, its age and its drawn width. */
export interface DrawnPackSmoke {
  effect: number
  at: Point
  age: Mote['age']
  width: number
}

export interface PackSmokeArt {
  /** Lay out the smoke of exactly these effects and hide the rest; with none, the
   * picture has none. Once a frame, and a paint check's two draws of one frozen world
   * (e2e/002/jetpack-art.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPackSmoke[]
  dispose(): void
}

/** What of it one entry has up, and the entry's id. */
const smokeOf = ({ dark, hung }: Effect): { id: number; motes: Mote[] } => {
  if (hung !== null && 'exhaust' in hung.art) return { id: hung.art.exhaust.id, motes: liveMotes(hung.art.exhaust.slots) }
  return { id: DARK_PUFF_ID, motes: dark }
}

export function createPackSmokeArt(parts: SquareParts): PackSmokeArt {
  const pool = createPuffPool(parts, softBlob())
  let drawn: DrawnPackSmoke[] = []
  return {
    draw(effects) {
      pool.draw(effects, (one) => smokeOf(one).motes)
      drawn = pool.drawn().map(({ effect, at, age, width }) => ({ effect: smokeOf(effects[effect]).id, at, age, width }))
    },
    drawn: () => drawn,
    dispose() {
      pool.dispose()
      drawn = []
    }
  }
}
