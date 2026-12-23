// THE TURN A RECORD STANDS AT — how a POG record's stored yaw becomes the turn
// about the vertical its art, its box and, for a vehicle, its hull are given.
//
// Pure. The turn is the model's own: its +x points along `(cos turn, −sin turn)`
// in game (x, z) (lib/game/obstacles.ts, `Obstacle.turn`).

import { modelRotationY } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import type { Obstacle } from './obstacles'
import { pickupModelOf } from './pickupModel'
import { vehicleKind } from './vehicles'

/**
 * **A vehicle is turned by its yaw NEGATED less a quarter, a pickup by the yaw as
 * it is, everything else by the yaw less a quarter.**
 *
 * `[exe]` `objects/getting-inside.md` § What `yaw` is differs by class: the
 * constructors turn the record's field 5 differently before handing it to the
 * matrix builder 0x4A95A0. A building's turns it into `F − 0x400` (0x43F3A3),
 * which is `modelRotationY`, the turn `objects/placement.md` measured off the art
 * of the props too (0x48D51F). A vehicle's (0x499870, every vehicle record of a
 * map) turns it into `−0x400 − F` (0x499C76..0x499C89, `objects/vehicle-yaws.md`
 * § Field 5 is the yaw). Every shipped vehicle is stored at a yaw of its own
 * (`objects/vehicle-yaws.py`), so on BAY, OASIS, SNAKE and the generated levels
 * the two turns differ.
 *
 * `[exe]` `movement/turned-bodies.md` § The other classes: a pickup's, a crate, a
 * drum or a promotion point, is handed field 5 as it stands (0x4A5BD5, 0x4A5BF0) and
 * takes nothing off it (0x46443A..0x46444D). One the battle makes is turned by its
 * maker instead (lib/game/scenery.ts).
 */
export function recordTurn(object: Pick<MapObject, 'name' | 'yaw'>): Obstacle['turn'] {
  if (vehicleKind(object.name) !== null) return -object.yaw - Math.PI / 2
  if (pickupModelOf(object.name) !== null) return object.yaw
  return modelRotationY(object.yaw)
}
