// THE DOOR CARRIES THE PIG — what the in/out clip actually moves, for a building
// and for a vehicle, which are two different ways out.
//
// Play: "свин прыгает на месте — должен прыгать в центр строения и выпрыгивать
// из центра строения наверх." The remake played clip 7 where the pig stood and
// then teleported it; the original glides it, and the glide is read rather than
// invented.
//
// `Pig::Attack` has four door arms (`objects/getting-inside.md` has them in a
// table): vehicle OUT 0x469BF6, vehicle IN 0x469F21, building OUT 0x46A0F6,
// building IN 0x46A228. Each writes three signed per-frame steps and the pig's
// own update adds them to the body's position on every frame the clip's cursor
// is between the two markers (0x46E148..0x46E166, then 0x46E1A1, 0x46E1E8,
// 0x46E233).
//
// **The window is the clip's own**: `0x4734B0` copies the phases of clip 7's
// events 68 and 69 (`_d3d.dll` 0x1002C778 + clip*88), and both have an empty arm
// in the event dispatcher, so they are markers and nothing else. Play: "свина надо
// двигать после начала прыжка, не во время подготовки."
//
// **Each step is a seventeenth of the way, and it is added eighteen times.** The
// divisor is the window over the clip's cursor step, truncated; the window test
// includes both ends, so one more frame lands than was divided for and the pig
// finishes a seventeenth past what it aimed at.
//
// **IN is the same for both**: all three axes step to the object's own transform
// (building 0x46A338, 0x46A392, 0x46A3EA; vehicle 0x46A031, 0x46A08B, 0x46A0E3),
// and the pig stays drawn until the clip has run. A pig in the air skips the
// crouch: the cursor is put straight on the first marker (building 0x46A24A,
// vehicle 0x469F43).
//
// **OUT skips the crouch always** (building 0x46A200, vehicle 0x469EFF), and the
// two arms differ in where they go:
//
// - A BUILDING's writes the horizontal steps as zero (0x46A150, 0x46A15E), so the
//   pig rises straight up through it.
// - A VEHICLE's computes them (0x469E3E, 0x469E4C): 1024 units from the hull
//   (0x469C9B), held inside the world's edge (0x469CF9..0x469E31).
// - Both take the height from `0x479690` at the spot they are going to (0x46A1CF,
//   0x469EC3): the ground there, raised 128 units at a time until the pig's body
//   is clear of every object.
//
// Pure, game space (Y-DOWN) like the rest of lib/game: up is −y, so the higher of
// two heights is the SMALLER number.

import type { WedgeCount } from './wedge'
import type { Pig } from './game'
import type { Building } from './indoors'
import { ANIM } from './locomotion'
import type { LocomotionState } from './locomotion'
import type { MountClass } from './mounts'
import type { Obstruction } from './obstacles'
import type { Point } from './pose'
import { PHASE_UNITS } from './melee'
import { mountCentre } from './mountCentre'
import { setWedge } from './wedge'
import { flies } from './hullLean'

/** Where clip 7's own event 68 sits — the phase the pig leaves the ground. */
export const DOOR_FROM = 1950
/** …and event 69, where it arrives. */
export const DOOR_TO = 3300

/** How far clip 7's cursor moves in a frame: the library's 75 for this clip, plus
 * the one `0x440E6D` adds to it. */
const DOOR_CURSOR_STEP = 75 + 1

/** What each step divides the distance by (0x46A2DA, 0x469FD3, 0x46A158, 0x469CC4). */
export const DOOR_STEPS = Math.trunc((DOOR_TO - DOOR_FROM) / DOOR_CURSOR_STEP)
/** …and how many frames of them land, the window including both its ends. */
export const DOOR_FRAMES = DOOR_STEPS + 1

/** How far a vehicle puts the pig from where it sat (0x469C9B). */
export const VEHICLE_EXIT = 0x400
/** A spot this far out is past the world's edge (0x469CF9, 0x469D4F)… */
export const EXIT_LIMIT = 0x3000
/** …and is brought back to this (0x469D22, 0x469D79). */
export const EXIT_EDGE = 0x2ff6

/** How far `0x479690` raises the pig between tries (0x47975F). */
const CLEAR_STEP = 0x80
/** How near the ground a pig leaving a vehicle is stood on it when the clip ends
 * (0x47C94D). */
const GROUND_SNAP = 0x20

/** The step the door is adding this frame, and how much of the clip is left. */
export interface Carry {
  /** Where the pig is right now — kept here because the ground pin would
   * otherwise take the vertical back every frame. */
  at: Point
  /** Game units a second, one per axis. */
  vx: number
  vy: number
  vz: number
  /** Seconds of the WIND-UP still to burn before anything moves — clip 7's own
   * event 68 (`DOOR_FROM`). Nothing on the way out, and nothing for a pig already
   * in the air. */
  hold: number
  /** Seconds of travel still to run. */
  left: number
}

/**
 * @param whole the seconds clip 7 runs for from its start.
 * @param windUp whether the clip plays from its start, so the crouch is waited out.
 */
const carry = (from: Point, to: Point, whole: number, windUp: boolean): Carry => {
  const span = (whole * (DOOR_TO - DOOR_FROM)) / PHASE_UNITS
  // Past the target by the frame the divisor did not count.
  const rate = span > 0 ? DOOR_FRAMES / DOOR_STEPS / span : 0
  return {
    at: { x: from.x, y: from.y, z: from.z },
    vx: (to.x - from.x) * rate,
    vy: (to.y - from.y) * rate,
    vz: (to.z - from.z) * rate,
    hold: windUp ? (whole * DOOR_FROM) / PHASE_UNITS : 0,
    left: span
  }
}

/** IN: from where he stands to the mount's own position, all three axes, for
 * either class: its body's (`[[obj+0x18]+4]`, 0x46A031 for a vehicle), which is
 * where it is drawn from (lib/game/mountCentre.ts) — a set-down hull's 96 over
 * its box's bottom, not the box's middle. One already in the air has no crouch
 * to wait out. */
export const carryIn = (
  building: Building,
  from: Point,
  whole: number,
  inTheAir: boolean
): Carry => carry(from, mountCentre(building), whole, !inTheAir)

/** OUT: to wherever `exitTo` says, at once. */
export const carryOut = (from: Point, to: Point, whole: number): Carry =>
  carry(from, to, whole, false)

/** Held inside the world's edge, the way a vehicle's arm holds its exit. */
const insideTheWorld = (at: number, by: number): number => {
  if (at + by >= EXIT_LIMIT) return EXIT_EDGE - at
  if (at + by <= -EXIT_LIMIT) return -EXIT_EDGE - at
  return by
}

/**
 * The lowest height the pig's body fits at this spot (`0x479690`): up from the
 * ground in the exe's own steps until nothing is in the way.
 *
 * The test is the body against every object and the landscape left out of it, so
 * the first clear step over a building is the first one over its roof.
 */
export function clearHeight(ground: number, way: Obstruction, x: number, z: number): number {
  let y = ground
  while (way.blocks(x, z, y, 0)) y -= CLEAR_STEP
  return y
}

/**
 * Where a pig leaving goes on the flat.
 *
 * A building leaves it where it is. A vehicle puts it 1024 units away, a quarter
 * turn back from its own angle negated (0x469C8C), which is off its side at every
 * turn of the hull: the exe's polar helper (0x44E620) is cosine into x and sine
 * into z, and `box.turn` stands for the object's angle (see `exitHeading`). For a
 * vehicle stored at yaw F that angle is `−0x400 − F` (0x499C76), so the exit is
 * along `(cos F, sin F)` (`objects/vehicle-yaws.md`).
 */
export function exitSpot(mount: Building, from: Point): { x: number; z: number } {
  if (mount.mount === 'building') return { x: from.x, z: from.z }
  const angle = -Math.PI / 2 - mount.box.turn
  return {
    x: from.x + insideTheWorld(from.x, VEHICLE_EXIT * Math.cos(angle)),
    z: from.z + insideTheWorld(from.z, VEHICLE_EXIT * Math.sin(angle))
  }
}

/**
 * Which way the pig faces coming out: both arms give it the object's own angle and
 * a quarter (building 0x46A123, vehicle 0x469C23).
 *
 * `box.turn` is that angle (lib/game/recordTurn.ts): a building's constructor turns
 * its record by the yaw less a quarter (0x43F3A3), a vehicle's by the yaw negated
 * less a quarter (0x499C76). The exe's pig walks along cosine-x, sine-z (0x478CC6)
 * and this engine's along sine-x, cosine-z, so an angle a is a heading of π/2 − a,
 * and the quarter cancels. Out of a vehicle stored at yaw F that leaves the pig
 * facing `(cos F, −sin F)`, the way he was carried mirrored across the x axis
 * (`objects/vehicle-yaws.md` § What the player sees).
 */
export const exitHeading = (mount: Building): number => -mount.box.turn

/**
 * Which way the pig faces INSIDE: the mount's own heading, the way its barrel
 * points, for as long as it is in there.
 *
 * Two writes in the exe, and the second one wins. The clip's end hands the pig the
 * mount's angle with no quarter (building 0x47CB98, vehicle 0x47CAE4). Then the
 * mount's own update seats every pig inside at that angle NEGATED, every frame:
 * a building's 0x4400B0 (0x4401AB) and a vehicle's 0x49A490 (0x49A659). So the
 * clip's angle lasts until the mount's next update, at most a frame, and the pig
 * is not drawn from the clip's end on. Only the negated one is ever seen.
 *
 * The exe angle −a is a heading of π/2 + a (see `exitHeading`), which is the
 * bearing a building's round, or a level hull's, leaves along
 * (lib/game/barrel.ts, `carrierHeading`): both are the negated yaw of the
 * mount's matrix.
 */
export const seatHeading = (mount: Building): Pig['heading'] => mount.box.turn + Math.PI / 2

/**
 * Which way a pig that climbed to a flying airship faces while it hangs there:
 * the angle the clip's end hands it, the hull's own with no quarter (0x47CAE4),
 * which nothing seats over (`flies`). An exe angle a is a heading of π/2 − a
 * (`exitHeading`).
 */
export const hangHeading = (mount: Building): Pig['heading'] => Math.PI / 2 - mount.box.turn

/**
 * Off its feet and in no flight: a pig on its climb to a flying airship, or
 * hanging where that ended. Its body is out of the physics (0x46A0ED, 0x47CABC),
 * so the ground and the water far below are nothing to it, and its wedge count is
 * put to nothing while it climbs (0x46FE18 → 0x470149) and not run while it hangs
 * (0x46D755..0x46D758).
 */
export const offItsFeet = (state: LocomotionState): void => {
  state.airborne = null
  state.windUp = 0
  state.jumpBehind = null
  state.getUp = 0
  state.impact = null
  state.topImpact = null
  state.waterArm = null
  state.touchedGround = null
  state.swimming = false
  state.commit = false
  state.clip = ANIM.IDLE
  setWedge(state, 0)
}

/** The state the battle keeps of a pig hanging there, put where it hangs. The
 * camera reads the pig's own body (0x4A2311..0x4A236B), so the view stays up with
 * it. */
export const hangOn = (state: LocomotionState, pig: Pig): void => {
  state.x = pig.position.x
  state.y = pig.position.y
  state.z = pig.position.z
  state.heading = pig.heading
  offItsFeet(state)
}

/**
 * Where a pig leaving one starts: the mount's own position, its body's
 * (lib/game/mountCentre.ts), on the footing it had, so the state the scene
 * draws it out of is coherent from the first frame.
 *
 * The vehicle's arm writes the height alone, the hull's body, `[body+8]`
 * (0x469C7B): x and z are the seat's already. A flying airship seats nobody, so
 * a pig out of one starts at the airship's height NOW over the place it hangs
 * at, which is the footing's.
 */
export function doorwayStart(building: Building, footing: LocomotionState): LocomotionState {
  const body = mountCentre(building)
  if (!flies(building)) {
    footing.x = body.x
    footing.z = body.z
  }
  footing.y = body.y
  footing.airborne = null
  return footing
}

/** Whether the clip's end stands him on the ground: a vehicle's toggle does if he
 * has come within reach of it or gone under it (0x47C94D, 0x47C958). A building's
 * has no such test. */
const stoodOnLeaving = (mount: MountClass, ground: number, y: number): boolean =>
  mount === 'vehicle' && y > ground - GROUND_SNAP

/**
 * The height the clip's end leaves him at. A vehicle's arm stands him on the
 * ground if he has come within reach of it or gone under it, which the seventeenth
 * past makes the ordinary case (0x47C94D..0x47C9C1). A building's has no such test.
 */
export const heightOnLeaving = (mount: MountClass, ground: number, y: number): number =>
  stoodOnLeaving(mount, ground, y) ? ground : y

/** The wedge count a vehicle's toggle writes for a pig it has stood on a wall tile
 * (0x47CA1E): one past the 25 the pig update throws a pig out of a wall at
 * (0x46D8A9). */
export const EXIT_WEDGE_FRAMES = 0x1a

/**
 * The wedge clock the clip's end leaves him on.
 *
 * Inside the same test that stands him on the ground, a vehicle's toggle asks
 * `Map::IsBlocked` about the spot (0x47CA0E) and, on a wall, sets the wedge count
 * to 26 (0x47CA1E). The next frame's count is past 25 with him still in the wall,
 * and the pig update throws him off it (0x46D8A9, `Pig::EjectFromWall`), so he gets
 * at once the hop a pig that walked in gets after 25 frames (`objects/getting-inside.md`).
 * A pig left in the air, and every pig out of a building, starts on nothing.
 *
 * @param blocked whether a pig may not BE at the spot (`TerrainQuery.walkable`).
 */
export const wedgeOnLeaving = (
  mount: MountClass,
  ground: number,
  y: number,
  blocked: boolean
): WedgeCount['wedgedFrames'] => (stoodOnLeaving(mount, ground, y) && blocked ? EXIT_WEDGE_FRAMES : 0)

/**
 * One frame of it. Moves the carry along and writes it onto the footing, which
 * is what the scene draws — the ground pin has already had its say this frame
 * and the door overrules it, exactly as the exe's own add does.
 *
 * Returns false once the clip's worth of it has run.
 */
export function advanceCarry(one: Carry, footing: LocomotionState, delta: number): boolean {
  // The wind-up first: nothing moves until the clip's own event 68 comes round,
  // which is what stops the pig sliding through his own crouch.
  let rest = delta
  if (one.hold > 0) {
    const held = Math.min(rest, one.hold)
    one.hold -= held
    rest -= held
  }
  const step = Math.min(rest, one.left)
  one.at.x += one.vx * step
  one.at.y += one.vy * step
  one.at.z += one.vz * step
  one.left -= step
  footing.x = one.at.x
  footing.y = one.at.y
  footing.z = one.at.z
  // Nothing falls while the door has hold of it.
  footing.airborne = null
  return one.left > 0
}
