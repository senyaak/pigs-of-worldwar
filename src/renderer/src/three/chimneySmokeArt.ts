// Drawing A CHIMNEY'S SMOKE, effect 0x3B: small dim grey puffs that only brighten what is
// behind them.
//
// The rules are pure and next door (`lib/game/chimneySmoke.ts`). Each puff goes through the
// setter's law, as wide as the screen's height makes it (three/gasSprite.ts), and wears
// `ptp1`, the texture its setter names (0x487191), ADDED to the picture with no fog, as the
// exe draws every effect particle (flags 0x5A, 0x489D9D; `effects/particle-sprite.md`).
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { Effect } from '../../../lib/game/effects'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { TimImage } from '../api'
import { gasSprite } from './gasSprite'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'

export interface ChimneySmokeArt {
  /** Lay out the smoke of exactly these effects and hide the rest; with none, the picture
   * has none. Once a frame, and a paint check's two draws of one frozen world
   * (e2e/002/chimney-smoke.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every puff the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** The smoke under `root`, on a screen `height()` pixels tall, in `art`, `ptp1`. */
export function createChimneySmokeArt(root: THREE.Object3D, height: () => number, art: TimImage | null): ChimneySmokeArt {
  const pool = createPuffPool(root, art)
  return {
    draw: (effects) =>
      pool.draw(
        effects.flatMap(({ chimney }) => (chimney === null ? [] : liveMotes(chimney.array.slots))),
        (one) => gasSprite(one, height())
      ),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
