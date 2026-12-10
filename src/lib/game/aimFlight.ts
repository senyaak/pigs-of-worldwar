// THE AIM SOLVER'S FLIGHT, 0x415E30: the computer's dry run of a shot.
//
// `[exe]` `ai/aim-solver.md` § The flight 0x415E30. The solver 0x4156D0 builds
// the real projectile of the weapon with the aim it holds, flies it in the
// physics world without drawing it, and reads where it stopped. Nothing of it
// is seen: no tracer, no sound, no mark. What the player sees is what the
// computer decides from it.
//
// The flight is worked in the exe's own whole units, heights up-positive and
// in its doubled space (lib/game/terrain.ts, `toExeY`), because every test it
// makes is the exe's: the ground is `Map::SampleHeight`, the margin, the
// bounds and the target's height are words compared in those units.
//
// Pure: a world to fly through in, where the flight stopped out.

import { birthAxes, bodyOf } from './projectileBody'
import type { Axes, ProjectileBody } from './projectileBody'
import { colliderRadius } from './projectileCollider'
import type { Projectile } from './projectile'
import { QUARTER, TO_UNITS } from './shotLine'
import { fromExeY } from './terrain'
import type { ProjectileKind } from './waterContact'

/** A point in the exe's whole units: x and z the world's, y its height,
 * up-positive and doubled. */
export interface ExePoint {
  x: number
  y: number
  z: number
}

/** The aim the solver holds: the bearing and the pitch in 4096ths of a turn,
 * the charge out of 0xFFF — the world's words `+0x26`, `+0x24` and `+0x28`,
 * which the solver writes out at its end (0x41583C..0x415877). */
export interface GunAim {
  bearing: number
  pitch: number
  charge: number
}

/** What the flight adds over the ground to its collider's radius
 * (0x4161B5..0x4161C5). */
const GROUND_CLEARANCE = 32

/**
 * **How far over the ground a gun's test flight must stay** at every frame
 * end: its collider's `[collider+0xC]` made whole by truncation
 * (0x415F59..0x415F64) plus 32 (`ai/aim-solver.md` § For an unaimed weapon,
 * the table of margins): 48 for the null point of the bullets (16, the last
 * write 0x4AAFAF), 96 for the sphere of 64 of 14 FLAME THROWER and 46
 * (0x4AAA95), 87 for the box of 64 of 15 ROCKET, its corner radius 55.4
 * (0x405650, 0x4056E2).
 */
export const groundMargin = (kind: ProjectileKind): number => Math.trunc(colliderRadius(kind)) + GROUND_CLEARANCE

/** The flight's gravity, plain gravity, 10 a frame squared
 * (`movement/physics.md` § The forces; added by 0x4AA0D0 at 0x415FFE). */
const GRAVITY = 10

/** The object test starts on the sixth frame end: the first five are
 * counted down without it (0x415F85..0x415F8E). */
export const FIRST_TESTED_FRAME = 6

/** The cube the flight is stopped outside of: −16384..16383 on each axis,
 * compared as words (0x41606C..0x416149). */
const LOW = -0x4000
const HIGH = 0x3fff

/** A value as the word the flight compares: `ftol`, then 16 bits signed. */
export const word = (value: number): number => ((Math.trunc(value) & 0xffff) ^ 0x8000) - 0x8000

/** The shot as the second flight's sweep holds it at a frame end: its body
 * where it stands (lib/game/projectileBody.ts, in the exe's space, Y-down),
 * and its collider's `[+0xC]`, which the sweep's reach adds to a
 * candidate's. */
export interface FlyingShot {
  body: ProjectileBody
  radius: number
}

/** What a test flight is flown through. */
export interface LineWorld {
  /** `Map::SampleHeight` (0x4A5140) at a whole x, z: the collision ground,
   * up-positive, in the exe's units. */
  ground(x: number, z: number): number
  /** Whether something the flight's sweep finds meets the shot — only asked
   * of the flight that tests objects. */
  struck(shot: FlyingShot): boolean
}

/**
 * The 3×3 the dry run's shot flies with: the pose its constructor gives it,
 * `Rx(pitch) · Ry(bearing)` of the solved aim, each `& 0xFFF` (0x432371;
 * `weapons/fire/projectile-pose.md` § At birth). The update that turns a row
 * to its flight never runs on the dry run (`ai/aim-solver.md` § When flight 2
 * stops in a box), so it keeps it.
 */
const flightAxes = (aim: GunAim): Axes => birthAxes({ pitch: aim.pitch & 0xfff, yaw: aim.bearing & 0xfff })

/** The shot's body at a point of the flight (up-positive, doubled): its
 * kind's collider there, turned by `axes`. `bodyOf` takes our space. */
const shotAt = (kind: ProjectileKind, axes: Axes, x: number, y: number, z: number): FlyingShot => ({
  body: bodyOf(kind, { x, y: -fromExeY(y), z }, axes),
  radius: colliderRadius(kind)
})

/**
 * **One test flight, 0x415E30**, as a gun is flown: built at the shooter's
 * point with the solved aim at its real speed, `row speed · charge >> 12`
 * (0x432159..0x432173: 299 a frame for a speed-300 gun), and stepped a frame
 * at a time — the position on the old velocity, then the velocity
 * (`movement/physics.md` § The integrator). It goes straight for its life and
 * then falls: the row's +0x14 is zero on every gun, so gravity is added once
 * the frame count passes the life (0x415FE1..0x415FFE). It stops at the
 * first frame end that is
 *
 * - meeting something the sweep finds, from the sixth on, when `objects` is
 *   set (mode 2, 0x415F90..0x415FDB);
 * - under the target's height after having been at or above it (0x416034);
 * - outside the ±16384 cube (0x41606C..0x416149);
 * - under the ground plus the kind's `groundMargin` (0x4161B5..0x4161D3).
 *
 * Its answer is where it stopped, each axis a word (0x4161F0..0x416263).
 */
export function gunFlight(
  row: Pick<Projectile, 'speed' | 'life' | 'kind'>,
  from: ExePoint,
  aim: GunAim,
  targetY: number,
  world: LineWorld,
  objects: boolean
): ExePoint {
  const margin = groundMargin(row.kind)
  const axes = flightAxes(aim)
  const speed = (row.speed * aim.charge) >> 12
  const pitch = aim.pitch / TO_UNITS
  const yaw = (QUARTER - aim.bearing) / TO_UNITS
  const flat = speed * Math.cos(pitch)
  const vx = flat * Math.sin(yaw)
  const vz = flat * Math.cos(yaw)
  let vy = speed * Math.sin(pitch)
  let x = Math.trunc(from.x)
  let y = Math.trunc(from.y)
  let z = Math.trunc(from.z)
  let falling = false
  let above = false
  const outside = (value: number): boolean => word(value) < LOW || word(value) > HIGH
  for (let frame = 1; ; frame++) {
    x += vx
    y += vy
    z += vz
    if (falling) vy -= GRAVITY
    if (objects && frame >= FIRST_TESTED_FRAME && world.struck(shotAt(row.kind, axes, x, y, z))) break
    if (frame > row.life) falling = true
    const high = word(y)
    if (high >= targetY) above = true
    else if (above) break
    if (outside(x) || outside(y) || outside(z)) break
    if (high < word(world.ground(word(x), word(z))) + margin) break
  }
  return { x: word(x), y: word(y), z: word(z) }
}
