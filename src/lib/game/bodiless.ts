// WHICH OF A MAP'S RECORDS HAVE NO BODY, whatever box they carry.
//
// Every kind-0 record gets its box (`movement/sweep.md`, 0x406BB0), but two
// classes' constructors then set bit 0 of the body's `[body+0x44]`, which takes
// it out of the physics: no sweep of the step meets it, and no blast's sweep
// takes it as a candidate (0x406A3F; `movement/pairing.md` § The bits a body
// carries). So a pig, a vehicle and a round pass through it and a blast never
// hurts it, though it is drawn and on the object list like the rest.
//
// The bit is the KIND's, not the size's: a lamp post, a chimney, a wall's
// corner post or a piston one unit square keeps its body.
//
// Pure data.

import type { MapObject } from '../formats/pog'

const BODILESS: ReadonlySet<MapObject['name']> = new Set([
  // The breakable constructor's arm 30 (0x48D457, the bit at 0x48D46B;
  // `objects/breakable-box.md` § The switch), kinds 104..109.
  'FLOWERS', 'FLOWERS2', 'FLOWERS3', 'GRASS', 'GRASS1', 'GRASS2',
  // The animals' constructor (0x4387A2..0x4387A5; `objects/animals.md` § What
  // touches an animal: nothing). The shipped maps place the FISH alone.
  'FISH', 'BYRD2', 'BEE', 'BUTTFLY'
])

/** Whether this model stands on the map with no body. */
export const isBodiless = (name: MapObject['name']): boolean => BODILESS.has(name.toUpperCase())
