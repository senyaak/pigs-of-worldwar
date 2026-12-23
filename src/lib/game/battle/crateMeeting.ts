// A PIG IN THE AIR MEETS A CRATE THAT LIES: it takes it on the way, whoever's turn it is,
// or, with a full kit, comes to rest on top of it.
//
// `[exe]` `turns/drop-and-shove.md` § A pig dead in the middle, `objects/vehicle-touch.md`
// § On the ground, in the disasm repo. Every step an awake body is paired with whatever its
// box is in, whether the two approach or not (0x4078AF..0x407A6C), and the crate's own
// answer hands it to any pig whose body is in the physics, in any state (0x416867,
// 0x466788..0x466825, 0x4668AD). So a pig the hold throws out of a crate it stands in
// (lib/game/battle/dropAndShove.ts) takes it with the first step of its hop, and one a
// blast throws takes what it flies through.
//
// The one pig not asked here is the acting one while it is driven: its own step collects
// what it reaches, on its feet or off them (lib/game/battle/driving.ts).
//
// A pig with fifteen skills is refused a weapon crate (0x466851..0x466880), and the crate
// is then a body in its way (0x477798..0x4777E2). `[gap]` Of that only the settle is built:
// touched on its top at under 25 a frame, the pig stops and is lifted out of it. The crate
// has no box in the flight's world nor in the walking one (#1226), so a faster pig flies
// through it where it bounces in the exe (0x411620, `movement/pig-contact.md`), a crate
// taken turns nobody aside, and a pig put on top is on the ground again with
// the first step its own turn is played.

import { frameStart } from '../airStep'
import { BOUNCE_CUTOFF } from '../ballistics'
import { contactNormal } from '../boxContact'
import { LANDS_ON } from '../canopyContact'
import type { Pig } from '../game'
import { ANIM, COUNTED_RUNNING } from '../locomotion'
import type { LocomotionState } from '../locomotion'
import { orientedOf } from '../obstacles'
import { pigBoxOn } from '../pigBox'
import { reached } from '../pickups'
import type { Pickup } from '../pickups'
import { outOfPhysics } from './bodies'
import type { BattleCore } from './core'
import { stop } from './flightTouch'

/** Every crate on the ground that `flyer`, its flight just stepped, is in now. */
export const meetCrates = (core: BattleCore, flyer: Pig, flight: LocomotionState): void => {
  if (flight.airborne === null || outOfPhysics(core)(flyer)) return
  const { airDrops, game, scenery } = core
  // One still coming down meets the pig by its own step (lib/game/fallingCrates.ts).
  const falling = new Set(airDrops.live().map(({ id }) => id))
  const computer = core.computer(game.players.findIndex(({ pigs }) => pigs.includes(flyer)))
  for (const crate of scenery.remaining()) {
    if (falling.has(crate.id) || !reached(crate, flyer.position)) continue
    if (scenery.metInPassing(flyer, crate.id, { descending: false, computer })) continue
    // A promotion point it is refused is not come down on either (0x4777A1..0x4777BF).
    if (crate.kind === 'crate') settleOn(core, flyer, flight, crate)
  }
}

/** How many of its frames a flight has ended when the pig's own side first answers: the
 * hold only throws the pig (0x47DDBC), and its update makes it FLYING after that step's
 * contacts (0x46D1EE, 0x4A8955, 0x4A8982). */
const ANSWERS_FROM = 2

/**
 * **The settle on a crate it is refused** (0x4711D8, 0x47123A): as the last frame ended it
 * touched the crate's top (the gate 0x479AD0) at under 25, so it stops there, at once and
 * without a get-up to wait for, and is lifted clear. It gets up in clip 10.
 */
const settleOn = (core: BattleCore, pig: Pig, flight: LocomotionState, crate: Pickup): void => {
  const { airborne } = flight
  if (airborne === null || airborne.frame === undefined) return
  if ((airborne.counted ?? COUNTED_RUNNING) - COUNTED_RUNNING < ANSWERS_FROM) return
  const { at, speed } = frameStart(pig.position, airborne.frame)
  const normal = contactNormal(pigBoxOn(at), orientedOf(crate.body))
  if (speed >= BOUNCE_CUTOFF || normal === null || -normal.y < LANDS_ON) return
  pig.position = at
  stop(core, pig, flight)
  Object.assign(flight, pig.position, { airborne: null, spin: 0, clip: ANIM.LAND, commit: true })
}
