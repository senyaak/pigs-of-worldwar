// THE TURN A RECORD STANDS AT — how a POG record's stored yaw becomes the turn
// about the vertical its art, its box and, for a vehicle, its hull are given.
//
// Pure. The turn is the model's own: its +x points along `(cos turn, −sin turn)`
// in game (x, z) (lib/game/obstacles.ts, `Obstacle.turn`).

import { modelRotationY } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import type { Obstacle } from './obstacles'
import { vehicleKind } from './vehicles'

/**
 * **A vehicle is turned by its yaw NEGATED, everything else by the yaw itself**,
 * each less a quarter.
 *
 * `[exe]` `objects/getting-inside.md` § What `yaw` is differs by class: the
 * constructors turn the record's field 5 differently before handing it to the
 * matrix builder 0x4A95A0. A building's turns it into `F − 0x400` (0x43F3A3),
 * which is `modelRotationY`, the turn `objects/placement.md` measured off the art
 * of every other record too. A vehicle's (0x499870, every vehicle record of a
 * map) turns it into `−0x400 − F` (0x499C76..0x499C89, `objects/vehicle-yaws.md`
 * § Field 5 is the yaw). Every shipped vehicle is stored at a yaw of its own
 * (`objects/vehicle-yaws.py`), so on BAY, OASIS, SNAKE and the generated levels
 * the two turns differ.
 */
export function recordTurn(object: Pick<MapObject, 'name' | 'yaw'>): Obstacle['turn'] {
  if (vehicleKind(object.name) !== null) return -object.yaw - Math.PI / 2
  return modelRotationY(object.yaw)
}
