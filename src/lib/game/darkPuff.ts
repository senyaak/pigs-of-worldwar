// THE DARK PUFF, effect 6: five dark particles that rise where they are let go.
//
// `[exe]` `effects/jetpack-exhaust.md` § Effect 6 (the disasm repo). A rider who lets go
// of the jetpack leaves one where the pack was (0x435C7F, 0x435CAC); so does a HIDE decoy
// that wears out and passes a left-over on (0x48D8D3, lib/game/hide.ts), and so does a
// crate sent down under a canopy, on its first touch of the ground (0x4663CD) or of a body
// (0x46661E, lib/game/airDrop.ts), and a laid mine as it beds into the ground
// (0x437385, lib/game/mines.ts). Its Init
// 0x4885A7 lays all five at once at the one point, with no velocity and no roll, and it
// has no update arm of its own: the particle loop shakes them apart and lifts them until
// they die together. It reads no parameter row, hangs on nothing, and the pool does not
// keep it.
//
// An entry of the battle's list (lib/game/effectField.ts, `dark`). Pure, game space
// (Y-down), stepped in whole exe frames.

import type { MoteKind } from './motes'
import { layMote, particleAt } from './particleSlots'
import type { ParticleArray } from './particleSlots'
import type { Point } from './pose'

/** The effect's id. */
export const DARK_PUFF_ID = 6

/** Its particle, type 8 (0x486D41): (5,5,5), swelling, rising, twenty frames. Its
 * gravity is the signed byte −5 (`movsx` at 0x48A743). */
export const DARK_MOTE: MoteKind = {
  type: 8,
  size: 3,
  growth: 4,
  ageStep: 5,
  jitter: 20,
  gravity: -5,
  colour: [5, 5, 5],
  brightness: 0x10
}

/** How many: the count table's five for id 6 (0x4885A7 hands 0x48A8B0 `[+0x5C]`). */
export const DARK_MOTES = 5

/** The puff as Init leaves it at `at`. */
export function throwDarkPuff(at: Point, array: ParticleArray): void {
  for (let n = 0; n < DARK_MOTES; n++) layMote(array, () => particleAt(DARK_MOTE, at))
}
