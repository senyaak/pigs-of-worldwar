// WHERE A MOUNT IS DRAWN FROM — the point its art is drawn at and its barrel
// hangs from, the same point for both.
//
// `[exe]` objects/vehicle-art.md: the frame's object loop sends every vehicle
// (type 0x1358, the table 0x44E5E8 entry 1) to the generic draw 0x45E110, which
// hands the renderer the BODY's position (`[obj+0x18]+4`, 0x45E122) and the
// body's own 3×3 with nothing added: a vehicle's art is drawn at its body's
// centre. A set-down hull's centre is half its depth, 96, over the ground
// (0x49E720, lib/game/hullSetDown.ts), so on flat ground a TANK's art, 198
// below and 195.5 above its centre, stands with its lowest 102 under the ground
// and its top 291.5 over it.
//
// The same body is the point its collider is centred on (lib/game/hullCollider.ts)
// and the mount's position a pig's door, door scan and start-inside scan go to
// (`objects/getting-inside.md`: 0x46A031, 0x469C7B, 0x47D652; lib/game/doorway.ts).
//
// `[exe]` objects/barrels.md, attach 0x43E7B0: the barrel hangs at the
// carrier's position plus the carrier's 3×3 times its row — the same body
// (lib/game/barrel.ts, `barrelTip`), so the round is born at the drawn muzzle.
//
// The remake keeps a hull's footprint as its box (lib/game/obstacles.ts), set
// down with its bottom at the probes' depth under the body (`setDownBox`), so
// the body is that depth over the box's bottom. Anything else — a building, a
// flyer, which are never set down — is drawn at its box's middle, the record's
// stored centre (`boxOf`).
//
// Pure, game space, Y-down.

import { barrelHinge, barrelOf } from './barrel'
import { HULL_SHAPES } from './vehicles'
import { leans } from './hullLean'
import type { Building } from './indoors'
import type { Point } from './pose'

/** The point a mount is drawn at and its barrel hangs from, Y-down: a set-down
 * hull's body, anything else its box's middle, under the box's own x and z. */
export function mountCentre(one: Pick<Building, 'box' | 'mount' | 'kind'>): Point {
  return { x: one.box.x, y: mountHeight(one), z: one.box.z }
}

/** Where a mount's barrel is hung as it now stands (lib/game/barrel.ts,
 * `barrelHinge`), or null for a mount with none. */
export function mountHinge(one: Pick<Building, 'box' | 'mount' | 'kind' | 'lean'>): Point | null {
  const row = barrelOf(one.mount, one.kind)
  return row === null ? null : barrelHinge(mountCentre(one), one.box.turn, row, one.lean)
}

function mountHeight(one: Pick<Building, 'box' | 'mount' | 'kind'>): Point['y'] {
  if (leans(one)) return one.box.bottom - HULL_SHAPES[one.kind].up / 2
  return (one.box.top + one.box.bottom) / 2
}
