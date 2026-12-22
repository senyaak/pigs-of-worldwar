// THE BODY OF A BREAKABLE KNOCKED LOOSE, or of a pickup: what one world step does
// to it.
//
// `[exe]` A placed breakable is a body of the prop class 0x4BC1C8, born asleep, and
// a crate, a medal or a drum is another, heavier and duller (`PropMake`);
// the wake 0x4A9720 puts it on the world's awake list
// (`objects/breakable-wake.md`), and from then on the world step 0x4166A0 moves it
// each frame, in this order:
//
// - the integrator 0x410DE0 under plain gravity (lib/game/freeBody.ts);
// - its class's own slot 1, the spin step 0x4147D0: the spin loses 5%, and the
//   body turns by what is left about the WORLD axis it lies along, `2·atan(|ω|/2)`
//   (`weapons/fire/projectile-spin.md`). Its 3×3 is the quaternion's from the wake
//   on (`objects/woken-matrix.md` § Woken, the 3×3 is the quaternion's);
// - the sweep 0x406BB0 over the bodies near it and then the ground
//   (`movement/sweep.md` § The test);
// - the answer to each thing it met, 0x410030 (`movement/prop-contact.md`), whose
//   impulse it takes through 0x4104E0: whole in its travel, and in its spin only a
//   share that fades with every impulse (`movement/prop-impulse.md`).
//
// So what a contact changes is seen on the NEXT step. What the body's own update
// and its contact handlers make of it is its owner's: lib/game/wokenPieces.ts for
// a breakable, lib/game/wokenCrates.ts for a pickup.
//
// A pig or a vehicle is the class's slot 8, 0x40FA10 (`movement/prop-meets-pig.md`):
// at rest, which a pig on its feet and a hull parked or driven are, it is that same
// wall of the body's own material and nothing is done to it; a pig in the air takes
// the impulse as well (`AwakeBody`).
//
// `[gap]` Another body that is itself awake is not met: another loose piece or
// pickup (#1345), a projectile (0x40F180's awake arm, #929), a pig under a canopy
// (#1586), a hull a pig walking home has thrown.
//
// Pure, game space, Y-down, world units one to one; units a FRAME.

import { approachOf } from './approach'
import type { Approach } from './approach'
import { groundMaterial } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { boxContact } from './boxContact'
import { boxEntry } from './boxEntry'
import { groundBox, underBox } from './boxGround'
import { dragSpin, surfaceImpulse, takeImpulse } from './contactResponse'
import type { Inertia } from './contactResponse'
import { stepFree } from './freeBody'
import type { FlightBody, FlightGround } from './hullFlight'
import type { Oriented, Vec } from './orientedBox'
import { BUILDING_MATERIAL, PIG_MASS } from './pigContact'
import { multiply, normalized, slerp, turn } from './quaternion'
import type { Quat } from './quaternion'

/** What a kind of these bodies is made of. */
export interface PropMake {
  /** `[body+0x90]`. */
  mass: number
  /** Its own pair, `[body+0x58]` and `[body+0x5C]`. */
  material: Bounciness
}

/** A breakable's mass: `push 1Eh` at 0x48D2BF, the body maker's argument (`movement/body-mass.md`). */
export const PROP_MASS = 30

/** …and its pair: friction 0.6, restitution 0.4 (0x48D47F..0x48D49C). */
const BREAKABLE: PropMake = { mass: PROP_MASS, material: { friction: 0.6, restitution: 0.4 } }

/** The share of an impulse its spin takes, `[body+0xBC]`: 0.2 from every wake
 * (0x40F0CD, 0x4A9781), one step down before each impulse while it is over 0.02
 * (0x41067F..0x4106A0). The exe keeps it in single precision, where 36 steps leave
 * a hair over 0.02 and the 37th takes it to 0.015 (`movement/prop-impulse.md` § The
 * bias); so is it here. */
const SPIN_SHARE = Math.fround(0.2)
const SHARE_STEP = Math.fround(0.005)
const SHARE_LEAST = Math.fround(0.02)

/** (0x3DB851EC) */
const SHOVE_SPIN = 0.09

/** Where a body is and which way it is turned. */
export interface PropPose extends Vec {
  /** Its turn, `[body+0x10..+0x1C]`: its own frame into the world. */
  turn: Quat
}

export interface PropBody extends PropPose {
  /** Its box's half-extents along its own x, y and z. */
  half: Oriented['half']
  make: PropMake
  /** …and where the frame before left it, for the picture between the two. */
  from: PropPose
  /** `[body+0x64]`, units a frame. */
  velocity: Velocity
  /** `[body+0x94]`, radians a frame about the world's axes, right-handed in game
   * space. One read off the exe, whose y runs up, comes over as `(−x, y, −z)`. */
  spin: Velocity
  /** `[body+0xBC]`, the share of an impulse its spin takes. */
  share: number
}

/** A body at rest put on the awake list: where it stands, with no motion of its
 * own (0x4A9720 writes none), its share of the spin back to 0.2. */
export function wakeProp(at: PropPose, half: Oriented['half'], make = BREAKABLE): PropBody {
  const { x, y, z, turn: turned } = at
  const still = (): Velocity => ({ x: 0, y: 0, z: 0 })
  return { x, y, z, turn: turned, half, make, from: { x, y, z, turn: turned }, velocity: still(), spin: still(), share: SPIN_SHARE }
}

/** Its box where the pose has it. */
export const propBoxAt = (at: PropPose, half: Oriented['half']): Oriented => ({
  centre: { x: at.x, y: at.y, z: at.z },
  axes: [turn(at.turn, { x: 1, y: 0, z: 0 }), turn(at.turn, { x: 0, y: 1, z: 0 }), turn(at.turn, { x: 0, y: 0, z: 1 })],
  half
})

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z
const toward = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t })
const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** The spin a hull's shove and the throw of a building set's piece both give it: 0.09
 * a frame about its own z (0x48EC6D, 0x48E55D), the exe's axis read over into game
 * space. */
export function spinAboutOwnZ(body: PropBody): Velocity {
  const [, , own] = propBoxAt(body, body.half).axes
  return { x: -SHOVE_SPIN * own.x, y: -SHOVE_SPIN * own.y, z: -SHOVE_SPIN * own.z }
}

/** How the body answers a torque: a solid box's `3 / (m·(b² + c²))` about each of
 * its own axes (0x4125C0), turned with it (0x412740). */
export function inertiaOf(box: Oriented, mass = PROP_MASS): Inertia {
  const [a, b, c] = box.half
  const about = [b * b + c * c, a * a + c * c, a * a + b * b].map((size) => 3 / (mass * size))
  return {
    mass,
    spinOf(torque) {
      const out = { x: 0, y: 0, z: 0 }
      box.axes.forEach((axis, i) => {
        const along = about[i] * dot(axis, torque)
        out.x += axis.x * along
        out.y += axis.y * along
        out.z += axis.z * along
      })
      return out
    }
  }
}

/** The turn one frame of `spin` makes (0x4147D0). */
function spun(from: Quat, spin: Velocity): Quat {
  const size = Math.hypot(spin.x, spin.y, spin.z)
  if (size === 0) return from
  // The quaternion `(ω/2, 1)` made unit: a turn of `2·atan(|ω|/2)`.
  return normalized(multiply({ x: spin.x / 2, y: spin.y / 2, z: spin.z / 2, w: 1 }, from))
}

/** A pig in the air, as one of these meets it. */
export interface AwakeBody {
  /** `[body+0x64]`, units a frame. */
  velocity(): Velocity
  /** Its pair as its touches have left it (lib/game/pigContact.ts, `touched`). */
  material(): Bounciness
  /** What the meeting did to it: its new velocity, units a frame; and the contact's
   * record, the speed the two closed at and the way they came in
   * (`weapons/fire/contact-speed-and-class.md`, 0x407A6C). */
  struck(velocity: Velocity, speed: number, approach: Approach): void
}

/** A body near one of them: `awake` when it is a pig in the air. */
export interface NearBody extends FlightBody {
  awake?: AwakeBody
}

/** One record of the sweep: what it met, and how. */
interface Met {
  body: NearBody | null
  normal: Vec
  point: Vec
  /** The pair of the two multiplied. */
  pair: Bounciness
}

const product = (one: Bounciness, other: Bounciness): Bounciness => ({
  friction: one.friction * other.friction,
  restitution: one.restitution * other.restitution
})

/**
 * Where the sweep leaves the body among `bodies`, and what it meets there
 * (`movement/sweep.md` § The test, phases 1 to 4).
 *
 * Farther in a frame than its smallest half-extent, its CENTRE is followed first:
 * the last body it went into sets it back along its path, one such half-extent
 * short of where it went in, or to where it started. Nothing met there, it is
 * tried half way back to the way in, then at it, and failing both it stays where
 * the move took it.
 */
function sweepBodies(body: PropBody, before: Vec, bodies: readonly NearBody[]): Met[] {
  const moved: Vec = { x: body.x, y: body.y, z: body.z }
  const own = body.make.material
  const meet = (at: Vec, one: NearBody): Met[] => {
    const contact = boxContact(propBoxAt({ ...at, turn: body.turn }, body.half), one.box)
    // Anything at rest is met as a wall of the mover's OWN material (0x40F1B2..0x40F20F).
    if (contact === null) return []
    const other = one.awake !== undefined ? one.awake.material() : one.building ? BUILDING_MATERIAL : own
    return [{ ...contact, body: one, pair: product(own, other) }]
  }
  const put = (at: Vec): void => {
    body.x = at.x
    body.y = at.y
    body.z = at.z
  }
  const extent = Math.min(...body.half)
  let entry = moved
  let entered: NearBody | null = null
  if (apart(moved, before) > extent) {
    for (const one of bodies) {
      const at = boxEntry(one.box, before, entry)
      if (at === null) continue
      entry = at
      entered = one
    }
  }
  if (entered !== null) {
    const path = apart(entry, before)
    put(extent >= path ? before : toward(entry, before, extent / path))
  }
  const back: Vec = { x: body.x, y: body.y, z: body.z }
  const found = bodies.flatMap((one) => meet(back, one))
  if (entered === null || found.length > 0) return found
  for (const at of [toward(back, entry, 0.5), entry]) {
    const met = meet(at, entered)
    if (met.length === 0) continue
    put(at)
    return met
  }
  put(moved)
  return []
}

/** What one step ran into, each a contact its handlers are told of. */
export interface PropContacts {
  /** The bodies, of those handed in, each once. */
  bodies: readonly NearBody[]
  /** Where the ground, a corner of its box being at or under it; null when none is. */
  ground: Vec | null
}

/**
 * **One world step of an awake body** among `bodies`, the solids near it that are at
 * rest and the pigs in the air. `FlightBody.building` is a static body's own pair
 * (0x43F339).
 */
export function stepProp(body: PropBody, bodies: readonly NearBody[], ground: FlightGround): PropContacts {
  const before: Vec = { x: body.x, y: body.y, z: body.z }
  body.from = { ...before, turn: body.turn }
  const free = stepFree(before, body.velocity)
  body.x = free.at.x
  body.y = free.at.y
  body.z = free.at.z
  body.velocity = free.velocity
  body.spin = dragSpin(body.spin)
  body.turn = spun(body.turn, body.spin)
  const met = sweepBodies(body, before, bodies)
  const bumped = met.flatMap((one) => one.body ?? [])
  // The landscape is the sweep's last and alone (0x4076C5).
  const down = groundBox(propBoxAt(body, body.half), underBox(ground.height), true)
  if (down !== null) {
    body.y -= down.lift
    const { x, z } = down.point
    // The tile type's pair, never a wall's: 0x415590 asks `Map::IsBlocked` for a
    // pig's box alone (0x40E964, 0x40E997).
    met.push({
      body: null,
      normal: ground.normal(x, z),
      point: down.point,
      pair: product(body.make.material, groundMaterial(ground.tileType(x, z), false))
    })
  }
  // …and the answers after the whole of it, each lever from where the sweep left
  // the body (0x410C90).
  const inertia = inertiaOf(propBoxAt(body, body.half), body.make.mass)
  for (const { body: other, normal, point, pair } of met) {
    const lever = { x: point.x - body.x, y: point.y - body.y, z: point.z - body.z }
    const awake = other === null ? undefined : other.awake
    const against = awake === undefined ? null : { velocity: awake.velocity(), mass: PIG_MASS }
    const impulse = surfaceImpulse(body, { normal, lever }, pair, inertia, against)
    if (awake !== undefined && against !== null) {
      // The contact is handed to the pig whether or not the two were closing.
      const v = against.velocity
      const closing = { x: v.x - body.velocity.x, y: v.y - body.velocity.y, z: v.z - body.velocity.z }
      const took = impulse ?? { x: 0, y: 0, z: 0 }
      const after = { x: v.x - took.x / PIG_MASS, y: v.y - took.y / PIG_MASS, z: v.z - took.z / PIG_MASS }
      awake.struck(after, Math.hypot(closing.x, closing.y, closing.z), approachOf(closing))
    }
    if (impulse === null) continue
    if (body.share > SHARE_LEAST) body.share = Math.fround(body.share - SHARE_STEP)
    const after = takeImpulse(body, lever, impulse, inertia, body.share)
    body.velocity = after.velocity
    body.spin = after.spin
  }
  return { bodies: bumped, ground: down === null ? null : down.point }
}

/** Where it is drawn, `t` of the way from its last frame but one to its last. */
export const betweenProps = (body: PropBody, t: number): PropPose => ({
  ...toward(body.from, body, t),
  turn: slerp(body.from.turn, body.turn, t)
})
