// A PIG IN THE AIR MEETS A CRATE THAT LIES: it takes it on the way, whoever's turn it is.
//
// `[exe]` `turns/drop-and-shove.md` § A pig dead in the middle, `objects/vehicle-touch.md`
// § On the ground, in the disasm repo. Every step an awake body is paired with whatever its
// box is in, whether the two approach or not (0x4078AF..0x407A6C), and the crate's own
// answer hands it to any pig in any state (0x466788..0x466825, 0x4668AD). So a pig the hold
// throws out of a crate it stands in (lib/game/battle/dropAndShove.ts) takes it with the
// first step of its hop, and one a blast throws takes what it flies through.
//
// The one pig not asked here is the acting one while it is driven: its own step collects
// what it reaches, on its feet or off them (lib/game/battle/driving.ts).
//
// `[gap]` A crate has no box in the flight's world (#1226). In the exe the physics answers
// the touch before either owner is asked (0x411620, `movement/pig-contact.md`), so a pig
// that comes at a face bounces off it, the crate taken or not, and a full kit thrown out of
// a crate's middle is put on top at once (0x4711D8, 0x4798B0). Here it flies through. Dead
// over the middle its hop is plumb, so it comes down in the crate and hops again: on the
// proving ground no crate comes back round such a pig (`turnStarted`, lib/game/scenery.ts).

import type { Pig } from '../game'
import type { LocomotionState } from '../locomotion'
import { reached } from '../pickups'
import type { BattleCore } from './core'

/** Every crate on the ground that `flyer`, its flight just stepped, is in now. */
export const meetCrates = (core: BattleCore, flyer: Pig, flight: LocomotionState): void => {
  if (flight.airborne === null) return
  const { airDrops, game, scenery } = core
  // One still coming down meets the pig by its own step (lib/game/fallingCrates.ts).
  const falling = new Set(airDrops.live().map(({ id }) => id))
  const computer = core.computer(game.players.findIndex(({ pigs }) => pigs.includes(flyer)))
  for (const crate of scenery.remaining()) {
    if (falling.has(crate.id) || !reached(crate, flyer.position)) continue
    scenery.metInPassing(flyer, crate.id, { descending: false, computer })
  }
}
