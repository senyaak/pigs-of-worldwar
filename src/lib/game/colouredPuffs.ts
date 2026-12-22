// THE COLOURED PUFFS: effects 0x11 (a mad pig's ear steam), 0x12 (its snort) and
// 0x24 (a fart), and the list of them running in the battle.
//
// `[exe]` `effects/coloured-puffs.md` in the disasm repo. Each is the grey puff of
// lib/game/hurtPuff.ts — the same Init arm (0x488C57), five particles of type 0x12
// from one spot, drifting, rising and swelling — with an update arm of its own
// (0x48ABB8) that writes the particles' colour over every frame and, for 0x11
// alone, slows their ageing (0x48ACB6). So the ears' steam lives twenty frames and
// the others seven.
//
// The jitter rolls the battle's stream, three draws a particle a frame, as the
// exe's rolls its one `rand` (0x48A6D6..0x48A735). Nothing in the battle waits for
// a puff, so this list is beside the effect field (lib/game/effectField.ts) and
// not in it, whose `busy()` holds the beat after a blow.
//
// Who lets one go is lib/game/madPuffs.ts and lib/game/fart.ts, announced as
// `puffed`; how it is drawn is three/colouredPuffArt.ts.
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { FRAME_SECONDS } from './ballistics'
import { HURT_PUFF_MOTE, advanceHurtPuff, beginHurtPuff, hurtPuffSpent } from './hurtPuff'
import type { HurtPuff } from './hurtPuff'
import type { MoteKind } from './motes'
import type { Point } from './pose'
import type { Random } from './random'

/** The effects, by the exe's own ids. */
export enum PuffId {
  EarSteam = 0x11,
  Snort = 0x12,
  Fart = 0x24
}

/** Type 0x12's particle as the update arm leaves it for each effect: the colour
 * out of its pairs (0x48AC3A..0x48ACAF), red (15, 0, 3), red (15, 0, 0) and green
 * (0, 15, 0), and 0x11's age step of 5 in place of the type's 15 (0x48ACB6). */
export const COLOURED_PUFFS: Record<PuffId, MoteKind> = {
  [PuffId.EarSteam]: { ...HURT_PUFF_MOTE, colour: [15, 0, 3], ageStep: 5 },
  [PuffId.Snort]: { ...HURT_PUFF_MOTE, colour: [15, 0, 0] },
  [PuffId.Fart]: { ...HURT_PUFF_MOTE, colour: [0, 15, 0] }
}

export interface ColouredPuffs {
  /** A pig let one go here, every particle setting off with `drift` a frame. */
  lay(puff: PuffId, at: Point, drift: Point): void
  /** Step them all. After whatever lays them, so that a puff takes its first step
   * in the step that made it, as the exe's does (`effects/child-first-update.md`). */
  update(delta: number): void
  /** Everything up, the oldest first: what a renderer draws. */
  all(): readonly HurtPuff[]
}

export function createColouredPuffs(random: Random): ColouredPuffs {
  let live: HurtPuff[] = []
  /** Exe frames owed and not stepped yet. */
  let carry = 0

  return {
    lay: (puff, at, drift) => void live.push(beginHurtPuff(at, drift, COLOURED_PUFFS[puff])),
    update(delta) {
      carry += delta / FRAME_SECONDS
      while (carry >= 1 - 1e-9) {
        carry -= 1
        for (const puff of live) advanceHurtPuff(puff, random)
        live = live.filter((puff) => !hurtPuffSpent(puff))
      }
    },
    all: () => live
  }
}
