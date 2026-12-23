// The ramp the plank's specs stand up: a BRID2_S on flat ground.

import { SHAPE_PIECE, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'

/** A shipped BRID2_S's own fields: 512 on every side, field 11 = 1. Field 5 is
 * the yaw, and 0x400 the one that leaves the art as authored (0x48D54C). */
export function bridgeRamp(yaw = 0x400): MapObject {
  const fields = new Int16Array(31)
  fields[1] = 256
  fields[3] = 7
  fields[5] = yaw
  fields[8] = 8
  fields[9] = 8
  fields[10] = 8
  fields[11] = SHAPE_PIECE
  return objectFromFields('BRID2_S', fields)
}
