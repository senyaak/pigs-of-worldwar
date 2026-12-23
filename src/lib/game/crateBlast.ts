// A CRATE OR A DRUM GOING UP: which blast it is, by what stood there.
//
// `[exe]` `objects/vehicle-touch.md` § The crate's blast 0x465200 (the disasm repo). It
// is called with the crate and nothing else: the crate is out of the physics first
// (0x46528F), its blast is an effect like any (0x487AD0) and nobody's weapon, and its
// noise is the call's own. The crate's script command runs as it leaves the map, as a
// collected one's does (lib/game/scenery.ts, `burst`).
//
// The exe calls it from every way a pickup goes up (lib/game/pickupBlow.ts): a round, a
// blast and a drum's fuse (lib/game/pickupDamage.ts), a vehicle's touch
// (lib/game/battle/hullCrates.ts), the edge of the map (lib/game/wokenCrates.ts).
//
// It goes off in the middle of the turn's own play, and nothing in it ends the turn or
// opens the wait after a weapon's use, so the battle opens none (`unwatched`).
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { burst } from './blast'
import type { BlastWorld, Charge } from './blast'
import type { Emit } from './events'
import { blastReach } from './grenade'
import { PickupModel } from './pickupModel'
import type { Point } from './pose'

/** A weapon crate, a health crate, a promotion point: range 0x400, force 0x640, 0xF00
 * of damage, 30 points, in the grenade's fireball, id 0x57 (0x4653A0..0x4653B7). */
export const CRATE_BLAST: Charge = {
  damage: 0xf00,
  reach: blastReach(0x400),
  effect: 0x57,
  force: 0x640,
  quiet: true,
  unwatched: true
}

/** A DRUM: range 0x800, force 0x960, 0x2580 of damage, 75 points, in the TNT's picture,
 * id 0x59 (0x4652D1..0x4652E2). */
export const DRUM_BLAST: Charge = {
  damage: 0x2580,
  reach: blastReach(0x800),
  effect: 0x59,
  force: 0x960,
  quiet: true,
  unwatched: true
}

/** Whether it is an oil drum of either kind, 4 or 5, which nobody ever collects. */
export const isDrum = (model: PickupModel): boolean => model === PickupModel.Drum || model === PickupModel.Drum2

export interface CrateBlastWorld extends BlastWorld {
  /** One POISON cloud at this point, nobody's, off the poison canister's own row
   * (0x465314..0x465322; lib/game/gas.ts, `loose`): what a DRUM2 goes up in. */
  cloud(at: Point): void
}

/** A pickup of this model goes up, its centre at `at`; it is off the map already. */
export function blowCrate(model: PickupModel, at: Point, world: CrateBlastWorld, emit: Emit): void {
  emit({ kind: 'crateBurst', at: { ...at }, drum: isDrum(model) })
  if (model === PickupModel.Drum2) world.cloud(at)
  else burst(at, model === PickupModel.Drum ? DRUM_BLAST : CRATE_BLAST, world, emit)
}
