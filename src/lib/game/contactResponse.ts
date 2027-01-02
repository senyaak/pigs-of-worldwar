// What a contact does to a body that turns, with something that does not move or,
// for a breakable, with a pig in the air (lib/game/propBody.ts): the
// physics' static response, which runs before any contact handler sees the
// contact (`weapons/fire/static-contact-response.md`). A projectile's is 0x414010
// and is whole here; a breakable's, 0x410030, shares the impulse and takes it its
// own way (lib/game/propBody.ts).
//
// A normal impulse that returns `e` of the closing speed, a Coulomb friction
// impulse against the slip, both through the body's mass AND its inertia, so a
// contact point that lies off the line of the normal takes a lever arm that
// divides the impulse. It writes the velocity and the spin and never moves the
// body.
//
// Pure, game space (Y-down), any consistent units: the impulses are linear in
// the velocity, so the same call works on units a second as on units a frame.

import type { Bounciness, Velocity } from './ballistics'
import type { Point } from './pose'

/** Every projectile body's mass: `push 1Eh` at 0x4321D7, the third argument
 * of the body maker (0x432203), stored at `[body+0x90]` by 0x410AA0. */
export const PROJECTILE_MASS = 30

/**
 * The inverse inertia of a projectile body on every axis, `3 / (2·m·s²)`:
 * the body constructor hands 0x4125C0 the birth box's corner radius
 * `s = 17.5·√3` (a box of side 35, 0x4A8ED5..0x4A8EF9, halved by 0x402290) on
 * all three axes, and 0x4125C0 writes a solid box's `3 / (m·(b² + c²))`
 * (0x4125C0..0x412730). Every kind but 12 and 40, whose boxes are 100 and 32,
 * and those whose collider is a box, which recomputes it from its own sides
 * (0x4AA8C3..0x4AA931; `movement/box-inertia.md`,
 * `weapons/fire/static-contact-response.md` § The projectile body's own
 * numbers). The same on every axis, so the world inverse inertia 0x412740 is
 * this times the identity however the body is turned.
 */
export const PROJECTILE_INVERSE_INERTIA = 3 / (2 * PROJECTILE_MASS * (17.5 * Math.sqrt(3)) ** 2)

/** The spin drag, 5% of a projectile body's spin every frame (slot 1
 * 0x4147D0: the 0.05 at 0x4147E7, the subtraction 0x41483C..0x414883). */
export const SPIN_DRAG = 0.05

/** One frame of the spin drag. */
export const dragSpin = (spin: Velocity): Velocity => ({
  x: spin.x * (1 - SPIN_DRAG),
  y: spin.y * (1 - SPIN_DRAG),
  z: spin.z * (1 - SPIN_DRAG)
})

/** A body's motion as the response reads and writes it: `[body+0x64]` and
 * the spin `[body+0x94]`. */
export interface Motion {
  velocity: Velocity
  spin: Velocity
}

/** One contact as the hit record carries it: the surface's normal (`+0x00`),
 * pointing out of it, and the contact point's offset from the body's centre,
 * `p − x` (0x414010..0x41407F). */
export interface Touch {
  normal: Velocity
  lever: Point
}

const add = (a: Velocity, b: Velocity): Velocity => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const scale = (a: Velocity, by: number): Velocity => ({ x: a.x * by, y: a.y * by, z: a.z * by })
const dot = (a: Velocity, b: Velocity): number => a.x * b.x + a.y * b.y + a.z * b.z
const cross = (a: Velocity, b: Velocity): Velocity => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x
})

/** What a body answers an impulse by: its mass `[body+0x90]`, and the spin its
 * world inverse inertia (0x412740) makes of a torque. */
export interface Inertia {
  mass: number
  spinOf(torque: Velocity): Velocity
}

/** The other body of a contact when it is awake too: it has a speed and a mass. */
export interface Against {
  velocity: Velocity
  mass: number
  /** Its spin, where the contact is from its centre, and how it answers a torque: a
   * prop's or a pickup's (0x413160, 0x40F180). A pig and a vehicle have none (0x40FCAB). */
  turning?: { spin: Velocity; lever: Point; inertia: Inertia }
}

/** The pair a contact is answered with: the two bodies' multiplied (0x414209..0x41422C). */
export const product = (one: Bounciness, other: Bounciness): Bounciness => ({
  friction: one.friction * other.friction,
  restitution: one.restitution * other.restitution
})

/** A torque over the inertia a projectile is born with, which one whose collider
 * is a sphere or the null point keeps. */
export const PROJECTILE: Inertia = {
  mass: PROJECTILE_MASS,
  spinOf: (torque) => scale(torque, PROJECTILE_INVERSE_INERTIA)
}

/**
 * **The impulse a surface that does not move gives a body**, or null when the
 * two are not closing. The projectile class's 0x414010 and the prop class's
 * 0x410030 are the one formula, `weapons/fire/static-contact-response.md` § The
 * formula and `movement/prop-contact.md` § The body hit at rest:
 *
 * - the contact point's velocity `u = v + ω × r` and its closing speed
 *   `vn = u · n`; nothing at all unless it is closing (0x4141F4);
 * - `e` and `μ` the products of the two bodies' pairs (0x414209..0x41422C);
 * - the normal impulse `J = (1 + e)·|vn| / (1/m + (r × n)·W(r × n))`
 *   (0x414230..0x4143B3), `W` the world inverse inertia;
 * - the friction 0x410F70: the whole `μ·J` against the slip `t = u − vn·n`,
 *   cut to `|t| / |Δu|` of itself when it would change the contact point's
 *   velocity, travel and spin together, by more than the slip
 *   (0x410F76..0x411422).
 *
 * `pair` is the two bodies' materials already multiplied. How the impulse is
 * taken is the body's own class's (slot +0x2C).
 *
 * **`against`, the other body awake** (a breakable's slot 8, 0x40FAA4..0x41000B,
 * `movement/prop-meets-pig.md`): `u` is less its velocity, its `1/mB` joins the
 * divisor, and it takes the impulse the other way over its own mass, which is the
 * caller's to give it. The friction's cap SUBTRACTS its share, the exe's own slip
 * (0x4112BF..0x411310; `respondPigToBody`, docs/facts/exe-fixes.md). One that turns has
 * its spin in `u` at its own lever, its inertia in the divisor, and its turn in the
 * share the cap subtracts (0x4131F4..0x413983; `movement/projectile-contact.md`
 * § Slot 10).
 */
export function surfaceImpulse(
  body: Motion,
  touch: Touch,
  pair: Bounciness,
  inertia: Inertia,
  against: Against | null = null
): Velocity | null {
  const m = inertia.mass
  const other = against === null ? 0 : 1 / against.mass
  const { normal: n, lever: r } = touch
  const own = add(body.velocity, cross(body.spin, r))
  const turning = against?.turning
  const theirs = turning === undefined ? null : cross(turning.spin, turning.lever)
  const met = against === null || theirs === null ? against?.velocity : add(against.velocity, theirs)
  const u = met === undefined ? own : add(own, scale(met, -1))
  const vn = dot(u, n)
  if (vn >= 0) return null
  const turns = (lever: Point, by: Inertia): number => {
    const arm = cross(lever, n)
    return dot(arm, by.spinOf(arm))
  }
  const spins = turns(r, inertia) + (turning === undefined ? 0 : turns(turning.lever, turning.inertia))
  const impulse = (-(1 + pair.restitution) * vn) / (1 / m + other + spins)
  const slip = add(u, scale(n, -vn))
  const sliding = Math.sqrt(dot(slip, slip))
  let friction: Velocity = { x: 0, y: 0, z: 0 }
  if (sliding > 0) {
    friction = scale(slip, (-pair.friction * impulse) / sliding)
    const turn = inertia.spinOf(cross(r, friction))
    const own = add(scale(friction, 1 / m - other), cross(turn, r))
    const change =
      turning === undefined
        ? own
        : add(own, scale(cross(turning.inertia.spinOf(cross(turning.lever, friction)), turning.lever), -1))
    const changed = Math.sqrt(dot(change, change))
    if (changed > sliding) friction = scale(friction, sliding / changed)
  }
  return add(scale(n, impulse), friction)
}

/** The impulse taken by a body whose spin takes the share `share` of it:
 * `v += P/m` and `ω += share·W(r × P)`. */
export function takeImpulse(body: Motion, lever: Point, impulse: Velocity, inertia: Inertia, share: number): Motion {
  return {
    velocity: add(body.velocity, scale(impulse, 1 / inertia.mass)),
    spin: add(body.spin, inertia.spinOf(scale(cross(lever, impulse), share)))
  }
}

/** A projectile's response: the impulse, taken whole (slot +0x2C, 0x414480). Against
 * a body that is awake too it is 0x4139B0's arm, the same formula with the other's
 * speed and mass in it (0x413A44..0x413FEB). `inertia` is a box's own when that is
 * its collider (0x4AA8C3..0x4AA931, `movement/box-inertia.md`; lib/game/propBody.ts,
 * `inertiaOf`). */
export function respondToSurface(
  body: Motion,
  touch: Touch,
  pair: Bounciness,
  against: Against | null = null,
  inertia: Inertia = PROJECTILE
): Motion {
  const impulse = surfaceImpulse(body, touch, pair, inertia, against)
  return impulse === null ? body : takeImpulse(body, touch.lever, impulse, inertia, 1)
}
