// WHERE A ROUND LEAVES FROM when its pig is in a mount, and along what: asked at
// the press (lib/game/attack.ts) and again for each round of a burst, whose
// pillbox has turned by then (lib/game/battle/burst.ts).

import { TIP_LIFT, barrelBearing, barrelOf, barrelTip, isEmplaced } from '../barrel'
import type { Mounted } from '../barrel'
import type { Pig } from '../game'
import { mountCentre } from '../mountCentre'
import { mountArmed } from '../mounts'
import { seatShot } from '../seatShot'
import type { BattleCore } from './core'

/** The mount's shot for this pig, or null on foot and in a mount that has none.
 *
 * An EMPLACED gun is the MOUNT's, so its round is born at the tip of the mount's
 * barrel rather than at the hand bone, tilted with the same sights the shot is
 * aimed by (lib/game/barrel.ts). */
export const mountedShot = (
  { indoors, ownAim, sights, query }: Pick<BattleCore, 'indoors' | 'ownAim' | 'sights' | 'query'>,
  pig: Pig
): Mounted | null => {
  const housing = indoors.inside(pig)
  if (!housing) return null
  // …and the pig's OWN weapon out of its own hand, the seat's middle and
  // the pig's own aim (lib/game/seatShot.ts).
  const seat = indoors.seatedAt(pig)
  if (seat !== null && pig.holding !== null && !isEmplaced(pig.holding)) {
    return seatShot(pig, seat, housing.id, pig.holding, ownAim.of(pig))
  }
  if (!mountArmed(housing.mount, housing.kind)) return null
  const row = barrelOf(housing.mount, housing.kind)
  if (!row) return null
  const tilt = sights.angle()
  // Born at the drawn muzzle, the hull's lean and all.
  const from = barrelTip(mountCentre(housing), housing.box.turn, row, tilt, housing.lean)
  // …and a tip under the ground is put over it (exe: objects/barrels.md,
  // 0x47A198). Y counts DOWN, so under is the larger number.
  const ground = query.height(from.x, from.z)
  if (from.y > ground) from.y = ground - TIP_LIFT
  // …and it leaves the way the barrel points, a hull's lean and all,
  // whatever the pig faces.
  return { from, ...barrelBearing(housing.mount, housing.box, tilt, housing.lean), carrier: housing.id }
}
