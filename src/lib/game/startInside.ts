// THE PIGS THAT OPEN THE LEVEL INSIDE — a pillbox's gunner, a tent's commandos.
//
// `[exe]` `objects/getting-inside.md` § Some pigs start inside: a spawn marker's
// field 28 bit 5 (lib/game/spawns.ts, `startsInsideAt`) becomes the pig's
// `[+0x3C0]`, and once the map is placed `Map::Load`'s tail (0x4A6842) calls
// 0x47D4E0, which walks every pig with that byte set (0x47D4F5) and puts it in
// the NEAREST building or vehicle:
//
// - nearer than 0x1000 = 4096, strictly (the best starts there, 0x47D584, and
//   only a smaller distance replaces it, 0x47D633 and 0x47D702);
// - the buildings first and then the vehicles, so a building wins a tie
//   (0x47D577..0x47D63E, 0x47D644..0x47D70D);
// - measured the way the door scan measures, each coordinate truncated and then
//   the straight line through all three, height included (0x4AE390 into
//   0x44E850), between the pig's position and the mount's;
// - with no capacity and no side test, no clip and no glide.
//
// Nothing in range and the pig stays where its marker put it (0x47D767).
//
// Over the 61 shipped maps twenty markers on eight maps carry the bit, every one
// finds a building of its own, none further than 1347 away, and none a vehicle
// (`start-inside.py`). The vehicle half is the same loop over the other list, so
// it is here too: the rule is one rule.
//
// Pure, game space (Y-down) like the rest of lib/game.

import { scanDistance } from './doorScan'
import { mountCentre } from './mountCentre'
import { originY } from './body'
import type { Building, Indoors } from './indoors'
import type { LocomotionState } from './locomotion'
import type { Pig } from './game'
import type { Point } from './pose'

/** Nothing this far or further is boarded: the sweep's best distance starts here
 * (0x47D584). */
export const START_REACH = 0x1000

/**
 * The mount a pig standing at `from` starts inside, or null when none is nearer
 * than `START_REACH`. Every building is asked before any vehicle, and only a
 * strictly nearer one replaces the best, so the first of two at the same
 * distance keeps it.
 */
export function startingMount(from: Point, mounts: readonly Building[]): Building | null {
  let best: Building | null = null
  let nearest = START_REACH
  for (const mount of [
    ...mounts.filter((one) => one.mount === 'building'),
    ...mounts.filter((one) => one.mount === 'vehicle')
  ]) {
    const distance = scanDistance(from, mountCentre(mount))
    if (distance >= nearest) continue
    nearest = distance
    best = mount
  }
  return best
}

/**
 * Put every pig whose marker asks for it inside its starting mount. Run once,
 * after the pigs stand on their markers and before the first frame.
 *
 * @param footingOf what the pig is standing on at its marker — what a door hands
 *   back if it comes out (lib/game/indoors.ts).
 */
export function seatAtStart(
  pigs: readonly Pig[],
  starting: ReadonlySet<Pig['id']>,
  indoors: Indoors,
  footingOf: (pig: Pig) => LocomotionState
): void {
  for (const pig of pigs) {
    if (!starting.has(pig.id)) continue
    // The pig's own body origin, which is what the exe's position is: the same
    // point the door scan measures from (lib/game/indoors.ts, `reachable`).
    const from = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    const mount = startingMount(from, indoors.all())
    if (mount === null) continue
    indoors.seat(pig, mount, footingOf(pig))
  }
}
