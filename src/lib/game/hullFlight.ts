// A GROUND HULL IN THE AIR — the flight of one a pig walking home has tossed.
//
// `[exe]` `objects/hull-wake.md`. A ground vehicle's body is born asleep and one
// thing wakes it: touching a pig in state 2, the walk home from past the map's
// edge (0x47740A). The touch writes its velocity whole, 64 a frame at 45 degrees
// away from the pig (0x47751F), and from then on the world step moves it like any
// awake body until the rest rule puts it back to sleep (§ The flight, step by
// step). Who touches it, and what the touch costs, are lib/game/battle/toss.ts.
//
// One frame here is one exe frame, and speeds are units a FRAME: the rest rule
// and the lift count whole frames and whole units.
//
// The hull's box and the arithmetic are world units one to one, as every hull
// number of the remake is (lib/game/vehicles.ts, `HULL_SHAPES`; a pig's flight is
// taken the same way): only the map's heights are halved (`HEIGHT_SCALE`).
//
// Pure, game space, Y-down.

import { FIXED, groundMaterial } from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { contactNormal } from './boxContact'
import { groundBox } from './boxGround'
import { hullBoxOf } from './hullBody'
import type { HullPose } from './hullBody'
import type { HullTilt } from './hullFrame'
import type { Ground } from './hullLean'
import type { Oriented, Vec } from './orientedBox'
import { MetKind, contactPair, respondToStill } from './pigContact'
import type { Met } from './pigContact'
import type { Random } from './random'
import { fromExeY } from './terrain'
import type { HullShape } from './vehicles'

/** The toss: 0x40 a frame at 0x200 of a 4096 turn up, 45 degrees (0x47751F). */
export const TOSS_SPEED = 0x40
export const TOSS_PITCH = (0x200 / FIXED) * 2 * Math.PI

/** The plain gravity of `[world+0x10]`, a frame squared: a ground hull's body
 * gets it at birth (0x499AB6, 0x4AA0EC). */
const GRAVITY = 10
/** The integrator's linear drag, a share of the velocity a frame (0x410DF3). */
const DRAG = 1 / 128

/** A ground hull's own pair: friction 1.0, restitution 0.4 (0x499AF4). */
export const HULL_MATERIAL: Bounciness = { friction: 1, restitution: 0.4 }

/** The rest rule: a step that moves the body this much squared or less is a quiet
 * one (1600.0, 0x4BC2D8)… */
const QUIET_MOVE = 1600
/** …and more than this many running put it to sleep (0x4154C4..0x4154D0). */
const QUIET_STEPS = 12

/** The turn the airborne arm gives the hull, 4096ths a frame: `rand % 0x32 − 0x19`
 * (0x49A87D..0x49A895). */
const SPIN_SPREAD = 0x32
const SPIN_OFFSET = 0x19

/** One hull's flight. */
export interface HullFlight {
  /** Where the frame just run left its body, and the box yaw it left it at. */
  x: number
  y: number
  z: number
  turn: number
  /** …and where the frame before left it, for the picture between the two. */
  from: Pick<HullPose, 'x' | 'y' | 'z' | 'turn'>
  /** Units a frame. */
  velocity: Velocity
  /** `[veh+0x1A0]`: its turn about the vertical, 4096ths a frame, the same every
   * frame of one flight; 0 until the first frame draws it. */
  spin: number
  /** `[body+0x60]`: quiet steps running. */
  quiet: number
  /** Real time not stepped yet. */
  carry: number
  /** The pigs whose own walk has run into it since its last frame: the exe's pig
   * walks once a frame, the remake's in smaller steps. */
  ranInto: Set<number>
}

/** A hull lifted out of its parked stand: nothing moves until it is tossed. */
export function startHullFlight(at: Pick<HullPose, 'x' | 'y' | 'z' | 'turn'>): HullFlight {
  const { x, y, z, turn } = at
  return {
    x,
    y,
    z,
    turn,
    from: { x, y, z, turn },
    velocity: { x: 0, y: 0, z: 0 },
    spin: 0,
    quiet: 0,
    carry: 0,
    ranInto: new Set()
  }
}

/**
 * **The toss**, away from `pig`: the velocity written whole, whatever it was
 * (0x4A9243..0x4A924C), along the bearing from the pig to the hull
 * (0x44E8E0 at 0x47750A).
 */
export function toss(flight: HullFlight, pig: { x: number; z: number }): void {
  const bearing = Math.atan2(flight.x - pig.x, flight.z - pig.z)
  const level = TOSS_SPEED * Math.cos(TOSS_PITCH)
  flight.velocity = {
    x: level * Math.sin(bearing),
    y: -TOSS_SPEED * Math.sin(TOSS_PITCH),
    z: level * Math.cos(bearing)
  }
}

/** A solid body the flying hull may run into: its box, and whether it is a
 * building, the one class with a pair of its own. */
export interface FlightBody {
  box: Oriented
  building: boolean
}

/** What the flight asks of the map. */
export interface FlightGround {
  /** The exe's own whole ground, in game units (lib/game/hullSetDown.ts,
   * `setDownGround`). */
  height: Ground
  normal(x: number, z: number): Velocity
  tileType(x: number, z: number): number
}

/** The ground as the box test takes it. `groundBox` doubles what it is handed
 * into the exe's heights (lib/game/boxGround.ts), and a hull's box is world
 * units one to one, so the ground goes in halved. */
const underBox =
  (ground: Ground): Ground =>
  (x, z) =>
    fromExeY(ground(x, z))

/** The hull's box where its flight has it, leaning by `lean`. */
export const flightPose = (flight: HullFlight, lean: HullTilt): HullPose => ({
  x: flight.x,
  y: flight.y,
  z: flight.z,
  turn: flight.turn,
  pitch: lean.pitch,
  roll: lean.roll
})

/**
 * **Whether a corner of the flying hull's box is at or under the ground**: the
 * gather's ground half of `[veh+0x105]` (0x49E337), the same corner test outside
 * the step, where nothing is lifted (0x40E875).
 */
export const flightOnGround = (pose: HullPose, shape: HullShape, ground: Ground): boolean =>
  groundBox(hullBoxOf(pose, shape), underBox(ground), false) !== null

/**
 * **One world step of an awake hull** (0x4166A0), in its order: the integrator
 * (0x410DE0: the drag, the move, then gravity into the velocity), the sweep where
 * it now stands, the answer to everything it met, and the rest rule (0x415460).
 * True when the rule puts it to sleep, its velocity zeroed (0x41554D).
 *
 * **The first step lifts it out of the ground.** A parked hull's box reaches 96
 * under the flat; a corner two or more under raises the body by the depth less
 * one (0x40E875..0x40E8C2), so it pops about 95 in one frame.
 *
 * Everything it meets is answered by the pig class's own methods, which the
 * hull's body has (0x4115E2): nothing unless it is closing, `e` and `mu` the
 * product of the two pairs, and no spin. `bodies` are the solids near it, none of
 * them itself in the air.
 */
export function stepHullFlight(
  flight: HullFlight,
  lean: HullTilt,
  shape: HullShape,
  bodies: readonly FlightBody[],
  ground: FlightGround
): boolean {
  const before = { x: flight.x, y: flight.y, z: flight.z }
  const { velocity } = flight
  const kept = 1 - DRAG
  let v: Velocity = { x: velocity.x * kept, y: velocity.y * kept, z: velocity.z * kept }
  flight.x += v.x
  flight.y += v.y
  flight.z += v.z
  v = { x: v.x, y: v.y + GRAVITY, z: v.z }
  const answer = (normal: Vec, met: Met): void => {
    v = respondToStill(v, normal, contactPair(HULL_MATERIAL, met))
  }
  const box = hullBoxOf(flightPose(flight, lean), shape)
  for (const body of bodies) {
    const normal = contactNormal(box, body.box)
    if (normal !== null) answer(normal, { kind: body.building ? MetKind.Building : MetKind.Resting })
  }
  // The landscape's record is the sweep's last (`movement/sweep.md`).
  const down = groundBox(box, underBox(ground.height), true)
  if (down !== null) {
    flight.y -= down.lift
    const { x, z } = down.point
    // The tile type's pair, never a wall's: 0x415590 asks `Map::IsBlocked` for a
    // pig's box alone (0x40E964, 0x40E997).
    answer(ground.normal(x, z), {
      kind: MetKind.Ground,
      material: groundMaterial(ground.tileType(x, z), false)
    })
  }
  const moved = (flight.x - before.x) ** 2 + (flight.y - before.y) ** 2 + (flight.z - before.z) ** 2
  flight.quiet = moved <= QUIET_MOVE ? flight.quiet + 1 : 0
  const asleep = flight.quiet > QUIET_STEPS
  flight.velocity = asleep ? { x: 0, y: 0, z: 0 } : v
  return asleep
}

/**
 * **The turn in the air** (0x49A87D..0x49A899): drawn once a flight, re-rolled
 * until it is not 0, and the same every frame after, about the vertical the way
 * the drive turns the hull (slot +0x2C, 0x4A8430).
 */
export function turnHullFlight(flight: HullFlight, random: Random): void {
  while (flight.spin === 0) flight.spin = Math.floor(random() * SPIN_SPREAD) - SPIN_OFFSET
  flight.turn += (flight.spin / FIXED) * 2 * Math.PI
}

/** Where the hull is drawn, `carry` seconds past its last frame of `frame`:
 * between the last two, as the rest of the picture is. */
export function betweenFrames(flight: HullFlight, frame: number): Pick<HullPose, 'x' | 'y' | 'z' | 'turn'> {
  const t = flight.carry / frame
  const { from } = flight
  const mix = (a: number, b: number): number => a + (b - a) * t
  return {
    x: mix(from.x, flight.x),
    y: mix(from.y, flight.y),
    z: mix(from.z, flight.z),
    turn: mix(from.turn, flight.turn)
  }
}
