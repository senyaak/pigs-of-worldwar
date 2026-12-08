// EVERY PIG ON THE MAP, ASKED ABOUT ITS DROP POINT — in every mode, as the
// exe's world step re-files every moving body that has entered another tile
// (0x4A8A4E..0x4A8AD8, `script/move-to-objective.md`). What a pig's arrival
// runs is its marker's command (lib/game/moveObjective.ts), through the
// scenery that keeps the script (lib/game/scenery.ts, `moved`).

import type { BattleCore } from './core'

/** Hand every pig a map fielded, with the record it was built from, to the
 * scenery's tile watch. */
export const watchObjectives = (core: BattleCore): void => {
  for (const pig of core.everyone()) {
    // Off the map: nothing of it is re-filed any more.
    if (pig.gone) continue
    const record = core.game.recordOf(pig.id)
    if (record === null) continue
    core.scenery.moved(pig, record)
  }
}
