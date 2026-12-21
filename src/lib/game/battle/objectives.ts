// EVERY PIG ON THE MAP, ASKED ABOUT ITS DROP POINT — in every mode, as the
// exe's world step re-files every moving body that has entered another tile
// (0x4A8A4E..0x4A8AD8, `script/move-to-objective.md`). What a pig's arrival
// runs is its marker's command (lib/game/moveObjective.ts), through the
// scenery that keeps the script (lib/game/scenery.ts, `moved`).
//
// Once a crate or a medal is made the arm calls the settle beat (0x4A7A2E,
// 0x4A7C72; lib/game/battle/settleBeat.ts) and, after the sergeant's line and
// the clock hold the scenery already answers for, has the pig whose turn it is
// whistle: `Pig::React(14)` (0x4A7CCE; lib/game/turnReact.ts).

import { ARRIVAL_WHISTLE } from '../turnReact'
import type { BattleCore } from './core'
import { beginSettle } from './settleBeat'

/** `Pig::React(14)` on `[[game+0x4FC]+0x10]`, the pig whose turn it is
 * (0x4A7CBF..0x4A7CCE): clip 0x50 for three passes, and the whistle. */
const whistle = (core: BattleCore): void => {
  const pig = core.game.currentPig
  core.anim.replay(pig, ARRIVAL_WHISTLE.clip, ARRIVAL_WHISTLE.passes)
  core.emit({ kind: 'dropWhistled', pig: pig.id })
}

/** Hand every pig a map fielded, with the record it was built from, to the
 * scenery's tile watch. */
export const watchObjectives = (core: BattleCore): void => {
  for (const pig of core.everyone()) {
    // Off the map: nothing of it is re-filed any more.
    if (pig.gone) continue
    const record = core.game.recordOf(pig.id)
    if (record === null) continue
    if (core.scenery.moved(pig, record) === null) continue
    beginSettle(core)
    whistle(core)
  }
}
