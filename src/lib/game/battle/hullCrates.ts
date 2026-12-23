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
// hull whose driver has room for it: #1669. A crate on the move that meets a hull is
// #814's; the crate of a death match that comes back, and the ring of a drum touched
// under its parachute, which only a death match has, #1653's.

import type { Building } from '../indoors'
import { isDrum } from '../crateBlast'
import type { Pig } from '../game'
import { MAX_SLOTS } from '../inventory'
import type { Obstacle } from '../obstacles'
import type { Point } from '../pose'
import { PickupModel } from '../shadow'
import type { BattleCore } from './core'

/** Where a pickup's centre is now, one coming down included. */
const placeOf = ({ airDrops, scenery }: BattleCore, id: Obstacle['id']): Point | null => {
  const at = scenery.at(id)
  const descent = airDrops.live().find((one) => one.id === id)
  return at === null || descent === undefined ? at : { ...at, y: descent.drop.y }
}

/** Whether the kit is too full for this kind of pickup, whatever is in it: asked of the
 * kind and the slots, before the hand-over (0x466851..0x466878). */
const kitRefuses = (pig: Pig, model: PickupModel, computer: boolean): boolean =>
  pig.carrying.length >= MAX_SLOTS && model !== PickupModel.Health && (model !== PickupModel.Medal || computer)

/** The hull's gather has touched these of the map's things. */
export const meetCrates = (core: BattleCore, hull: Building, met: readonly Obstacle['id'][]): void => {
  const { airDrops, game, indoors, scenery } = core
  for (const id of met) {
    const model = scenery.pickupModel(id)
    if (model === null) continue
    const at = placeOf(core, id)
    if (at === null) throw new Error(`the pickup ${id} is on the map and stands nowhere`)
    scenery.touched(id)
    const descending = airDrops.touched(id)
    const acting = game.currentPig
    const computer = core.computer(game.players.indexOf(game.currentPlayer))
    if (!isDrum(model) && indoors.aboard(hull.id).includes(acting.id)) {
      if (!scenery.holds(id)) {
        if (descending || !kitRefuses(acting, model, computer)) continue
      } else if (scenery.metInPassing(acting, id, { descending, computer })) {
        airDrops.taken(id)
        continue
      }
    }
    airDrops.taken(id)
    scenery.burst(id)
    core.blowCrate(model, at)
  }
}
