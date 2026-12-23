// Drawing A CHIMNEY'S SMOKE, effect 0x3B: small dim grey puffs that only brighten what is
// behind them.
//
// The rules are pure and next door (`lib/game/chimneySmoke.ts`). Each puff is drawn as every
// particle is (three/puffPool.ts), in `ptp1`, the texture its setter names (0x487191).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { TimImage } from '../api'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'
import type { SquareParts } from './squarePool'

export interface ChimneySmokeArt {
  /** Lay out the smoke of exactly these effects and hide the rest; with none, the picture
   * has none. Once a frame, and a paint check's two draws of one frozen world
   * (e2e/002/chimney-smoke.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every puff the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** The smoke, in `art`, `ptp1`. */
export function createChimneySmokeArt(parts: SquareParts, art: TimImage | null): ChimneySmokeArt {
  const pool = createPuffPool(parts, art)
  return {
    draw: (effects) => pool.draw(effects, ({ chimney }) => (chimney === null ? [] : liveMotes(chimney.array.slots))),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
