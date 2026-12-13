// Where a PIG under a canopy comes down: the ground under it, or the top of
// an object it is over — and, on an object, the lift that ends the landing.
//
// `parachute.ts` is one descent onto a floor it is handed; this is which
// floor, for a pig. A crate's descent (lib/game/airDrop.ts) is not a pig's
// and does not come here.
//
// `[exe]` `parachute/object-landing.md` § Landed, 0x4717D0: on an object the
// landing does not put the pig at the ground's height. `Pig::OnHit` clears
// `[pig+0x390]` at its head (0x47739D), so the landing sends it to the lift
// 0x4798B0 (0x471840, 0x4718B1; lib/game/liftClear.ts). And the water's
// landing 0x471BE0 is the landscape callback's pick alone (0x477186,
// `parachute/notes.md` § Landing): a canopy that comes down on an object,
// whatever stands under the object, lands through 0x4717D0, dry.
//
// The object met is the remake's own test, the one a falling body already
// lands on (`Obstruction.roof`, lib/game/locomotion.ts `fly`): the highest
// top at or below the feet, over the ground. The contact stops the feet on
// that face, and the lift then raises them clear of anything else the body
// is in.
//
// Which objects a canopy may land on at all — only the still top, a side or
// a moving body losing the canopy, a pig and the crates their own — is
// senyaak/pigs-of-worldwar#659.

import { liftClear } from './liftClear'
import { restingY } from './locomotion'
import type { Obstruction } from './obstacles'
import { updateDrop } from './parachute'
import type { DropState } from './parachute'
import type { TerrainQuery } from './terrain'

/** What a canopy comes down on, the frame it lands. */
export enum Touchdown {
  /** The landscape: on dry ground 0x4717D0, in water 0x471BE0. */
  Ground = 'ground',
  /** An object's top: 0x4717D0 and its lift, wherever the object stands. */
  Object = 'object'
}

/** The world a canopy comes down in: the landscape and the map's objects. */
export interface CanopyWorld {
  query: TerrainQuery
  obstruction: Pick<Obstruction, 'roof' | 'blocks'>
}

/**
 * One frame of a pig's descent at (x, z). Null while it is still in the air,
 * and after; on the frame it lands, what it landed on, with `drop.y` where
 * its feet then are.
 */
export function descendPig(
  drop: DropState,
  world: CanopyWorld,
  x: number,
  z: number,
  delta: number
): Touchdown | null {
  if (drop.landed) return null
  const ground = restingY(world.query, x, z)
  const roof = world.obstruction.roof(x, z, drop.y)
  const onObject = roof !== null && roof.top < ground
  updateDrop(drop, onObject ? roof.top : ground, delta)
  if (!drop.landed) return null
  if (!onObject) return Touchdown.Ground
  drop.y = liftClear(world.obstruction, x, z, drop.y)
  return Touchdown.Object
}
