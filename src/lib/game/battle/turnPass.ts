// THE PER-TURN PASS, 0x4703A0, on the pig whose turn it is: the tent, the
// freeze, the poison and the disguise, in the exe's order
// (`turns/top-of-turn-pass.md` in the disasm repo).
//
// WHEN it runs is by the turn. An ordinary one's comes the frame after START OF
// TURN ends (0x48FE8C, `newTurnBeat` below): a pig poisoned or in a tent has
// its card on the health it ended its last turn with. A lost turn, which has no
// START OF TURN, gets it at the handover (0x48F91F, 0x48F946;
// lib/game/battle/handover.ts), and under SELECT PIG it runs when the side's pig
// is picked (0x491524, 0x4927FD; lib/game/battle/selection.ts). The battle's
// first turn has none (0x4703A8): no handover came before it.

import type { Pig } from '../game'
import { isDead } from '../health'
import { noTally } from '../sergeant'
import type { BattleCore } from './core'
import { endTurnBeat } from './turnEnd'

export const turnPass = (core: BattleCore, pig: Pig): void => {
  const { hides, indoors, freeze, poison } = core
  // **THE TENT PAYS OUT, BEFORE THE POISON DOES**: the FIRST thing in the
  // pass (0x4703BD, ahead of the status tick at 0x47040A). A pig that spent
  // its turn inside a MASH tent is back at full health, a MEDIC tent gives it
  // fifty, and everything else it might be standing in gives nothing
  // (lib/game/buildings.ts, `buildingHeal`). The order matters where both
  // apply: a heal takes the poison off (0x4680A6), one of nothing on a pig at
  // its ceiling too, so a poisoned pig in the tent pays no ten. One over its
  // ceiling is not healed, and pays.
  indoors.turnStarted(pig, core.afflicted(pig))
  // **THE FREEZE THAWS**, next (0x4703D2..0x470403): the pig whose slot this
  // is has paid its one turn (lib/game/freeze.ts). Not under SELECT PIG, whose
  // thaw is the round count's (0x4703C8..0x4703D0).
  freeze.turnStarted(pig)
  // **THE POISON BITES** (0x47040A, lib/game/poison.ts), if the tent has not
  // cured it: ten points, and a pig under eleven dies of it right here.
  poison.turnStarted(pig)
  // **THE DISGUISE DROPS**, last (0x470425): a round of cover, no more
  // (lib/game/hide.ts).
  hides.turnStarted(pig)
}

/**
 * **THE NEW-TURN BLOCK**, once a turn that is played: the first frame START OF
 * TURN is over, ahead of the turn's clock and of anything that drives the pig
 * (0x48FD3E..0x48FEA9, before the clock's at 0x48FEAE). True when it ended the turn.
 *
 * First the sergeant's counts are cleared, all of them (0x48FD92..0x48FDBC;
 * lib/game/sergeant.ts, `TurnTally`): whatever died at a death site since the
 * last remark, under his line or under the card, is no part of this turn. A corpse
 * left lying on land is not in them yet: this turn's own pass finds it (0x4977C8).
 * The battle's first turn and one under SELECT PIG clear them too, and have no pass
 * here.
 *
 * Then the pass. **A PIG IT KILLS HAS HAD ITS CARD**: the block asks for the end of
 * the turn in the same frame (0x48FEA1..0x48FEA9). Only a pig on more than ten points
 * and under eleven gets here — on ten or fewer it lost its turn at the handover
 * (lib/game/missedTurn.ts, `missesTurn`; docs/facts/exe-fixes.md) — or one the
 * sudden death struck down to a point after the handover had looked at it.
 */
export const newTurnBeat = (core: BattleCore): boolean => {
  const { game, state } = core
  if (!state.newTurn || game.starting) return false
  state.newTurn = false
  state.tally = noTally()
  if (game.selectPig || game.handovers === 0) return false
  const pig = game.currentPig
  // One killed under its card has nothing to be paid, and the clock's beat ends
  // its turn.
  if (isDead(pig)) return false
  turnPass(core, pig)
  if (!isDead(pig)) return false
  endTurnBeat(core)
  return true
}
