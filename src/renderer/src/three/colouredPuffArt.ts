// THE COLOURED PUFFS, DRAWN: a mad pig's red ear steam and snort and the green of
// a fart, the entries of effects 0x11, 0x12 and 0x24 in the engine's list
// (lib/game/hurtPuff.ts, the snapshot's `effects`); and a lit drum's grey flash and its
// sparks, 0x13 and 0x0A (lib/game/litDrum.ts), added the same way.
//
// Each particle is drawn as every one is, in the image its setter names
// (three/puffPool.ts; `effects/coloured-puffs.md` § The particle, in the disasm repo):
// the grey puff `ptp1` under its own tint (0x486EAF; the flash's 0x486ED7), and a spark
// the flame, `ptp0` (0x486DD3; `effects/lit-drum.md`).
//
// Game space (Y-down), under the battle's converted root.

import type { Effect } from '../../../lib/game/effects'
import { PuffId } from '../../../lib/game/hurtPuff'
import { SPARK_MOTE } from '../../../lib/game/litDrum'
import type { Mote } from '../../../lib/game/motes'
import { liveMotes } from '../../../lib/game/particleSlots'
import type { Point } from '../../../lib/game/pose'
import type { TimImage } from '../api'
import { createPuffPool } from './puffPool'
import type { SquareParts } from './squarePool'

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

const motesOf = ({ puff, lit }: Effect): readonly Mote[] =>
  puff !== null && COLOURED.includes(puff.id) ? liveMotes(puff.slots) : lit

export function createColouredPuffArt(
  parts: SquareParts,
  { ptp0, ptp1 }: { ptp0: TimImage | null; ptp1: TimImage | null }
): ColouredPuffArt {
  const sparks = createPuffPool(parts, ptp0)
  const puffs = createPuffPool(parts, ptp1)
  return {
    draw(effects) {
      sparks.draw(effects, (one) => motesOf(one).filter(isSpark))
      puffs.draw(effects, (one) => motesOf(one).filter((mote) => !isSpark(mote)))
    },
    drawn: () =>
      [...puffs.drawn(), ...sparks.drawn()].map(({ kind, at, age, width }) => ({ at, colour: kind.colour, age, width })),
    dispose() {
      sparks.dispose()
      puffs.dispose()
    }
  }
}
