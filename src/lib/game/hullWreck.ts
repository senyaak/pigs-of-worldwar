// A VEHICLE'S DEATH THROES — what a wrecked ground hull does on its one frame.
//
// `[exe]` `objects/vehicle-wreck.md` § The wreck, in the disasm repo. Every road
// through the vehicle's update (0x49A800) ends at one test of the wreck state
// (0x49ABB9); at 3 the arm plays the bang (E_1 at volume 100, pitch 90,
// 0x49AC56), raises its blast (0x49ACC3) and one grey streamer after it
// (0x49ACFD, effect 2), and marks itself finished (0x49AFE5).
// The finish (0x49A190) runs the record's command (0x49A1BA → 0x4AA170) and puts
// every pig inside out (0x46A5B0, the building's putter-out), and the destructor
// (0x499F40) takes the hull off the map with its barrel. The blast sweeps on the
// effect's own first update, when everyone who was inside is out: so it catches
// them.
//
// The hull's health, and what made it a wreck, are lib/game/hullDamage.ts. What a
// manual says of it: "it's best to abandon a vehicle before it is destroyed. Its
// death throes can cause you a large amount of damage."
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { goUp } from './blast'
import type { BlastWorld, Charge } from './blast'
import type { Emit } from './events'
import { blastReach } from './grenade'
import type { Wrecks } from './wreck'

/**
 * **THE BLAST A GROUND HULL GOES UP IN**: `[exe]` 0x49ACC3, 0x487AD0 with id 0x43,
 * radius 0x800, force 0x5DC and damage 0x1400 (0x49AC88) — forty points at the
 * core, reaching as far as a BIG_GUN's wreck, the grenade's picture (parameter
 * row 0). Its radius runs through the divisor every other blast's does
 * (lib/game/grenade.ts, `blastReach`).
 *
 * `quiet`: the bang is the hull's own E_1, carried by the `wrecked` event; id
 * 0x43 plays nothing of its own (`effects/system.md`).
 */
export const HULL_WRECK: Charge = {
  damage: 0x1400,
  reach: blastReach(0x800),
  effect: 0x43,
  force: 0x5dc,
  quiet: true
}

/**
 * **Every hull wrecked since the last step goes**, in the order the exe's own
 * frame runs it: the bang and the record's command (`wrecked`, whose listener
 * takes the art and the box off the map and owes the command, 0x49A1BA), its
 * blast and its one streamer made, every pig inside put out where it sits (the
 * finish, `Wrecks.finish`), the hull off every list (`Hulls.due`), and THEN its
 * blast's sweep, which catches them (lib/game/blast.ts, `goUp`). Nobody's
 * weapon, so it credits nobody.
 *
 * Call it once a step, where the hull's update runs: `[exe]` a blast or a round
 * hurts the hull in the effect's or the contact's own pass, and the hull's next
 * update makes the wreck (0x49ABB9).
 */
export function wreckHulls(world: BlastWorld & { buildings: Wrecks }, emit: Emit): void {
  for (const one of world.buildings.hulls.due()) {
    goUp(one.hull.id, { ...one.at }, HULL_WRECK, world, world.buildings, emit)
  }
}
