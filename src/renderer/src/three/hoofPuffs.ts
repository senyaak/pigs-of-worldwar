// The puffs the hooves throw, DRAWN: the little cloud of every hoof's entry in the
// engine's list of effects (lib/game/hoofPuff.ts, the snapshot's `effects`).
//
// Each record is drawn as every cloud's is (three/cloudPool.ts): a flat square of the
// ground's colour, added to the picture, shrinking from twice its size.
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { createCloudPool } from './cloudPool'
import type { DrawnBlob } from './cloudPool'
import type { SquareParts } from './squarePool'

export interface HoofPuffArt {
  /** Lay out the hoof puffs of exactly these effects and hide the rest; with none,
   * the picture has none. Once a frame, and a paint check's two draws of one frozen
   * world (e2e/002/hoof-puff.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every sprite the last layout put up, with its cloud's colour and age. */
  drawn(): readonly DrawnBlob[]
  dispose(): void
}

export function createHoofPuffArt(parts: SquareParts): HoofPuffArt {
  const pool = createCloudPool(parts)
  return {
    draw: (effects) =>
      pool.draw(effects, ({ hoof }) => {
        if (hoof === null || hoof.cloud === null) return []
        const { cloud } = hoof
        return [{ records: cloud, colourOf: () => cloud.colour }]
      }),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
