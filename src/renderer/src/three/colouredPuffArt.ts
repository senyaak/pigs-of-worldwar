// THE COLOURED PUFFS, DRAWN: a mad pig's red ear steam and snort and the green of
// a fart, the entries of effects 0x11, 0x12 and 0x24 in the engine's list
// (lib/game/hurtPuff.ts, the snapshot's `effects`); and a lit drum's grey flash and its
// sparks, 0x13 and 0x0A (lib/game/litDrum.ts), added the same way.
//
// Each particle goes through `gasSprite` (three/gasSprite.ts): added to the
// picture, as the exe draws every one (flags 0x5A, 0x489D9D;
// `effects/coloured-puffs.md` § The particle, in the disasm repo), and as wide as
// the screen's height makes it. Each wears the image its setter names
// (three/puffPool.ts): the grey puff `ptp1` under its own tint (0x486EAF; the flash's
// 0x486ED7), and a spark the flame, `ptp0` (0x486DD3; `effects/lit-drum.md`).
//
// Game space (Y-down), under the battle's converted root.

import type * as THREE from 'three'
import type { Effect } from '../../../lib/game/effects'
import { PuffId } from '../../../lib/game/hurtPuff'
import { SPARK_MOTE } from '../../../lib/game/litDrum'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { gasSprite } from './gasSprite'
import { createPuffPool } from './puffPool'

/** One particle as the last layout left it: where its sprite stands, game space,
 * and its authored colour, age and drawn width. */
export interface DrawnPuffMote {
  at: Point
  colour: Mote['kind']['colour']
  age: Mote['age']
  width: number
}

export interface ColouredPuffArt {
  /** Lay out the coloured puffs of exactly these effects and hide the rest; with
   * none, the picture has none. Once a frame, and a paint check's two draws of one
   * frozen world. */
  draw(effects: readonly Effect[]): void
  /** Every sprite the last layout put up. */
  drawn(): readonly DrawnPuffMote[]
  dispose(): void
}

/** The effects drawn in their own colour, added to the picture. */
const COLOURED: readonly PuffId[] = [PuffId.EarSteam, PuffId.Snort, PuffId.Fart]

/** Whether a particle is a drum's spark, the one here that wears the flame. */
const isSpark = (one: Mote): boolean => one.kind.type === SPARK_MOTE.type

/** The puffs under `root`, on a screen `height()` pixels tall. */
export function createColouredPuffArt(
  root: THREE.Object3D,
  height: () => number,
  { ptp0, ptp1 }: { ptp0: TimImage | null; ptp1: TimImage | null }
): ColouredPuffArt {
  const sparks = createPuffPool(root, ptp0)
  const puffs = createPuffPool(root, ptp1)
  const look = (one: Mote) => gasSprite(one, height())
  return {
    draw(effects) {
      const motes = effects.flatMap(({ puff, lit }) => (puff !== null && COLOURED.includes(puff.id) ? liveMotes(puff.slots) : lit))
      sparks.draw(motes.filter(isSpark), look)
      puffs.draw(
        motes.filter((one) => !isSpark(one)),
        look
      )
    },
    drawn: () =>
      [...puffs.drawn(), ...sparks.drawn()].map(({ kind, at, age, width }) => ({ at, colour: kind.colour, age, width })),
    dispose() {
      sparks.dispose()
      puffs.dispose()
    }
  }
}
