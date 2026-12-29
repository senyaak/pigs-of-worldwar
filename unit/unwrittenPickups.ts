// The shipped maps' pickups with nothing written in them: every record of the crate kinds
// whose field 14 is not 19, as the files have it. `[measured]` over the 61 POGs;
// e2e/000/unwritten-pickups.spec.ts holds this list to the installed game's.

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'

export interface UnwrittenPickup {
  map: string
  name: string
  /** Fields 0..16 as stored. */
  fields: readonly number[]
  /** Field 28 where it is not 0, as every other past 16 is. */
  field28?: number
}

/** [x, y, z, id, 0, yaw, 0, type, box z, y, x, shape, handover, flags, 14, 15, 16]. */
export const UNWRITTEN_PICKUPS: readonly UnwrittenPickup[] = [
  { map: 'BAY', name: 'PROPOINT', fields: [9152, 448, 8064, 32, 0, 0, 0, 395, 3, 6, 3, 0, 255, 0x13f, 0, 256, 1] },
  { map: 'CMASS', name: 'CRATE1', fields: [5312, 7650, -6400, 31, 0, 2176, 0, 67, 4, 3, 3, 0, 0, 0x43f, 20, 4864, 1], field28: 5 },
  { map: 'DEMO2', name: 'CRATE4', fields: [-544, 1056, 3392, 60, 0, 3759, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'ICEFLOW', name: 'CRATE4', fields: [11008, 1888, 832, 33, 0, 736, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'ICEFLOW', name: 'CRATE4', fields: [11520, 2912, -11456, 34, 0, 736, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'ICEFLOW', name: 'CRATE4', fields: [11520, 2656, 11520, 35, 0, 752, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'ICEFLOW', name: 'CRATE4', fields: [-544, 1056, 3392, 47, 0, 3759, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'ICEFLOW', name: 'CRATE4', fields: [-8960, 304, -1792, 50, 0, 528, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'ICEFLOW', name: 'CRATE4', fields: [3328, 928, 2816, 51, 0, 1520, 0, 388, 4, 3, 3, 0, 255, 0x13f, 0, 0, 0] },
  { map: 'RIDGE', name: 'CRATE1', fields: [-2304, 1824, 5888, 60, 0, 0, 0, 67, 4, 3, 3, 0, 0, 0x13f, 0, 3584, 2] },
  { map: 'SEPIA1', name: 'CRATE4', fields: [7424, 864, 9472, 71, 0, 528, 0, 388, 4, 3, 3, 0, 4, 0x13f, 0, 0, 0], field28: 4 },
  { map: 'SEPIA1', name: 'CRATE4', fields: [11456, 1696, -9408, 72, 0, 528, 0, 388, 4, 3, 3, 0, 3, 0x13f, 0, 0, 0], field28: 4 },
  { map: 'SEPIA1', name: 'CRATE4', fields: [-10496, 1504, -12032, 73, 0, 1280, 0, 388, 4, 3, 3, 0, 2, 0x13f, 0, 0, 0], field28: 4 },
  { map: 'SEPIA1', name: 'CRATE4', fields: [-11264, 2080, 11520, 74, 0, 1280, 0, 388, 4, 3, 3, 0, 1, 0x13f, 0, 0, 0], field28: 4 },
  { map: 'TWIN', name: 'CRATE2', fields: [12032, 1216, 192, 10, 0, 0, 0, 68, 4, 2, 2, 0, 10, 0x13f, 0, 0, 20] },
  { map: 'TWIN', name: 'CRATE2', fields: [-10624, 1632, -7424, 11, 0, 0, 0, 68, 4, 2, 2, 0, 15, 0x13f, 0, 0, 20] }
]

/** The record itself, `over` its stored fields by index. */
export const recordOf = ({ name, fields, field28 = 0 }: UnwrittenPickup, over: Readonly<Record<number, number>> = {}): MapObject => {
  const all = new Int16Array(FIELD_COUNT)
  all.set(fields)
  all[28] = field28
  for (const [index, value] of Object.entries(over)) all[Number(index)] = value
  return objectFromFields(name, all)
}
