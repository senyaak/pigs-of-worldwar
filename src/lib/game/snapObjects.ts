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
// - the pickups not yet collected (lib/game/scenery.ts), one the script still
//   holds back included, at the spot its record put it: the loader builds it
//   at the record's x, y, z and only hides it, so it is on the list from load
//   (`script/notes.md` § A held-back object is on the object list all the
//   time, 0x4A5BD9..0x4A5BF6, 0x4A5C42), and the pass reads neither the placed
//   flag nor the hidden bit (`weapons/targeting.md` § The snap, 0x497D67).
//
// **They come in the exe's creation order**, which is what breaks a tie: the
// walk runs from the list's head and its strict test keeps the first of two
// at one flat distance (the `jge` at 0x497E23). The list is
// in creation order — its one insert, the base constructor 0x4A7DB0, appends —
// and a map's objects are made in POG record order whatever their class, the
// objects the battle makes after every one of them, in the order it makes
// them (`objects/load-order.md`). This engine's ids say exactly that: a map
// object's is its record's 1-based place (lib/formats/pog.ts), and a crate
// the battle makes takes the next id past every record's
// (lib/game/scenery.ts), so the candidates are ordered by id.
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
  /** The pickups not yet collected, a held-back one included (0x135B). */
  pickups: readonly Pickup[]
  /** Where a pickup the map's script still holds back stands — its record's
   * own spot — or null for one on the ground. */
  heldAt(id: number): Point | null
  /** The ground's height at a point, game space — where a pickup rests. */
  height(x: number, z: number): number
}

/** Every body the snap's second pass measures, each by its own position, in
 * the order the exe made them. */
export function snapObjects(world: SnapObjectsWorld): Point[] {
  const listed: { id: number; at: Point }[] = [
    ...world.buildings.map((one) => ({ id: one.id, at: { x: one.box.x, y: one.box.bottom, z: one.box.z } })),
    ...world.breakables.map((one) => ({ id: one.id, at: { x: one.x, y: one.y, z: one.z } })),
    ...world.pickups.map((one) => ({
      id: one.id,
      at: world.heldAt(one.id) ?? { x: one.x, y: world.height(one.x, one.z), z: one.z }
    }))
  ]
  return listed.sort((a, b) => a.id - b.id).map((one) => one.at)
}
