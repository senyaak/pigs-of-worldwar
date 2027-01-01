// A THING A THROWN LOB COMES OFF: a building, something that stands, or something on the
// move, which takes its half of the push.
//
// `[exe]` `movement/projectile-contact.md`. A building keeps a pair of its own
// (0x43F339..0x43F356). Anything else at rest is a wall of the lob's OWN material: the
// pair is the lob's twice over, and the thing is not touched (0x413192..0x4131EF,
// 0x4139E2..0x413A3F). One that is awake brings its own pair, its speed and its mass:
//
// - a loose piece of scenery or a pickup turns as well (0x4131F4..0x413983), and takes
//   its half whole in its travel and by its fading share in its spin (0x4104E0;
//   lib/game/propBody.ts, `pushProp`);
// - a vehicle that has been thrown takes it as a pig in the air does, in its travel alone
//   (0x413A44..0x413FEB; lib/game/lobPig.ts). One parked or driven is at rest.
//
// Pure, game space (Y-down). A lob's units are a second's, a piece's a frame's.

import { FRAME_SECONDS } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { PROJECTILE_MASS, product } from './contactResponse'
import type { Inertia, Touch } from './contactResponse'
import { answerContact } from './grenade'
import type { Lobbed } from './grenade'
import type { AwakeMover } from './lobPig'
import type { Vec } from './orientedBox'
import { BUILDING_MATERIAL } from './pigContact'
import { inertiaOf, propBoxAt, pushProp } from './propBody'
import type { PropBody } from './propBody'

/** What a lob can push: a pig or a vehicle in the air, or a piece or a pickup awake. */
export type AwakeThing = AwakeMover | PropBody

/** One of the map's boxes or a crate, as a lob meets it. */
export interface ThingBody {
  building: boolean
  /** Null for one at rest. */
  awake: AwakeThing | null
}

/** What stands, and is no building. */
export const AT_REST: ThingBody = { building: false, awake: null }

export const isProp = (awake: AwakeThing): awake is PropBody => 'make' in awake

/** The pair a lob of material `own` comes off it with (0x41362C..0x413639). */
export function pairOff(own: Bounciness, { building, awake }: ThingBody): Bounciness {
  if (building) return product(own, BUILDING_MATERIAL)
  if (awake === null) return product(own, own)
  return product(own, isProp(awake) ? awake.make.material : awake.material())
}

/** The contact of `shot` with a piece or a pickup awake, at `point`: both halves answered. */
export function giveProp(shot: Lobbed, touch: Touch, point: Vec, pair: Bounciness, prop: PropBody, inertia: Inertia): void {
  const a = (v: Velocity, by: number): Velocity => ({ x: v.x * by, y: v.y * by, z: v.z * by })
  const turning = inertiaOf(propBoxAt(prop, prop.half), prop.make.mass)
  const lever = { x: point.x - prop.x, y: point.y - prop.y, z: point.z - prop.z }
  const before = { x: shot.vx, y: shot.vy, z: shot.vz }
  answerContact(
    shot,
    touch,
    pair,
    {
      velocity: a(prop.velocity, 1 / FRAME_SECONDS),
      mass: prop.make.mass,
      turning: { spin: a(prop.spin, 1 / FRAME_SECONDS), lever, inertia: turning }
    },
    inertia
  )
  const taken = { x: before.x - shot.vx, y: before.y - shot.vy, z: before.z - shot.vz }
  // Not closing: nothing of either changes, the piece's share of the spin included.
  if (taken.x === 0 && taken.y === 0 && taken.z === 0) return
  pushProp(prop, lever, a(taken, PROJECTILE_MASS * FRAME_SECONDS), turning)
}
