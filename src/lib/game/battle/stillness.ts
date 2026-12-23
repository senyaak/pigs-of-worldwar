// THE WAIT FOR THE FIELD TO COME TO REST before the turn-end pass: mode 13's at
// the end of a turn (0x495240) and mode 14's after each dying (0x495340). One
// wait for both here: the swimmers make for the shore in either, everything
// still moving holds it, and it is over on fifteen quiet frames
// (0x4952BC, 0x49539C; `turns/aftermath.md`).

import { WALK_AWAY_QUIET, beginWalkAway } from '../walkAway'
import type { BattleCore } from './core'

/** Start the wait; `walkAwayBeat` (lib/game/battle/turnEnd.ts) runs it and ends
 * it in the pass. */
export const beginStillness = (core: BattleCore): void => {
  const { query, anim, drowning, walkHome, emit, everyone, state } = core
  state.walkAway = beginWalkAway(
    {
      pigs: everyone,
      query,
      soaked: drowning.soaked,
      outside: walkHome.outside,
      riding: core.indoors.holdsBody,
      wear: (pig, clip) => anim.setClip(pig, clip),
      emit
    },
    WALK_AWAY_QUIET
  )
}
