// THE AIRSHIPS IN THE AIR AS THE DOOR SCAN MEETS THEM — each one a vehicle of
// kind 5 on the exe's one vehicle list, with a door like a TANK's.
//
// `[exe]` `objects/airship-boarding.md` (the disasm repo): the vehicle scan walks
// every vehicle on `[0x537F70]` and skips kind 6 alone (0x46C742), so an AIRSHIP1
// is tested as any hull is: its distance through all three axes under 1024, room
// for one (0x46C7ED), and the pig in the 256 square or facing it. Both sorts are
// offered here, the skills' and the battle's own; what keeps a pig out of the
// second is its height alone, 0x1200 over the map's highest ground (0x4706CF).
//
// `lib/game/indoors.ts` scans these beside the map's mounts and keeps who is on
// each one's list. Nothing else that walks the mounts sees them: an airship is
// not driven, leaned, wetted or priced by the computer.
//
// Pure, game space (Y-down), like the rest of lib/game.

import { modelRotationY } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import { AIRSHIP_KIND } from './airship'
import type { AirshipView } from './airships'
import { colliderSpan } from './hullCollider'
import { levelLean } from './hullLean'
import type { Building } from './indoors'
import { mountMagazine } from './mounts'
import type { ObstaclePose } from './obstacles'
import { HULL_SHAPES } from './vehicles'

/** AIRSHIP1's collider, the constructor's resize for kind 5 (0x499D5B). */
const SHAPE = HULL_SHAPES[AIRSHIP_KIND]

export interface FlyingMounts {
  /** Every airship in the air, where it now is. */
  all(): readonly Building[]
  /** This airship's mount, or null for one no scan has met: nobody is on it. */
  of(ship: AirshipView['id']): Building | null
}

/** Where its box is now: about its body, turned as its hull is (0x49CE1C,
 * 0x49CB25). */
const poseOf = (ship: AirshipView): ObstaclePose => ({
  x: ship.x,
  z: ship.z,
  turn: modelRotationY(ship.heading),
  ...colliderSpan(ship.y, SHAPE)
})

const mountOf = (ship: AirshipView, id: Building['id']): Building => {
  const { x, z, turn, top, bottom } = poseOf(ship)
  return {
    id,
    mount: 'vehicle',
    kind: AIRSHIP_KIND,
    box: { id, x, z, turn, top, bottom, halfX: SHAPE.along, halfZ: SHAPE.across, sloped: false },
    tilt: 0,
    lean: levelLean(),
    onGround: false,
    flight: null,
    magazine: mountMagazine('vehicle', AIRSHIP_KIND),
    motorKeys: new Set()
  }
}

/**
 * @param ships every airship in the air, each under a name no other has: the
 *   strikes' count up from 0, the ambient ones' down from −1
 *   (lib/game/ambientAirships.ts).
 * @param claimId the id the next object the battle makes takes
 *   (lib/game/scenery.ts), so an airship's is no record's.
 */
export function createFlyingMounts(
  ships: () => readonly AirshipView[],
  claimId: () => MapObject['id']
): FlyingMounts {
  const known = new Map<AirshipView['id'], Building>()
  return {
    all() {
      const up = ships()
      const names = new Set(up.map((ship) => ship.id))
      for (const id of [...known.keys()]) if (!names.has(id)) known.delete(id)
      return up.map((ship) => {
        let mount = known.get(ship.id)
        if (mount === undefined) {
          mount = mountOf(ship, claimId())
          known.set(ship.id, mount)
        } else Object.assign(mount.box, poseOf(ship))
        return mount
      })
    },
    of: (ship) => known.get(ship) ?? null
  }
}
