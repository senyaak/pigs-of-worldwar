// A PIG IN THE AIR AGAINST THE GROUND: its box's corners (lib/game/boxGround.ts), how far
// they lift it, and what of the ground its speed is answered with.
//
// `[exe]` `movement/pig-ground-step.md` in the disasm repo. The last thing a frame's sweep
// asks (0x4076C5): 0x40E6D0 on the pig's own box, which never turns (lib/game/pigBox.ts).
// It is a contact whichever way the pig is going, up as well as down.
//
// **Two places are asked, not one.** The ground's normal and the tile's pair are taken at
// the contact, the mean of the sunk corners (0x40E936..0x40E986), and are here; the tile
// the landing is judged by — blocked, water, a mine — is the one under the pig's own
// centre (0x476D30..0x476E4C), and is the flight's (lib/game/locomotion.ts, `touchDown`).
//
// The normal is a unit one here; the exe's, shorter across the grid, is #943.
//
// Pure, game space, Y-down.

import { groundMaterial } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { groundBox } from './boxGround'
import type { GroundUnder } from './boxGround'
import type { Oriented, Vec } from './orientedBox'
import { pigBoxOn } from './pigBox'
import type { TerrainQuery } from './terrain'

/** The box's axes as the exe has them, its y up: what puts the four corners at the feet
 * first in the corner walk (0x405810), which ends at the first one off the map. */
const UNTURNED: Oriented['axes'] = [
  { x: 1, y: 0, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 }
]

/** The ground a pig in the air has sunk into. */
export interface PigOnGround {
  /** How far up it is put: the deepest corner's depth less 1, or 0 under a depth of 2
   * (0x40E875..0x40E88C). */
  lift: number
  /** The ground's normal at the contact (0x40E936..0x40E94D). */
  normal: Velocity
  /** …and what the ground is made of there: the tile's pair, or a wall's (0x40E986). */
  material: Bounciness
}

/** What a pig with its feet at `feet` has sunk into of the `ground` it comes to rest on;
 * null in the clear. */
export function pigOnGround(query: TerrainQuery, feet: Vec, ground: GroundUnder): PigOnGround | null {
  const met = groundBox({ ...pigBoxOn(feet), axes: UNTURNED }, ground, true)
  if (met === null) return null
  const x = Math.trunc(met.point.x)
  const z = Math.trunc(met.point.z)
  return {
    lift: met.lift,
    normal: query.normal(x, z),
    material: groundMaterial(query.tileType(x, z), !query.walkable(x, z))
  }
}
