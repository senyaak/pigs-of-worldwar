// Drawing the fire-rain droplets' FLAMES, effect 0x23: all a droplet is on screen. The
// entries of the engine's list that have one (lib/game/dropletFlame.ts, the snapshot's
// `effects`).
//
// Each particle goes through the setter's law (three/moteSprite.ts) ADDED to what is
// behind it, as the exe draws it — flags 0x5A (0x489D9D; `effects/fire-rain-flame.md`
// § Particle type 0x1C) — so it brightens the picture and fades away rather than going
// black. It wears `ptp0`, the flame its setter names (0x486FFD), tinted and added as the
// library does it (three/puffPool.ts).
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { Effect } from '../../../lib/game/effects'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { TimImage } from '../api'
import { moteGlow } from './moteSprite'
import { createPuffPool } from './puffPool'
import type { DrawnPuff } from './puffPool'

export interface DropletFlameArt {
  /** Lay out the flames of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world (e2e/002/droplet-flame.spec.ts). */
  draw(effects: readonly Effect[]): void
  /** Every particle the last layout put up. */
  drawn(): readonly DrawnPuff[]
  dispose(): void
}

/** The flames under `root`, in `art`, `ptp0`. */
export function createDropletFlameArt(root: THREE.Object3D, art: TimImage | null): DropletFlameArt {
  const pool = createPuffPool(root, art)
  return {
    draw: (effects) =>
      pool.draw(
        effects.flatMap(({ hung }) => (hung !== null && 'flame' in hung.art ? liveMotes(hung.art.flame.slots) : [])),
        moteGlow
      ),
    drawn: pool.drawn,
    dispose: pool.dispose
  }
}
