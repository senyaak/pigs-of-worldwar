// THE DOOR'S CLIP AS THE BATTLE REMEMBERS IT: whose it is, and every word of it
// forgotten when the clip is cut (lib/game/battle/doors.ts runs it).

import { advanceCarry } from '../doorway'
import type { Pig } from '../game'
import { flies } from '../hullLean'
import type { BattleState } from './state'

/** Whether this pig is on its way through a door: climbing in, or on the leap
 * out. */
export const inTheDoor = (state: BattleState, pig: Pig): boolean =>
  state.climbing === pig || (state.leaving !== null && state.leaving.pig === pig)

/** Whether this pig is on its climb to a flying airship, and nothing has thrown
 * it: carried by the glide alone (`offItsFeet`, lib/game/doorway.ts). */
export const climbingToAirship = (state: BattleState, pig: Pig): boolean =>
  state.climbing === pig && !state.climbThrown && state.climbingInto !== null && flies(state.climbingInto)

/**
 * One frame of the glide, over whatever the walk made of the footing.
 *
 * It is over with the clip's second marker, and a pig climbing IN is held where
 * it ended for the rest of the clip: the IN arm took its body out of the physics
 * (0x46A3F4, 0x46A0ED), so nothing drops it to the ground on the way
 * (`objects/getting-inside.md`).
 */
export const glideOn = (state: BattleState, delta: number): void => {
  if (state.carry === null) return
  if (!advanceCarry(state.carry, state.loco, delta) && state.climbing === null) state.carry = null
}

/** The climb or the leap forgotten where it is, all but the door's skill in
 * hand: whether that is still shot is the cutter's to say. */
export const dropDoorClip = (state: BattleState): void => {
  state.climbing = null
  state.climbingInto = null
  state.climbThrown = false
  state.leaving = null
  state.carry = null
  state.doorstep = null
}
