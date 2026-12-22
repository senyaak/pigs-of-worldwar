// A PIG'S BODY MEETING THE GROUND sets off the mine in the tile under it.
//
// The exe has two ways a pig finds a buried mine. The tread (0x46BFD9,
// lib/game/battle/driving.ts) is a pig on its feet, inside the movement update a
// flying pig never runs. The other is the pig's own landscape contact, slot +0x50
// of its vtable (0x476D30, `movement/walk-contacts.md` § The ground): every touch
// of the pig's body on the landscape runs it, a thrown or falling pig coming down
// included (`weapons/wet-mine-tiles.md`, 0x476D30). It reads the mine bit of the
// tile under the body's centre (0x476D62, 0x476DF2) BEFORE the flight dispatch
// that lands or bounces the pig (0x4770D0), and on a mine it does what the tread
// does: the click, the mine's projectile at the tile's middle, the tile cleared
// (0x4770A9; `weapons/tripped-mine.md` § Four births). It asks no `IsInWater`
// first (0x476D30..0x477030), so a touch on a wet tile counts too.
//
// So a pig thrown across a minefield sets off each mine tile it TOUCHES, on the
// frame it touches it: the first contact, and every bounce after. The air above
// a tile is not a contact. A pig coming down on an object's top is the object's
// contact, `Pig::OnHit` 0x477390 through slot +0x54 (0x4A8B4C;
// `movement/pig-onhit.md`), none of whose arms reads the tile's byte.
//
// Measured for #195, at the commit LIBERATE's throw was seen on: GINGER, thrown at
// a grenade's knock, first touches tile 41,35, a mine, and the remake set it off
// only once the get-up had run down, by the tread, nine frames after the touch.
//
// Pure, like the rest of lib/game.

import type { Pig } from './game'
import type { LocomotionState } from './locomotion'
import type { Mines } from './mines'
import { TrippedBy } from './trippedMine'
import type { Emit } from './events'

/**
 * The ground contact `state`'s flight made this frame, if it met the LANDSCAPE —
 * an `impact` not on an object's top, or a water arm — sets off a live mine in
 * the tile under the pig. Reads the records without clearing them, so it runs
 * BEFORE whatever spends them (lib/game/falling.ts `chargeLanding`).
 */
export function tripOnContact(
  pig: Pig,
  state: LocomotionState,
  mines: Pick<Mines, 'tread'>,
  emit: Emit
): void {
  const landscape = (state.impact !== null && !state.impact.onObject) || state.waterArm !== null
  if (!landscape) return
  if (mines.tread(pig.position.x, pig.position.z, TrippedBy.Pig)) {
    emit({ kind: 'mineTripped', at: { ...pig.position } })
  }
}
