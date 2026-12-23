// A VEHICLE'S BOX MEETS A CRATE: the pig whose turn it is takes it if it is aboard, and
// otherwise the crate goes up.
//
// `[exe]` `objects/vehicle-touch.md` § The crate, the pickup's `OnHit` 0x4664F0 with a
// vehicle for the toucher. The hull's gather hands it over inside its own sweep
// (0x49E913), so any gather does: a driven hull's, a settling one's, one's in the air.
// Nothing is written on the hull. A crate never outlives the touch, so the frame the
// hull lost to it is the only one (§ Does the hull stop?). In order:
//
// 1. a drum goes up, whoever is aboard (0x4667DB..0x4667ED → 0x46691B);
// 2. with the acting pig not on the hull's own list, the crate goes up
//    (0x466808..0x46682F; 0x49A680 walks `[veh+0x80]` for `[[game+0x4FC]+0x10]`). Whose
//    side the hull is, and whether the machine plays it, is not asked;
// 3. a pig with fifteen skills gets no weapon crate, not even of one it holds, and a
//    computer's no promotion point either (0x466851..0x466878): it goes up (0x466888).
//    A health crate is taken whatever the kit;
// 4. otherwise it is the PIG's: the skill into its own fifteen slots, the health into
//    its own (0x4668AD → 0x465420).
//
// One still under its parachute is let down by the touch as by any body's, and there the
// kit is not asked: the pig gets the hand-over and the crate is gone (0x4665B1..0x4666BE).
//
// `[gap]` A pickup with nothing written in it, which the exe rolls a gift for, stops the
// hull whose driver has room for it: #1669. The crate of a death match that comes back,
// and the ring of a drum touched under its parachute, which only a death match has, are
// #1653's.
//
// A crate on the move that meets a hull is the same touch (0x4A8955): thrown
// (lib/game/wokenCrates.ts) or coming down (lib/game/fallingCrates.ts).

import type { Building } from '../indoors'
import { isDrum } from '../crateBlast'
import type { Pig } from '../game'
import { MAX_SLOTS } from '../inventory'
import type { Obstacle } from '../obstacles'
import { PickupModel } from '../pickupModel'
import type { BattleCore } from './core'

/** Whether the kit is too full for this kind of pickup, whatever is in it: asked of the
 * kind and the slots, before the hand-over (0x466851..0x466878). */
const kitRefuses = (pig: Pig, model: PickupModel, computer: boolean): boolean =>
  pig.carrying.length >= MAX_SLOTS && model !== PickupModel.Health && (model !== PickupModel.Medal || computer)

/** This vehicle and this one of the map's things have touched, whichever of them moved.
 * Whether it was a pickup and is gone. */
export const vehicleMeetsPickup = (core: BattleCore, hull: Building['id'], id: Obstacle['id']): boolean => {
  const { airDrops, game, indoors, scenery } = core
  const model = scenery.pickupModel(id)
  if (model === null) return false
  scenery.touched(id)
  const descending = airDrops.touched(id)
  const acting = game.currentPig
  const computer = core.computer(game.players.indexOf(game.currentPlayer))
  if (!isDrum(model) && indoors.aboard(hull).includes(acting.id)) {
    if (!scenery.holds(id)) {
      if (descending || !kitRefuses(acting, model, computer)) return false
    } else if (scenery.metInPassing(acting, id, { descending, computer })) {
      airDrops.taken(id)
      return true
    }
  }
  core.blowPickup(id)
  return true
}

/** The hull's gather has touched these of the map's things. */
export const meetCrates = (core: BattleCore, hull: Building, met: readonly Obstacle['id'][]): void => {
  for (const id of met) vehicleMeetsPickup(core, hull.id, id)
}
