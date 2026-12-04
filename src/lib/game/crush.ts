// A pig wedged in a wall for too long is CRUSHED.
//
// The pig update's own arm, 0x46d79e..0x46d8a4 (`movement/walls.md` in the
// disasm repo): past 250 frames on the wedge clock (`crushed`,
// lib/game/locomotion.ts) it hands the turn on if the pig is the one being
// played (`Game::EndTurn`, 0x46d7bb), plays sound 0x0c at 100/100 at the pig
// (0x46d857), runs the scoreboard with no attacker (`0x467db0(0)`, 0x46d85f),
// raises the kill counters — 0x537f18 when the pig is on the acting pig's side,
// 0x537f14 otherwise — and kills it through the death dispatcher (0x4680e0(2)).
// Not `Pig::TakeDamage`: no blow, no number, and no training-ground floor in
// that arm, so the proving ground crushes too.
//
// What that comes to here: health to nothing, `crushed` for the sound and
// `killed` with no `by` for everything a death already sets going — the turn
// tally (lib/game/battle/listeners.ts), the dying (lib/game/corpses.ts) and,
// when it is the acting pig, the turn handed on the moment the battle sees it
// dead (lib/game/battle/turnEnd.ts, `clockBeat`). The death is the dispatcher's
// KIND 2, the swamp's, whatever the ground: the arm pushes the 2 (0x46D88A /
// 0x46D89C) and jumps straight to the state-7 arm's call (0x46D892 / 0x46D8A4
// → 0x46FB86), so there is no riding and no dying clip — the body burns at once
// and leaves no boots (`damage/remains.md` § Who calls it; `crushed` on the
// `killed`, `dispatchedAtOnce` in lib/game/corpses.ts).
//
// Pure: a pig and its locomotion state in, events out.

import type { Emit } from './events'
import type { Pig } from './game'
import { isDead } from './health'
import { crushed } from './locomotion'
import type { LocomotionState } from './locomotion'

/** Kill `pig` if the wedge clock of the state stepping it has run out. */
export function crushWedged(pig: Pig, state: LocomotionState, emit: Emit): void {
  // A dead pig is not crushed again: the exe's update skips state 6 before it
  // reaches the clock (0x46d767).
  if (!crushed(state) || isDead(pig)) return
  pig.health = 0
  emit({ kind: 'crushed', pig: pig.id, at: { ...pig.position } })
  emit({ kind: 'killed', pig: pig.id, crushed: true })
}
