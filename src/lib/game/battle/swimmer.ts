// WHO SWIMS — a pig in the water is one the ground update put there, and a pig
// inside a building or a vehicle has none: states 3 and 4 leave its update before
// it (`objects/inside-update.md`, 0x46D74F..0x46D761). So one in a mount that
// stands on a water tile is not in the water, wears no swim and may act.

import type { Pig } from '../game'
import { ANIM, inWater } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import type { BattleCore } from './core'

/** Whether this pig is in the water where it is. */
export const swims = ({ indoors, query }: BattleCore, pig: Pig): boolean =>
  !indoors.holdsBody(pig) && inWater(query, pig.position.x, pig.position.z, pig.position.y)

/** The footing under a mount's pig, taken out of the water its tile is. */
export const dryInside = (loco: LocomotionState): void => {
  if (!loco.swimming) return
  loco.swimming = false
  if (loco.clip === ANIM.SWIM) loco.clip = ANIM.IDLE
}
