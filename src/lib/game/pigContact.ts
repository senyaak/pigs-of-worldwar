// The pig body's own contact methods: what a flying pig's bounce combines, and
// what it does to the velocity (`movement/pig-contact.md`).
//
// The pig's body class has three contact slots of its own, read whole there:
// slot 9 (0x412070) against a static body or anything met at rest, slot 8
// (0x411C90) against a pig or a vehicle, slot 10 (0x411620) against a prop,
// crate, pickup or projectile. The pig class has no spin and no inertia, so
// against anything that does not move the answer is the textbook impulse at
// the centre: the part along the normal comes back at `e` of itself, and the
// friction takes `mu (1 + e) |vn|` off the slide, never more than the whole
// slide.
//
// Pure, game space (Y-down), any consistent units: the impulses are linear in
// the velocity, so the same call works on units a second as on units a frame.

import { FIXED } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'

/** A pig's body mass: the 30 slot 9 multiplies the impulse by
 * (0x4121ab) and the two-body arm divides by (0x411d24). */
export const PIG_MASS = 30

/** A building's pair, every kind: friction 0.6, restitution 0.4
 * (0x43F339..0x43F356, after the kind switch 0x43F2C6 whose six arms all reach
 * 0x43F331). */
export const BUILDING_MATERIAL: Bounciness = { friction: 0.6, restitution: 0.4 }

/**
 * What a flying pig's own pair is multiplied by, for the body its contact met:
 *
 * - `Ground`: the landscape, whose pair the contact itself has just written —
 *   the tile's, or 0.01 / 0.99 on a blocked tile (`groundMaterial`,
 *   lib/game/ballistics.ts; 0x415590);
 * - `Building`: a building, a static body, with its own 0.6 / 0.4;
 * - `Resting`: anything else met while it is off the awake list — a roof
 *   piece never woken, a crate, a parked vehicle, a standing pig. Slots 8 and
 *   10 build a static stand-in with **the pig's own pair** and hand it to slot
 *   9 (0x411CD2..0x411CEC, 0x411662..0x41167C): so the pig's pair is squared,
 *   and the other body is never read nor moved;
 * - `Awake`: another pig in the air, with its own pair (0x411ea9..0x411ebe).
 */
export enum MetKind {
  Ground,
  Building,
  Resting,
  Awake
}

export type Met =
  | { kind: MetKind.Ground; material: Bounciness }
  | { kind: MetKind.Building }
  | { kind: MetKind.Resting }
  | { kind: MetKind.Awake; material: Bounciness }

/** The pair the body met brings. */
const materialOf = (pig: Bounciness, met: Met): Bounciness => {
  switch (met.kind) {
    case MetKind.Ground:
    case MetKind.Awake:
      return met.material
    case MetKind.Building:
      return BUILDING_MATERIAL
    case MetKind.Resting:
      return pig
  }
}

/** The pair a contact uses: the PRODUCT of the pig's and the other's
 * (`e = e_pig * e_other`, `mu = mu_pig * mu_other`,
 * 0x41209e..0x4120ab). */
export function contactPair(pig: Bounciness, met: Met): Bounciness {
  const other = materialOf(pig, met)
  return { friction: pig.friction * other.friction, restitution: pig.restitution * other.restitution }
}

const add = (a: Velocity, b: Velocity): Velocity => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z })
const scale = (a: Velocity, by: number): Velocity => ({ x: a.x * by, y: a.y * by, z: a.z * by })
const dot = (a: Velocity, b: Velocity): number => a.x * b.x + a.y * b.y + a.z * b.z
const length = (a: Velocity): number => Math.sqrt(dot(a, a))

/**
 * Slot 9, `0x412070`: a pig against a body that does not move — the ground, a
 * building, or anything met at rest. `normal` points out of the surface;
 * `pair` is `contactPair`'s.
 *
 * - nothing unless the pig is closing on the surface (`vn >= 0.0` returns,
 *   0x41211d..0x41212c);
 * - `J = (1 + e) |vn| m` (0x412132..0x4121d5);
 * - the friction 0x410F70 with no second body: `mu J` against the slip
 *   `t = v - vn n`, cut to the whole slip when it would take more
 *   (0x412216..0x412254);
 * - `v += (J n + F) / m` (0x4122bb, through 0x4122E0).
 *
 * The mass cancels, so it is left out.
 */
export function respondToStill(v: Velocity, normal: Velocity, pair: Bounciness): Velocity {
  const vn = dot(v, normal)
  if (vn >= 0) return v
  const impulse = -(1 + pair.restitution) * vn
  const slip = add(v, scale(normal, -vn))
  const sliding = length(slip)
  let friction: Velocity = { x: 0, y: 0, z: 0 }
  if (sliding > 0) {
    const taken = Math.min(pair.friction * impulse, sliding)
    friction = scale(slip, -taken / sliding)
  }
  return add(add(v, scale(normal, impulse)), friction)
}

/** One body of a two-body contact: its velocity and its mass. */
export interface Moving {
  velocity: Velocity
  mass: number
}

/**
 * Slot 8's awake arm, `0x411C90` at 0x411D24..0x41204B: a pig against a pig or
 * a vehicle that is itself awake, both taking the impulse. `normal` points
 * from the other body towards the pig; `pair` is the product of the two
 * bodies' own pairs (0x411ea9..0x411ebe).
 *
 * - `u = v_pig - v_other`, nothing unless closing (0x411e94..0x411ea3);
 * - `J = (1 + e) |un| / (1/mB + 1/mA)` (0x411ecd..0x411f43);
 * - the friction 0x410F70 given the second body (0x411fcd..0x412007);
 * - the pig `+P/mA` (0x41203a), the other `-P/mB` (0x412046).
 *
 * **The friction cap counts the second body with the wrong sign** — an exe
 * defect, built as the exe has it (docs/facts/exe-fixes.md). The cap is meant
 * to stop the friction changing the contact point's relative velocity by more
 * than the slip; the second body is handed `-F`, so that change is
 * `F/mA + F/mB`, but the cap measures `F/mA - F/mB` (0x4112BF..0x411310,
 * 0x41137E, 0x4113B8). Between two pigs, 30 and 30, it measures nothing, never
 * acts, and the full `mu J` is taken even where it reverses the slide.
 */
export function respondPigToBody(pig: Moving, other: Moving, normal: Velocity, pair: Bounciness): [Velocity, Velocity] {
  const u = add(pig.velocity, scale(other.velocity, -1))
  const un = dot(u, normal)
  if (un >= 0) return [pig.velocity, other.velocity]
  const impulse = (-(1 + pair.restitution) * un) / (1 / other.mass + 1 / pig.mass)
  const slip = add(u, scale(normal, -un))
  const sliding = length(slip)
  let friction: Velocity = { x: 0, y: 0, z: 0 }
  if (sliding > 0) {
    friction = scale(slip, (-pair.friction * impulse) / sliding)
    // The exe's measure, wrong sign and all: |F/mA - F/mB|.
    const changed = length(friction) * Math.abs(1 / pig.mass - 1 / other.mass)
    if (changed > sliding) friction = scale(friction, sliding / changed)
  }
  const total = add(scale(normal, impulse), friction)
  return [add(pig.velocity, scale(total, 1 / pig.mass)), add(other.velocity, scale(total, -1 / other.mass))]
}

/** The per-touch step and its limits, in the exe's 1/4096: friction by 0x15E,
 * restitution by 0x199, between 0x266 and 0xD99 for friction and 0xCC and
 * 0xD99 for restitution. */
const FRICTION_TOUCH = 0x15e
const RESTITUTION_TOUCH = 0x199
const FRICTION_LEAST = 0x266
const RESTITUTION_LEAST = 0xcc
const MOST = 0xd99

/**
 * How a flying pig's own pair changes at a contact, after the response.
 *
 * - **free ground or any object** — the landscape callback's free fork
 *   (0x4772CF..0x47730C) and `Pig::OnHit`'s FLYING arm (0x477718..0x47777A),
 *   which tests no map: friction up by 0x15E to at most 0xD99, restitution
 *   down by 0x199 to at least 0xCC, so the pig grows grippier and deader touch
 *   by touch;
 * - **a blocked tile** under the pig's own position (0x476E44, the fork at
 *   0x4772C4): the reverse (0x477313..0x477350), friction down to 0x266 and
 *   restitution up to 0xD99, slippery and lively.
 *
 * A value already past its limit is left where it is (the skips at
 * 0x4772D3, 0x4772FB, 0x477317, 0x47733F).
 */
export function touched(pig: Bounciness, blocked: boolean): Bounciness {
  const friction = Math.round(pig.friction * FIXED)
  const restitution = Math.round(pig.restitution * FIXED)
  const next = blocked
    ? {
        friction: friction < FRICTION_LEAST ? friction : Math.max(FRICTION_LEAST, friction - FRICTION_TOUCH),
        restitution: restitution > MOST ? restitution : Math.min(MOST, restitution + RESTITUTION_TOUCH)
      }
    : {
        friction: friction > MOST ? friction : Math.min(MOST, friction + FRICTION_TOUCH),
        restitution: restitution < RESTITUTION_LEAST ? restitution : Math.max(RESTITUTION_LEAST, restitution - RESTITUTION_TOUCH)
      }
  return { friction: next.friction / FIXED, restitution: next.restitution / FIXED }
}
