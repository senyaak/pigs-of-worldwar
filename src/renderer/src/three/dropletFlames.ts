// Drawing the fire-rain droplets' FLAMES, effect 0x23: all a droplet is on screen. The
// entries of the engine's list that have one (lib/game/dropletFlame.ts, the snapshot's
// `effects`).
//
// Each particle is drawn as every one is (three/puffPool.ts), in `ptp0`, the flame its
// setter names (0x486FFD; `effects/fire-rain-flame.md` § Particle type 0x1C).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { TimImage } from '../api'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'
import type { SquareParts } from './squarePool'

export interface DropletFlameArt {
  /** Lay out the flames of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world (e2e/002/droplet-flame.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** The flames, in `art`, `ptp0`. */
export function createDropletFlameArt(parts: SquareParts, art: TimImage | null): DropletFlameArt {
  const pool = createPuffPool(parts, art)
  return {
    draw: (effects) =>
      pool.draw(effects, ({ hung }) => (hung !== null && 'flame' in hung.art ? liveMotes(hung.art.flame.slots) : [])),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
