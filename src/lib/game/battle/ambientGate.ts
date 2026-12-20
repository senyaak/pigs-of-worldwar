// NORMAL MODE, the exe's mode 6, as the AMBIENT AIRSHIP's gate asks for it: a
// pig in hand with nothing of its own being played out
// (lib/game/ambientAirships.ts, `objects/airship.md` § Who builds it).
//
// The frame's order has already turned away every other mode by the time this
// runs (lib/game/battle.ts): the opening drop (1), the end of the game (2), the
// lost turn (3), the card at the top of a turn (4), and the waits and watches
// after a blow and at a turn's end (13..16). What is left for this file is the
// stretch those beats do not cover: a weapon used puts the exe in mode 11 until
// the pig's clip has run, then in 13 until everything is still
// (`turns/notes.md`, 0x494570), while the remake goes on driving through both.
//
// Mode 10, the skill menu, sends none either (0x491700..0x491837); the gate
// does not tell it apart yet (docs/todo/ambient-airship.md).

import type { BattleCore } from './core'
import { gesturing } from './waits'

/**
 * Whether the game is in NORMAL MODE at this point of the frame.
 *
 * Not with the turn `spent`: a weapon that ends it, or a blow on the acting pig,
 * leads only to mode 13 (0x494632, 0x494430). Not while a skill that KEEPS the
 * turn is being acted out — a mine or a charge being laid, the healing hands,
 * the jetpack from its press until its pilot is handed back
 * (`weapons/jetpack-let-go.md` § The ride is mode 13) — nor while a carrier's
 * passenger is on his way out, whose clip's end is what lets mode 11 go for 62
 * (0x47CAFE).
 *
 * The TARGETING VIEW is inside it: 34's and 57..59's is mode 6 with the input
 * handed elsewhere, after the gate (0x4916DA). So is the gauge, which the gate
 * asks after by itself.
 */
const normalMode = (core: BattleCore): boolean =>
  !core.state.spent &&
  core.attack.firing() === null &&
  !core.attack.striking() &&
  !gesturing(core) &&
  core.ejects.live() === 0

/** The gate's place in the frame: after the press, as the exe's arm has it
 * (0x491580, then 0x491699). */
export const ambientGate = (core: BattleCore, delta: number): void => {
  if (normalMode(core)) core.ambient.pass(delta, core.attack.charging())
}
