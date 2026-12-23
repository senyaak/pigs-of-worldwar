// WHERE A SHOT IS AIMED FROM, AND AT — the shot's arm 0x445820's two points,
// one read for a shot and for a heal by 17 or 33 (`ai/shot-arm.md` § Where the
// shot leaves from, § Where the shot is aimed).
//
// The start is the pig's body on foot and the hinge of the mount's barrel
// inside one. Everything the aim works out starts there: the pitch, the
// bearing, the unseen flights and the range the error reads. The round itself
// leaves from the barrel's tip (lib/game/barrel.ts, `barrelTip`).
//
// A record carries its target, and may carry a point the scorer packed: the
// middle of the target and the enemies round it (lib/game/targetPick.ts,
// `crowdMiddle`). With one the shot goes there, but at the target's own
// height; with none, at the target.
//
// Pure: a deed and its target's body in, a place out.

import type { AiFacts } from './ai'
import { bodyPoint } from './aiGround'
import type { ExePoint } from './aimFlight'
import type { Deed } from './lister'

/**
 * **The start words both arms hand the aim** (0x4458A7..0x4459B3, kind
 * 0x20000's 0x4454EB..0x4455C3): the pig's body on foot, the barrel object's
 * position in a building (0x4405D0) and in a vehicle (0x49C560), which is the
 * hinge and not the tip (`ai/mount-pitch.md` § The pitch each mount is
 * handed). It is the hinge as the mount stands when the aim is taken: the
 * mount turns whole afterwards, and the hinge with it.
 *
 * A mount with no barrel writes no start in the exe (0x4405DE, 0x49C56E) and
 * the words keep what the stack held; the pig's body stands in for them
 * (docs/facts/computer-aim.md, the gap there).
 */
export function shotStart(me: Pick<AiFacts['acting'], 'x' | 'y' | 'z' | 'inside'>): ExePoint {
  if (me.inside === null || me.inside.hinge === null) return bodyPoint(me)
  const { x, y, z } = me.inside.hinge
  // Whole words, the height up-positive (0x440603..0x440665).
  return { x: Math.trunc(x), y: Math.trunc(-y), z: Math.trunc(z) }
}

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
