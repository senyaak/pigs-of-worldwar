// A BUILDING ITS ROUNDS HAVE FINISHED — it goes on its one next update.
//
// `[exe]` `objects/building-hits.md` § A round and `objects/buildings.md` § The
// update's dead arm, in the disasm repo. A round takes its row off the building in
// the contact's own pass and only marks one left with under a point (0x43F7A8), so
// what else strikes it before its update, the rest of a shotgun's pellets, still
// does. The update then runs the arm a blast's victim runs (0x43FE48): the bang, its
// own blast, one streamer, and its pigs out.
//
// A blast's victim goes from the blast itself (lib/game/blast.ts, `burst`).
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { goUp } from './blast'
import type { BlastWorld } from './blast'
import type { Emit } from './events'
import { wreckCharge } from './wreck'
import type { Wrecks } from './wreck'

/** Every building the step's rounds left dead goes up. Call it once a step, at its
 * end, where the building's update runs; it credits nobody, being nobody's weapon. */
export function wreckBuildings(world: BlastWorld & { buildings: Wrecks }, emit: Emit): void {
  for (const { id, kind, x, y, z } of world.buildings.due()) {
    goUp(id, { x, y, z }, wreckCharge(kind), world, world.buildings, emit)
  }
}
