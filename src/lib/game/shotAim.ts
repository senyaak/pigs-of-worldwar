// WHERE A SHOT IS AIMED — the shot's arm 0x445820's aim point, one read for a
// shot and for a heal by 17 or 33 (`ai/shot-arm.md` § Where the shot is aimed).
//
// A record carries its target, and may carry a point the scorer packed: the
// middle of the target and the enemies round it (lib/game/targetPick.ts,
// `crowdMiddle`). With one the shot goes there, but at the target's own
// height; with none, at the target.
//
// Pure: a deed and its target's body in, a place out.

import type { Deed } from './lister'

/** A place in the world, its height the soles' (Y-down), as `FieldPig`'s. */
interface Place {
  x: number
  y: number
  z: number
}

/**
 * **The point the arm hands the aim**: the record's `+0x14` for x and z with
 * the target's body's height when flag 8 of `+0x10` is set
 * (0x445A00..0x445A57), else the target's body (0x445A61..0x445ADF). The point
 * is the think's; the height is the target's as it now stands.
 */
export const shotGoal = (deed: Pick<Deed, 'point'>, target: Place): Place =>
  deed.point === null ? target : { x: deed.point.x, y: target.y, z: deed.point.z }
