// Drawing the TARGET MARKER, effect 5: five rings of forty dim puffs hopping on
// a circle round the point 34 HOMING MISSILE or an air call was put down on.
//
// The rules are pure and next door (`lib/game/targetMarker.ts`). Each particle
// goes through the setter's law (three/moteSprite.ts) ADDED to what is behind
// it, as the exe draws every effect particle — flags 0x5A (0x489D9D;
// `effects/marker.md` § How it is drawn) — so the marker only brightens the
// picture, and fades on its colour. It wears `ptp1`, the grey puff type 7 names
// (0x486D1A), tinted and added as the library does it (three/puffPool.ts).
//
// The rings are the entries of the engine's list that have one (the snapshot's
// `effects`).
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { Effect } from '../../../lib/game/effects'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { TimImage } from '../api'
import { moteGlow } from './moteSprite'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'

export interface TargetMarkerArt {
  /** Lay out the markers of exactly these effects and hide the rest; with none, the
   * picture has none. Once a frame, and a paint check's two draws of one frozen world
   * (e2e/002/target-marker.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** The markers under `root`, in `art`, `ptp1`. */
export function createTargetMarkerArt(root: THREE.Object3D, art: TimImage | null): TargetMarkerArt {
  const pool = createPuffPool(root, art)
  return {
    draw: (effects) =>
      pool.draw(
        effects.flatMap(({ marker }) => (marker === null ? [] : liveMotes(marker.slots))),
        moteGlow
      ),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
