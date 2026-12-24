// A RECORD THAT CARRIES A COMMAND, built the shape a shipped map stores: for the
// specs of what an object finished sets going (unit/scriptDrop.spec.ts) and of
// what the sergeant says of it (unit/sargeOneVoice.spec.ts).

import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'

/** A breakable record carrying one command: field 14 the opcode, field 15 the
 * wait label low and the value high, field 16 the amount, 25/27 the drop point
 * (the layout 0x4A7130 builds from — `script/notes.md`). */
export const carrier = (
  id: number,
  opcode: number,
  waits: number,
  value: number,
  amount: number,
  at: { x: number; z: number }
): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = 1000 * id
  fields[3] = id
  fields[14] = opcode
  fields[15] = (value << 8) | waits
  fields[16] = amount
  fields[25] = at.x
  fields[27] = at.z
  return objectFromFields('BRIDGE_C', fields)
}
