// WHERE A ROUND LEAVES FROM when its pig is in a mount, and along what: asked at
// the press (lib/game/attack.ts) and again for each round of a burst, whose
// pillbox has turned by then (lib/game/battle/burst.ts).

import { TIP_LIFT, barrelBearing, barrelOf, barrelTip, carrierHeading, hullHeading, isEmplaced } from '../barrel'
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
 * aimed by (lib/game/barrel.ts).
 *
 * Its MUZZLE EFFECT stands at the tip as drawn, and lies the way the pig faces at the angle
 * the gun is raised above its carrier. That is the round's way out of a building and off a
 * level hull. On a slope it is not: neither angle has the hull's lean in it. `[exe]`
 * `effects/muzzle.md` § The spot and the direction, 0x47CD88's tail: the pig's yaw, which
 * the seat writes (`hullHeading`), and 0x46A960, whose arms for the two mounts are the
 * mount's own angle (0x46A979, 0x46A994). A hand's dart out of a seat takes them too,
 * though it leaves at the pig's own aim. */
export const mountedShot = (
  { indoors, ownAim, sights, query }: Pick<BattleCore, 'indoors' | 'ownAim' | 'sights' | 'query'>,
  pig: Pig
): Mounted | null => {
  const housing = indoors.inside(pig)
  if (!housing) return null
  // …and the pig's OWN weapon out of its own hand, the seat's middle and
  // the pig's own aim (lib/game/seatShot.ts).
  const seat = indoors.seatedAt(pig)
  const row = barrelOf(housing.mount, housing.kind)
  const raised = sights.angle()
  const heading = housing.mount === 'vehicle' ? hullHeading(housing.box, housing.lean) : carrierHeading(housing.box)
  if (seat !== null && pig.holding !== null && !isEmplaced(pig.holding)) {
    const shot = seatShot(pig, seat, housing.id, pig.holding, ownAim.of(pig))
    if (shot === null) return null
    // A mount with no barrel has no angle: it is kept at 0 (0x49B72F..0x49B755).
    return { ...shot, muzzle: { at: shot.from, heading, aim: row === null ? 0 : raised } }
  }
  if (!mountArmed(housing.mount, housing.kind)) return null
  if (!row) return null
  // Born at the drawn muzzle, the hull's lean and all.
  const tip = barrelTip(mountCentre(housing), housing.box.turn, row, raised, housing.lean)
  const from = { ...tip }
  // …and a tip under the ground is put over it (exe: objects/barrels.md,
  // 0x47A198). Y counts DOWN, so under is the larger number.
  const ground = query.height(from.x, from.z)
  if (from.y > ground) from.y = ground - TIP_LIFT
  // …and it leaves the way the barrel points, a hull's lean and all,
  // whatever the pig faces.
  return {
    from,
    ...barrelBearing(housing.mount, housing.box, raised, housing.lean),
    carrier: housing.id,
    muzzle: { at: tip, heading, aim: raised }
  }
}
