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

/** The flight's three modes, its second argument: how long it tests objects
 * (0x415EEF..0x415F44). */
export enum FlightMode {
  /** Never: the probes' flights (0x4157FD, 0x415C50). */
  Ground = 0,
  /** 20 frames, its 6th frame end to its 25th (0x415F3A): the lobbed
   * branch's check (0x415B41). */
  Check = 1,
  /** 100000 frames, so always (0x415F30): the straight branch's second flight
   * (0x41588A). */
  Line = 2
}

/** How many frame ends each mode tests objects on, from the sixth. */
const OBJECT_FRAMES: Readonly<Record<FlightMode, number>> = {
  [FlightMode.Ground]: 0,
  [FlightMode.Check]: 20,
  [FlightMode.Line]: 100000
}

/** What of the projectile's row the flight reads. */
export interface FlightRow {
  /** The row, `id − 0x184`: its collider and so its margin and its body. */
  kind: ProjectileKind
  /** Row +0x00, exe units a frame at full charge. */
  speed: number
  /** The frames it flies before gravity is added, `[proj+0xBC]` +
   * `[proj+0xAC]`, row +0x14 and the life (0x415FE1..0x415FFE); null for a
   * row whose body carries gravity from its birth, which that call then adds
   * nothing to (row +0x24, attached at 0x4A8E4B..0x4A8E55; 0x4164FD..0x41650F;
   * `weapons/fire/past-its-life.md` § Kind by kind). */
  straight: number | null
}

/** Where a test flight stopped, and on which frame end. */
export interface Flown {
  /** Each axis a word, absolute (0x4161F0..0x416263). */
  end: ExePoint
  /** The frame ends it flew, the last the one it stopped on. */
  frames: number
}

/**
 * **One test flight, 0x415E30**: built at the shooter's point with the held
 * aim at its real speed, `row speed · charge >> 12` (0x432159..0x432173, the
 * charge handed over as an unsigned word, 0x415E96: 299 a frame for a
 * speed-300 gun at 0xFFF), and stepped a frame at a time — the position on
 * the old velocity, then the velocity (`movement/physics.md` § The
 * integrator). A gun goes straight for its life and then falls: its row's
 * +0x14 is zero and it has no gravity at birth, so gravity is added once the
 * frame count passes the life (0x415FE1..0x415FFE). A lob falls from its
 * first frame. It stops at the first frame end that is
 *
 * - meeting something the sweep finds, on the frame ends `mode` tests
 *   (0x415F90..0x415FDB);
 * - under the target's height after having been at or above it (0x416034);
 * - outside the ±16384 cube (0x41606C..0x416149);
 * - under the ground plus the kind's `groundMargin` (0x4161B5..0x4161D3).
 */
export function aimFlight(
  row: FlightRow,
  from: ExePoint,
  aim: GunAim,
  targetY: number,
  world: LineWorld,
  mode: FlightMode
): Flown {
  const margin = groundMargin(row.kind)
  const axes = flightAxes(aim)
  const speed = (row.speed * (aim.charge & 0xffff)) >> 12
  const pitch = aim.pitch / TO_UNITS
  const yaw = (QUARTER - aim.bearing) / TO_UNITS
  const flat = speed * Math.cos(pitch)
  const vx = flat * Math.sin(yaw)
  const vz = flat * Math.cos(yaw)
  const tested = FIRST_TESTED_FRAME + OBJECT_FRAMES[mode]
  let vy = speed * Math.sin(pitch)
  let x = Math.trunc(from.x)
  let y = Math.trunc(from.y)
  let z = Math.trunc(from.z)
  let falling = row.straight === null
  let above = false
  const outside = (value: number): boolean => word(value) < LOW || word(value) > HIGH
  let frame = 1
  for (; ; frame++) {
    x += vx
    y += vy
    z += vz
    if (falling) vy -= GRAVITY
    if (frame >= FIRST_TESTED_FRAME && frame < tested && world.struck(shotAt(row.kind, axes, x, y, z))) break
    if (row.straight !== null && frame > row.straight) falling = true
    const high = word(y)
    if (high >= targetY) above = true
    else if (above) break
    if (outside(x) || outside(y) || outside(z)) break
    if (high < word(world.ground(word(x), word(z))) + margin) break
  }
  return { end: { x: word(x), y: word(y), z: word(z) }, frames: frame }
}
