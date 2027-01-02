// THE DOOR'S CLIP AS THE BATTLE REMEMBERS IT: whose it is, and every word of it
// forgotten when the clip is cut (lib/game/battle/doors.ts runs it).

import { barrelBearing, barrelOf } from '../barrel'
import type { Bearing } from '../barrel'
import { advanceCarry } from '../doorway'
import type { Pig } from '../game'
import { flies } from '../hullLean'
import type { BattleCore } from './core'
import type { BattleState } from './state'

/** Whether this pig is on its way through a door: climbing in, or on the leap
 * out. */
export const inTheDoor = (state: BattleState, pig: Pig): boolean =>
  state.climbing === pig || (state.leaving !== null && state.leaving.pig === pig)

/** The pig the camera's handlers take for the acting one: the turn's, and in the
 * ending the one the last handover came to (0x4A23F1..0x4A23F7;
 * lib/game/game.ts, `pigAtTheEnd`). */
const cameraPig = ({ game, state }: Pick<BattleCore, 'game' | 'state'>): Pig => state.endingPig ?? game.currentPig

/** Whether the acting pig has a building or a vehicle for a carrier, `[pig+0x170]`:
 * from the climb's first frame (0x46A2BB, 0x469FB4) to the end of the way out
 * (0x47CB25, 0x47C8C6). */
export const actingCarried = (core: Pick<BattleCore, 'game' | 'indoors' | 'state'>): boolean => {
  const pig = cameraPig(core)
  return core.indoors.inside(pig) !== null || inTheDoor(core.state, pig)
}

/**
 * Which way the barrel of the acting pig's vehicle points, or null while the pig is in
 * no vehicle that has one: what camera mode 4 looks along (three/chase.ts).
 *
 * `[exe]` mode 4 asks for the acting pig's state 3, a pig in a vehicle, and for a
 * barrel on its carrier (0x4A23FA..0x4A2415), which a TANK and an AM_TANK have
 * (lib/game/barrel.ts), and takes the barrel's own heading (0x4A2444, 0x43EB70). The
 * state is written as the climb in ends (0x47CAA7) and goes as the way out ends
 * (0x47C8BC): so not on the climb in, and all the way out.
 */
export const actingBarrel = (core: Pick<BattleCore, 'game' | 'indoors' | 'state'>): Bearing['heading'] | null => {
  const { indoors, state } = core
  const pig = cameraPig(core)
  const leaving = state.leaving !== null && state.leaving.pig === pig ? state.leaving.from : null
  const mount = indoors.inside(pig) ?? leaving
  if (mount === null || mount.mount !== 'vehicle' || barrelOf(mount.mount, mount.kind) === null) return null
  return barrelBearing(mount.mount, mount.box, mount.tilt, mount.lean).heading
}

/** Whether this pig is on its climb to a flying airship, and nothing has thrown
 * it: carried by the glide alone (`offItsFeet`, lib/game/doorway.ts). */
export const climbingToAirship = (state: BattleState, pig: Pig): boolean =>
  state.climbing === pig && !state.climbThrown && state.climbingInto !== null && flies(state.climbingInto)

/**
 * One frame of the glide, over whatever the walk made of the footing.
 *
 * It is over with the clip's second marker, and the pig is held where it ended for
 * the rest of the clip, whose end forgets the glide: its body is out of the physics,
 * climbing IN from the arm on (0x46A3F4, 0x46A0ED) and climbing OUT until the toggle
 * puts it back (0x47CB2E..0x47CB34), so nothing drops it to the ground or a roof on the
 * way (`objects/getting-inside.md`).
 */
export const glideOn = (state: BattleState, delta: number): void => {
  if (state.carry !== null) advanceCarry(state.carry, state.loco, delta)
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
