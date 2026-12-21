// NORMAL MODE, the exe's mode 6, as the AMBIENT AIRSHIP's gate asks for it: a
// pig in hand with nothing of its own being played out
// (lib/game/ambientAirships.ts, `objects/airship.md` § Who builds it). What
// normal mode is, is lib/game/battle/normalMode.ts's.

import type { BattleCore } from './core'
import { normalMode } from './normalMode'

/** The gate's place in the frame: after the press, as the exe's arm has it
 * (0x491580, then 0x491699). */
export const ambientGate = (core: BattleCore, delta: number): void => {
  if (normalMode(core)) core.ambient.pass(delta, core.attack.charging())
}
