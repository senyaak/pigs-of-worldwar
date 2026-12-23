// Drawing the TARGET MARKER, effect 5: five rings of forty dim puffs hopping on
// a circle round the point 34 HOMING MISSILE or an air call was put down on.
//
// The rules are pure and next door (`lib/game/targetMarker.ts`). Each particle is drawn
// as every one is (three/puffPool.ts; `effects/marker.md` § How it is drawn), so the
// marker only brightens the picture, and fades on its colour. It wears `ptp1`, the grey
// puff type 7 names (0x486D1A).
//
// The rings are the entries of the engine's list that have one (the snapshot's
// `effects`).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { TimImage } from '../api'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'
import type { SquareParts } from './squarePool'

export interface TargetMarkerArt {
  /** Lay out the markers of exactly these effects and hide the rest; with none, the
   * picture has none. Once a frame, and a paint check's two draws of one frozen world
   * (e2e/002/target-marker.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** The markers, in `art`, `ptp1`. */
export function createTargetMarkerArt(parts: SquareParts, art: TimImage | null): TargetMarkerArt {
  const pool = createPuffPool(parts, art)
  return {
    draw: (effects) => pool.draw(effects, ({ marker }) => (marker === null ? [] : liveMotes(marker.slots))),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
