// NORMAL MODE, the exe's mode 6: a pig in hand with nothing of its own being
// played out — what the AMBIENT AIRSHIP's gate asks for
// (lib/game/battle/ambientGate.ts) and a settle beat opens its wait from
// (lib/game/battle/settleBeat.ts).
//
// The frame's order has already turned away every other mode by the time this
// runs (lib/game/battle.ts): the opening drop (1), the end of the game (2), the
// lost turn (3), the card at the top of a turn (4), and the waits and watches
// after a blow and at a turn's end (13..16). What is left for this predicate is the
// stretch those beats do not cover: a weapon used puts the exe in mode 11 until
// the pig's clip has run, then in 13 until everything is still
// (`turns/notes.md`, 0x494570), while the remake goes on driving through both.
// The skill menu is the other: mode 10, which its opening writes (0x492A7B,
// `turns/kept-turn.md` § Mode 10 and its speech), whose arm 0x491700..0x491837
// has the sound block and no airship (`objects/airship.md` § Who builds it),
// while the remake's battle is in its frame all the same.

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
 * (0x47CAFE). Not with the SKILL MENU up, `state.skillMenu`, the exe's mode 10
 * (0x491700).
 *
 * The TARGETING VIEW is inside it: 34's and 57..59's is mode 6 with the input
 * handed elsewhere, after the gate (0x4916DA). So is the gauge, which the gate
 * asks after by itself.
 */
export const normalMode = (core: BattleCore): boolean =>
  !core.state.spent &&
  !core.state.skillMenu &&
  core.attack.firing() === null &&
  !core.attack.striking() &&
  !gesturing(core) &&
  core.ejects.live() === 0

/**
 * Whether the game is below mode 11 — the turn being played: no wait, watch or
 * card of the battle's stands, and the pig has nothing of its own being played
 * out. For what is asked outside the frame's order, which `normalMode` rests on.
 */
export const belowEleven = (core: BattleCore): boolean => {
  const { state } = core
  return (
    state.aftermath === null &&
    state.walkAway === null &&
    state.wade === null &&
    state.settle === null &&
    state.sarge === null &&
    state.hurtWatch === null &&
    state.missed === null &&
    state.ending === null &&
    normalMode(core)
  )
}
