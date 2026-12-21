// THE PER-TURN PASS, 0x4703A0, on the pig whose turn it is: the disguise, the
// tent, the freeze and the poison (`turns/top-of-turn-pass.md` in the disasm
// repo). The handover runs it in the ordinary game and on a lost turn
// (lib/game/battle/handover.ts); under SELECT PIG it runs when the side's pig
// is picked (0x491524, 0x4927FD; lib/game/battle/selection.ts).

import type { Pig } from '../game'
import type { BattleCore } from './core'

export const turnPass = (core: BattleCore, pig: Pig): void => {
  const { hides, indoors, freeze, poison } = core
  // **THE DISGUISE DROPS AT THE TOP OF THE PIG'S OWN TURN** — the same
  // per-turn pass the poison rides (0x470425 in 0x4703A0): a round of
  // cover, no more (lib/game/hide.ts).
  hides.turnStarted(pig)
  // **AND THE TENT PAYS OUT, BEFORE THE POISON DOES.** The same per-turn
  // pass again, and this is the FIRST thing in it (0x4703BD, ahead of the
  // status tick at 0x47040A): a pig that spent its turn inside a MASH tent
  // wakes at full health, a MEDIC tent gives it fifty back, and everything
  // else it might be standing in gives nothing (lib/game/buildings.ts,
  // `buildingHeal`). The order matters where both apply — a poisoned pig in
  // a MASH tent is topped up and then pays its ten.
  indoors.turnStarted(pig)
  // **THE FREEZE THAWS**, next in the same pass (0x4703D2..0x470403, after
  // the tent at 0x4703BD and before the poison at 0x47040A): the pig whose
  // slot this is has paid its one turn (lib/game/freeze.ts). Not under SELECT
  // PIG, whose thaw is the round count's (0x4703C8..0x4703D0).
  freeze.turnStarted(pig)
  // **THE POISON BITES AT THE TOP OF THE PIG'S OWN TURN** — the exe's
  // per-turn pass (0x4703A0, lib/game/poison.ts): ten points, before the
  // card, so the health the announcement reads is the health the turn
  // starts on. Under eleven it dies right here — the FAQ's "dies the moment
  // it takes its turn".
  poison.turnStarted(pig)
}
