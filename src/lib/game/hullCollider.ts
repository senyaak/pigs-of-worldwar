// A VEHICLE'S COLLIDER is centred on its body, not on its record box's middle.
//
// `[exe]` objects/vehicle-collision.md § The body and its box: a vehicle has ONE
// body and ONE collider, the box class 0x4BC070 resized per kind
// (0x499CB7..0x499D88) into the half-extents `HULL_SHAPES` holds, centred on the
// body. § Setting the hull down: 0x49E720 puts a ground hull's body half its
// depth, `up/2` = 96, over the highest ground under its probes. So on flat
// ground a set-down hull's collider, `up` = 192 each way about the body, reaches
// 96 under the ground and 288 over it (`objects/vehicle-art.md`, the table's
// "box bottom 96 under") — not 0 to 384, the record's box.
//
// The body is the point the hull is drawn at (lib/game/mountCentre.ts): a
// set-down hull's, `up/2` over its record box's bottom; a flyer's, never set
// down, its record box's middle. The same box is what the hull's own sweep
// meets the world with (lib/game/hullBody.ts) and what every toucher meets it
// as in the collision world (lib/game/obstacles.ts, `vehicleBodyOf`).
//
// Pure, game space, Y-down.

import type { HullPose } from './hullBody'
import type { Building } from './indoors'
import { mountCentre } from './mountCentre'
import type { Obstacle, ObstaclePose } from './obstacles'
import { HULL_SHAPES } from './vehicles'
import type { HullShape } from './vehicles'

/** The vehicle a collider is asked of: its record box, class, kind and lean. */
type Vehicle = Pick<Building, 'box' | 'mount' | 'kind' | 'lean'>

/** The collider's top and bottom, Y-down: its kind's `up` each way about the
 * body's centre `body`. */
export const colliderSpan = (body: number, shape: HullShape): Pick<Obstacle, 'top' | 'bottom'> => ({
  top: body - shape.up,
  bottom: body + shape.up
})

/** Where the hull's collider is: centred on its body, at its yaw and lean — the
 * pose its own sweep and another hull's meet it at (lib/game/hullBody.ts). */
export function colliderPose(one: Vehicle): HullPose {
  return {
    ...mountCentre(one),
    turn: one.box.turn,
    pitch: one.lean.pitch,
    roll: one.lean.roll
  }
}

/** The vehicle's body in the collision world where it now stands: its kind's
 * box about its body, at its yaw and lean (`ObstacleField.moveTo`). */
export function colliderBox(one: Vehicle): ObstaclePose {
  const centre = mountCentre(one)
  return {
    x: centre.x,
    z: centre.z,
    turn: one.box.turn,
    ...colliderSpan(centre.y, HULL_SHAPES[one.kind]),
    tilt: { pitch: one.lean.pitch, roll: one.lean.roll }
  }
}
