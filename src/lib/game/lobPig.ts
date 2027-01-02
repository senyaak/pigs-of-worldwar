// A PIG IN THE AIR AS A THROWN LOB BOUNCES OFF IT: both take the push.
//
// `[exe]` 0x4139B0, its awake arm (0x413A44..0x413FEB; `weapons/fire/lob-pig-touch.md`):
// the closing speed is the two's relative one, the pair the two bodies' multiplied,
// and both masses divide the impulse. The lob takes it whole, travel and spin; the pig
// the other way over its own mass, in its travel alone (0x4122E0).
//
// A pig on its feet is asleep and none of this is asked: it is a wall to the lob
// (lib/game/lobs.ts, `pigsStruck`).
//
// Pure, game space (Y-down), units a second as a lob's.

import type { Bounciness, Velocity } from './ballistics'
import { PROJECTILE_MASS } from './contactResponse'
import type { Touch } from './contactResponse'
import { answerContact } from './grenade'
import type { Lobbed } from './grenade'
import { PIG_MASS } from './pigContact'

/** A body of the pig's class in the air, which has no spin: a pig jumping, falling,
 * thrown or just out of its canopy, or a vehicle thrown (lib/game/battle/lobbedThing.ts). */
export interface AwakeMover {
  velocity(): Velocity
  /** Its pair, as its touches so far have left it. */
  material(): Bounciness
  /** The contact, whether or not the two were closing: its velocity after it. */
  struck(velocity: Velocity): void
}

/** A pig whose body is in the physics; `awake` null for one on its feet. */
export interface PigBody {
  awake: AwakeMover | null
}

/** The contact of `shot` with `pig`: the lob's half answered, the pig's handed over. A
 * vehicle's mass is a pig's (`movement/projectile-contact.md` § The pairs a projectile
 * meets). */
export function givePig(shot: Lobbed, touch: Touch, pair: Bounciness, pig: AwakeMover): void {
  const velocity = pig.velocity()
  const before = { x: shot.vx, y: shot.vy, z: shot.vz }
  answerContact(shot, touch, pair, { velocity, mass: PIG_MASS })
  const share = PROJECTILE_MASS / PIG_MASS
  pig.struck({
    x: velocity.x - (shot.vx - before.x) * share,
    y: velocity.y - (shot.vy - before.y) * share,
    z: velocity.z - (shot.vz - before.z) * share
  })
}
