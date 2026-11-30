// DRIVING — moving the thing the pig is sitting in.
//
// **This is the remake's, and the search that says so is worth keeping**,
// because the next person to look will otherwise repeat it. The exe drives
// vehicles — the manual is explicit ("be careful who you drive into when you
// are in a tank", "driving them all across the map in one go") — and the
// machinery is half visible:
//
// - `[veh+0xC0]` is a MOTION REGISTER. `Vehicle::ChangeAim` ORs the turret's
//   two bits into it (0x10 up, 0x20 down) and 0x49B9E0 ORs a direction's two
//   (8 forward, 4 back) off a signed argument, parking the magnitude at
//   `[+0xF0]` or `[+0xEC]`.
// - The RAM refuses outright unless that register is non-zero (0x478092), so a
//   parked vehicle touches nobody — which makes the register the exe's own
//   definition of "is it moving".
// - `0x49ED70` displaces the hull `arg * 2` along its heading through the
//   standard 0x44E620.
//
// What was NOT found, after sweeping every call from the pig's region into the
// vehicle class, every non-pig caller of it, every read and write of `[+0xC0]`,
// `[+0xEC]` and `[+0xF0]`, and the whole riding arm of the pig's state machine
// (0x46E112 — which turns out to be the door glide and the animation player,
// and nothing else): **where the input sets bits 4 and 8.** `0x49ED70` has no
// caller either. `objects/vehicles.md` records the negative in full.
//
// So the SHAPE here is the manual's and the numbers are ours. Speed especially:
// nothing in the exe states one, and 0x49ED70's `arg * 2` is a scale without a
// magnitude behind it. `[CHECK — remake]` on the speed; the turn is read
// (`DRIVE_TURN_SCALE`).
//
// Pure, seconds, game space, Y-down — and it knows no pig, the same way
// `movement.ts` does not.

import { walkSpeed } from './movement'
import { TURN_SPEED } from './locomotion'
import { WORLD_LIMIT } from './terrain'
import type { TerrainQuery } from './terrain'
import { GRUNT_WALK_GRANT } from './walkGrant'

/**
 * **How much faster than a pig a vehicle is.** `[CHECK — remake]`.
 *
 * A tank that moved at a walk would be pointless and one that crossed the map
 * in a turn would be the whole game, so this is the first honest guess between
 * them: half again a GRUNT's walk, whoever drives (the guess was made against
 * that walk, before a pig's walk followed its record). The manual's own claim for the carriers —
 * "picking up a group of your chums and driving them all across the map in one
 * go" — argues for the upper end, and play is what settles it.
 */
export const DRIVE_SCALE = 1.5

/**
 * **…and HALF a pig's turn**, every kind alike. `[exe]` `objects/vehicles.md`
 * § Slot +0x20: 0x49B9E5 halves the pig's turn request toward zero, and the
 * motion routine yaws the hull by that many 4096ths a frame (0x49BAB7). The
 * pig's own 4-a-frame ramp is left out here as it is for the pig
 * (lib/game/locomotion.ts, `TURN_SPEED`). Read, unlike the speed above.
 */
export const DRIVE_TURN_SCALE = 1 / 2

export const DRIVE_SPEED = walkSpeed(GRUNT_WALK_GRANT) * DRIVE_SCALE
export const DRIVE_TURN = TURN_SPEED * DRIVE_TURN_SCALE

/** Where a vehicle is and which way it points. Game space. */
export interface DriveState {
  x: number
  /** The middle of its box, Y-down: how high it stands
   * (lib/game/hullSetDown.ts). */
  y: number
  z: number
  /** Radians; forward is `(sin h, cos h)`, as everywhere else. */
  heading: number
}

/** The keys, exactly as the walk takes them: -1, 0 or +1 on each axis. */
export interface DriveIntent {
  walk: number
  turn: number
}

export interface DriveWorld {
  query: TerrainQuery
  /**
   * Whether the hull's BODY, its middle at (x, y, z) and pointing along
   * `heading`, touches anything solid but itself (lib/game/hullBody.ts,
   * `hullBlocked`).
   */
  blocked(x: number, y: number, z: number, heading: number): boolean
  /**
   * The middle of the hull's box, Y-down, once it is SET DOWN at (x, z)
   * pointing along `heading`: on the highest ground under its five probes,
   * however far that is from where it stands (lib/game/hullSetDown.ts).
   */
  setDown(x: number, z: number, heading: number): number
}

/** What one frame of driving came to. */
export interface DriveResult {
  /** True when the hull actually went somewhere. */
  moved: boolean
  /** True when the hull touched something solid and the whole frame was
   * taken back (`DriveWorld.blocked`) — the exe's 0x49E7A0 answering 1. */
  undone: boolean
  /** …and whether it is now over water, which is the manual's one warning
   * about where a vehicle may go. Reported, not enforced: which kinds are
   * amphibious is only their NAMES saying so (lib/game/vehicles.ts). */
  wet: boolean
}

/**
 * One frame. Mutates `state` in place, the way `updateLocomotion` does.
 *
 * The turn happens first and then the step, so a vehicle drives where the
 * player has just pointed it rather than a frame behind — the same order the
 * pig's own frame uses.
 *
 * **The hull is SET DOWN on the ground where it now stands**, and that is
 * all the ground does to it. `[exe]` objects/vehicle-collision.md § Does a
 * hull fall?: the drive moves x and z and `0x49E720` puts the hull on its
 * probes' highest ground in the same frame, however far below or above — no
 * velocity, no fall, no damage, nothing refused. Driven off a ledge, it is at
 * the bottom on the next frame; driven up a hill, it rides up it.
 *
 * **Touching anything solid takes the WHOLE frame back** — the move, the turn
 * and the height, with no slide along it. `[exe]` § Where it runs, 0x49E7A0:
 * the hull's ellipsoid is swept where it moved to, before it is set down
 * (0x49E7CE), and again after (0x49E82A); a contact with anything that is not
 * the ground either time puts back its position, its height and its rotation
 * (saved at 0x49BA54, restored at 0x49BE25).
 *
 * **The world's EDGE holds each coordinate on its own.** `[exe]`
 * `objects/vehicles.md` § The motion routine, 0x49BC3D..0x49BC8C: the new x
 * and the new z are each written back only while it is inside (−0x3000,
 * 0x3000) — the line a pig's own feet stop at, `WORLD_LIMIT` — so a hull
 * driven slantwise into the edge runs along it, and the turn goes ahead
 * whatever the step does. The bound is the same on both sides, so the exe's
 * z sign does not matter here.
 */
export function driveStep(
  state: DriveState,
  world: DriveWorld,
  intent: DriveIntent,
  delta: number
): DriveResult {
  const wetNow = (): boolean => world.query.isWater(state.x, state.z)
  if (intent.walk === 0 && intent.turn === 0) return { moved: false, undone: false, wet: wetNow() }
  const heading = state.heading + intent.turn * DRIVE_TURN * delta
  let x = state.x
  let z = state.z
  if (intent.walk !== 0) {
    // Nothing about the ground refuses it: the far side of a ledge is simply
    // where it is set down.
    const distance = intent.walk * DRIVE_SPEED * delta
    const toX = x + Math.sin(heading) * distance
    const toZ = z + Math.cos(heading) * distance
    if (Math.abs(toX) < WORLD_LIMIT) x = toX
    if (Math.abs(toZ) < WORLD_LIMIT) z = toZ
  }
  if (world.blocked(x, state.y, z, heading)) return { moved: false, undone: true, wet: wetNow() }
  const y = world.setDown(x, z, heading)
  if (world.blocked(x, y, z, heading)) return { moved: false, undone: true, wet: wetNow() }
  const moved = x !== state.x || z !== state.z
  state.heading = heading
  state.x = x
  state.y = y
  state.z = z
  return { moved, undone: false, wet: wetNow() }
}

/**
 * The BOX yaw that matches a heading.
 *
 * `boxOf` stores the model's own turn, and a model's +x points along
 * `(cos turn, −sin turn)` where this engine's forward is `(sin h, cos h)`
 * (lib/game/obstacles.ts). Solving the two gives a quarter turn between them,
 * and a hull that is longer than it is wide has to carry it or its collision
 * box would sit across the way it is driving.
 */
export const hullTurn = (heading: number): number => heading - Math.PI / 2
