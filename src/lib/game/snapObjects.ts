// What 34 HOMING MISSILE's target snaps onto when no pig stands within reach
// of the point: the snap's second pass (lib/game/targeting.ts, `snapTarget`).
//
// `[exe]` `weapons/targeting.md` § The snap: only when the pig pass took
// nobody (0x497D45), the snap walks the world's object list and takes the
// bodies of four types — 0x1358 VEHICLE, 0x1359 BUILDING, 0x135A BREAKABLE
// and 0x135B PICKUP (0x497D67..0x497D84) — each by its own position. This is
// that list, as this engine keeps the four apart:
//
// - the buildings and vehicles, where their records stand
//   (lib/game/indoors.ts);
// - the breakable props — the trees, the bushes, the pieces of a house, the
//   training ground's dummies, every record of the breakable class
//   (lib/game/targets.ts) — still standing. A broken one is gone from the
//   exe's list (it is flagged at 0x48DBA0, and the world step breaks and
//   deletes it, 0x4A8985..0x4A899F, `anim/moment-sounds.md` § A thing
//   breaking), and gone from the shared target list the blows splice. One the
//   map's script still holds back is NOT left out: it is on the list from
//   load (`tutorial/ending.md` § What ENDS a training mission), and the pass
//   tests nothing but the body type (0x497D67..0x497D84);
// - the pickups on the ground (lib/game/scenery.ts).
//
// The candidates come by kind, not in the exe's creation order: a tie at
// one flat distance can go the other way (senyaak/pigs-of-worldwar#610).
//
// Pure: the four lists in, candidate points out, game space (Y-down).

import type { Building } from './indoors'
import type { Pickup } from './pickups'
import type { Point } from './pose'
import type { Target } from './targets'

export interface SnapObjectsWorld {
  /** The buildings and vehicles (0x1359, 0x1358). */
  buildings: readonly Building[]
  /** The breakable props still standing (0x135A). */
  breakables: readonly Target[]
  /** The pickups on the ground (0x135B). */
  pickups: readonly Pickup[]
  /** The ground's height at a point, game space — where a pickup rests. */
  height(x: number, z: number): number
}

/** Every body the snap's second pass measures, each by its own position. */
export function snapObjects(world: SnapObjectsWorld): Point[] {
  return [
    ...world.buildings.map((one) => ({ x: one.box.x, y: one.box.bottom, z: one.box.z })),
    ...world.breakables.map((one) => ({ x: one.x, y: one.y, z: one.z })),
    ...world.pickups.map((one) => ({ x: one.x, y: world.height(one.x, one.z), z: one.z }))
  ]
}
