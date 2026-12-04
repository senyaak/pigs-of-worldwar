// DRIVING — moving the thing the pig is sitting in.
//
// `[exe]` `objects/vehicles.md` § The motion register: the pig's own walk and
// turn slots hand a driver's request straight to the hull (`Pig::Walk`,
// 0x46AA48, into the hull's slot +0x04; `Pig::Turn`, 0x46AF4C, into slot
// +0x20). These are virtual calls, which is why a search for direct calls from
// the pig into the vehicle class once came up empty. The hull's slots park the
// request in the motion register `[veh+0xC0]` and its magnitude beside it, and
// the motion routine 0x49BA10 spends both in the same frame: the turn first,
// then the step along the hull's new heading (§ The motion routine). At the end
// of every frame the register is cleared (0x49DF1B..0x49DF47), so a request
// lasts one frame — a held key is what keeps a hull moving.
//
// Pure, seconds, game space, Y-down — and it knows no pig, the same way
// `movement.ts` does not.

import { fromExeSpeed } from './ballistics'
import { WALK_REQUEST } from './movement'
import { TURN_REQUEST, TURN_SPEED } from './locomotion'
import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'
import { WORLD_LIMIT } from './terrain'
import type { TerrainQuery } from './terrain'
import type { Building } from './indoors'

/**
 * **What backing up asks a hull for**, exe units a frame. The walk keys push
 * −64 (0x492BDF), and `Pig::Walk` caps a request at −32 (0x46AA1A) BEFORE it
 * hands a driver's on (0x46AA48), so a hull is asked for −32 — the same cap a
 * pig on foot backs up under (lib/game/movement.ts, `walkBackSpeed`). Forward
 * is `WALK_REQUEST`, 64 (0x492BCC). `[exe]` `objects/vehicles.md` § Where the
 * input reaches it.
 */
export const DRIVE_BACK_REQUEST = -32

/**
 * **The kinds that are asked for HALF**: 1 AM_TANK and 3 TANK
 * (lib/game/vehicles.ts), whose drive slot halves the request toward zero
 * (0x49B7C5). The carriers and the BOAT take it whole. `[exe]`
 * `objects/vehicles.md` § Slot +0x04.
 */
export const HALF_DRIVE_KINDS: ReadonlySet<Building['kind']> = new Set([1, 3])

/**
 * **…and HALF a pig's turn**, every kind alike. `[exe]` `objects/vehicles.md`
 * § Slot +0x20: 0x49B9E5 halves the pig's turn request toward zero, and the
 * motion routine yaws the hull by that many 4096ths a frame (0x49BAB7). The
 * pig's own 4-a-frame ramp is left out here as it is for the pig
 * (lib/game/locomotion.ts, `TURN_SPEED`).
 */
export const DRIVE_TURN_SCALE = 1 / 2

export const DRIVE_TURN = TURN_SPEED * DRIVE_TURN_SCALE

/**
 * **The hull's turn this frame**, as a share of a pig's `TURN_REQUEST`: the
 * pig's request halved TOWARD ZERO (0x49B9E5, `cdq; sub; sar 1`), so a held
 * key's 32 yaws it 16 and a joystick's 31 yaws it 15, not 15.5
 * (lib/game/stickDrive.ts).
 */
export const hullTurnShare = (turn: DriveIntent['turn']): number =>
  Math.trunc(turn * TURN_REQUEST * DRIVE_TURN_SCALE) / TURN_REQUEST

/**
 * **How far a hull goes in one frame**, exe world units — which is the
 * request as its drive slot leaves it, since the motion routine moves the hull
 * exactly that far along its heading, with no scale, delta or acceleration
 * (0x49BB04..0x49BC0C). `[exe]` `objects/vehicles.md` § Slot +0x04 and
 * § The speeds:
 *
 * - forward 64, back −32 (`DRIVE_BACK_REQUEST`);
 * - a TANK or an AM_TANK halved (0x49B7C5): 32 and −16;
 * - on water, any kind halved again (0x49B97C..0x49B991): a tank 16 and −8,
 *   a carrier 32 and −16.
 *
 * Both halvings are integer ones toward zero, and none of these numbers has a
 * remainder. `wet` is whether the point the drive slot probes is water
 * (`drivesWet`).
 */
export function driveRequest(kind: Building['kind'], walk: DriveIntent['walk'], wet: boolean): number {
  if (walk === 0) return 0
  let request = walk > 0 ? WALK_REQUEST : DRIVE_BACK_REQUEST
  if (HALF_DRIVE_KINDS.has(kind)) request = Math.trunc(request / 2)
  if (wet) request = Math.trunc(request / 2)
  return request
}

/**
 * **Whether the drive is asked for half on water: the tile under the hull's
 * centre.** `[exe]` `objects/hull-step.md` § The probe, 0x49B7DE..0x49B8E5:
 * the drive slot takes the hull's nose, one unit long and its lean included
 * (the rotation's first column, untransposed), cuts each of its x and z
 * toward zero and adds them to the hull's position cut toward zero, each
 * coordinate falling back to the hull's own outside the world's edge. A part
 * of a one-unit nose cuts to 0 unless it is exactly ±1 — a hull facing
 * exactly along a world axis, not pitched — so the probe is the hull's own
 * whole position, one unit off it only on an axis. It is asked before this
 * frame's turn, of the tile there: type 4 or 0xB under the water bit with
 * `IsInWater` agreeing (0x49B949..0x49B991), `TerrainQuery.isWater`'s three
 * questions.
 */
export function drivesWet(state: DriveState, query: TerrainQuery): boolean {
  const nose = leanBasis(hullTurn(state.heading), state.lean)({ x: 1, y: 0, z: 0 })
  const ownX = Math.trunc(state.x)
  const ownZ = Math.trunc(state.z)
  const probeX = ownX + Math.trunc(nose.x)
  const probeZ = ownZ + Math.trunc(nose.z)
  const x = Math.abs(probeX) <= WORLD_LIMIT ? probeX : ownX
  const z = Math.abs(probeZ) <= WORLD_LIMIT ? probeZ : ownZ
  return query.isWater(x, z)
}

/** Which vehicle it is, where it is and which way it points. Game space. */
export interface DriveState {
  /** The vehicle's kind (lib/game/vehicles.ts): what its drive is asked for
   * (`driveRequest`). */
  readonly kind: Building['kind']
  x: number
  /** The middle of its box, Y-down: how high it stands
   * (lib/game/hullSetDown.ts). */
  y: number
  z: number
  /** Radians; forward is `(sin h, cos h)`, as everywhere else. */
  heading: number
  /** How it leans so far (lib/game/hullLean.ts): the step goes through it
   * (`driveAxis`). A frame that stands leaves it at the lean the hull was
   * tested at (`DriveWorld.lean`); one that is undone puts it back. */
  lean: HullTilt
}

/** The keys, exactly as the walk takes them: -1, 0 or +1 for the walk, and
 * the turn as a share of a held key's request — a stick asks for less
 * (lib/game/stickDrive.ts). */
export interface DriveIntent {
  walk: number
  turn: number
}

export interface DriveWorld {
  query: TerrainQuery
  /**
   * Whether the hull's BODY, its middle at (x, y, z), pointing along
   * `heading` and leaning by `lean`, touches anything solid but itself
   * (lib/game/hullBody.ts, `hullBlocked`).
   */
  blocked(x: number, y: number, z: number, heading: number, lean: HullTilt): boolean
  /**
   * The middle of the hull's box, Y-down, once it is SET DOWN at (x, z)
   * pointing along `heading`: on the highest ground under its five probes,
   * however far that is from where it stands (lib/game/hullSetDown.ts).
   */
  setDown(x: number, z: number, heading: number): number
  /**
   * How the hull leans once it is LEANED at (x, z) pointing along `heading`,
   * from `from`, the lean it has so far: one frame's turn toward the ground
   * under its probes (lib/game/hullLean.ts, 0x49E610).
   */
  lean(x: number, z: number, heading: number, from: HullTilt): HullTilt
}

/** What one frame of driving came to. */
export interface DriveResult {
  /** True when the hull actually went somewhere. */
  moved: boolean
  /** True when the hull touched something solid and the whole frame was
   * taken back (`DriveWorld.blocked`) — the exe's 0x49E7A0 answering 1. What
   * water does to the hull itself is lib/game/hullWater.ts. */
  undone: boolean
}

/**
 * One frame. Mutates `state` in place, the way `updateLocomotion` does.
 *
 * The turn happens first and then the step, so a vehicle drives where the
 * player has just pointed it rather than a frame behind — the same order the
 * pig's own frame uses.
 *
 * **The step is the kind's request, in world units a frame** (`driveRequest`),
 * asked for half on water where the hull stands before the turn (`drivesWet`):
 * the request is made by the input before the motion routine turns the hull.
 * With no key held nothing is asked and nothing moves — no momentum. It goes
 * along `driveAxis`: the heading on a level hull, shorter and a little off it
 * on a leaning one.
 *
 * **The hull is SET DOWN on the ground where it now stands**, and that is
 * all the ground does to it. `[exe]` objects/vehicle-collision.md § Does a
 * hull fall?: the drive moves x and z and `0x49E720` puts the hull on its
 * probes' highest ground in the same frame, however far below or above — no
 * velocity, no fall, no damage, nothing refused. Driven off a ledge, it is at
 * the bottom on the next frame; driven up a hill, it rides up it.
 *
 * **…and it LEANS there** (0x49E808, lib/game/hullLean.ts), before its box is
 * tested again.
 *
 * **Touching anything solid takes the WHOLE frame back** — the move, the turn,
 * the height and the lean, with no slide along it. `[exe]` § Where it runs,
 * 0x49E7A0: the hull's box is swept where it moved to at the height and lean
 * it began with (0x49E7CE), and again once it is set down and leaned
 * (0x49E82A); a contact with anything that is not the ground either time puts
 * back its position, its height and its rotation, the lean being part of that
 * rotation (saved at 0x49BA54, restored at 0x49BE25).
 *
 * **The world's EDGE holds each coordinate on its own.** `[exe]`
 * `objects/vehicles.md` § The motion routine, 0x49BC3D..0x49BC8C: the new x
 * and the new z are each written back only while it is inside (−0x3000,
 * 0x3000) — the line a pig's own feet stop at, `WORLD_LIMIT` — so a hull
 * driven slantwise into the edge runs along it, and the turn goes ahead
 * whatever the step does. The bound is the same on both sides, so the exe's
 * z sign does not matter here.
 *
 * **x and z are written back as WHOLE numbers** (`wholeStep`), and the edge
 * is asked of the whole one (0x49BC3D tests what 0x49BC0C made).
 */
export function driveStep(
  state: DriveState,
  world: DriveWorld,
  intent: DriveIntent,
  delta: number
): DriveResult {
  if (intent.walk === 0 && intent.turn === 0) return { moved: false, undone: false }
  const request = driveRequest(state.kind, intent.walk, drivesWet(state, world.query))
  const heading = state.heading + hullTurnShare(intent.turn) * TURN_SPEED * delta
  let x = state.x
  let z = state.z
  if (request !== 0) {
    // Nothing about the ground refuses it: the far side of a ledge is simply
    // where it is set down.
    const distance = fromExeSpeed(request) * delta
    const axis = driveAxis(heading, state.lean)
    const toX = wholeStep(x, axis.x * distance)
    const toZ = wholeStep(z, axis.z * distance)
    if (Math.abs(toX) < WORLD_LIMIT) x = toX
    if (Math.abs(toZ) < WORLD_LIMIT) z = toZ
  }
  if (world.blocked(x, state.y, z, heading, state.lean)) return { moved: false, undone: true }
  const y = world.setDown(x, z, heading)
  const lean = world.lean(x, z, heading, state.lean)
  if (world.blocked(x, y, z, heading, lean)) return { moved: false, undone: true }
  const moved = x !== state.x || z !== state.z
  state.heading = heading
  state.x = x
  state.y = y
  state.z = z
  state.lean = lean
  return { moved, undone: false }
}

/**
 * **Where one coordinate of a driven hull lands**: the position and the
 * frame's step along that axis, each cut TOWARD ZERO, added.
 *
 * `[exe]` `objects/vehicles.md` § The motion routine, 0x49BC0C: the new x is
 * the old x cut to a whole number plus the step's x cut to a whole number,
 * and the z the same with the step's z subtracted (0x49BC3B), every cut by
 * 0x4AE390 (0x49BBF9, 0x49BC05, 0x49BC2A, 0x49BC36), which sets the FPU to
 * truncate. So a hull's x and z are whole numbers once it has driven, and a
 * slow slant loses each frame's fractions: a TANK heading a degree off an
 * axis, its sideways step under 1, never moves sideways at all. The remake's
 * z is the exe's negated and a cut toward zero is odd, so the same cut
 * serves both.
 */
export const wholeStep = (at: number, step: number): number => Math.trunc(at) + Math.trunc(step)

/**
 * **Where one unit of request takes the hull across the ground**, game x and
 * z, through its turn and its lean so far.
 *
 * `[exe]` `objects/vehicles.md` § The motion routine, 0x49BB04..0x49BBBC: the
 * step is `(v, 0, 0)` through the hull's rotation, copied whole from the
 * body (0x49BB31..0x49BB40) — the 3×3 the leans write too
 * (`objects/vehicle-collision.md` § The box turns with the hull, 0x4A83EE,
 * 0x4A850E) — and only its x and z are kept, the z subtracted (0x49BC0C..
 * 0x49BC3B). The rotation is handed over TRANSPOSED (0x404E80 at 0x49BB76),
 * so the step is the matrix's first ROW, not the hull's
 * own x axis (`objects/getting-inside.md` reads the same pair the same way;
 * `vehicle-collision.md` § The box turns with the hull: `Mᵀ·x̂` with z
 * negated, which is `M·x̂` only for a turn about the vertical). So:
 *
 * - level, it is the heading, `(sin h, cos h)`, at full length;
 * - pitched by φ and heading along the world's x, it is `cos φ` long — the
 *   ground a nosed-up hull does not cover;
 * - heading along the world's z, the pitch leaves it whole and the roll ψ
 *   shortens it to `cos ψ`;
 * - in between, the lean shortens it and bends it off the heading.
 *
 * The rotation is the remake's composed one (lib/game/hullFrame.ts,
 * `leanBasis`), so the row is read off it: the world x that the hull's own x
 * and z axes come to.
 */
export function driveAxis(heading: number, lean: HullTilt): { x: number; z: number } {
  const rotate = leanBasis(hullTurn(heading), lean)
  return { x: rotate({ x: 1, y: 0, z: 0 }).x, z: -rotate({ x: 0, y: 0, z: 1 }).x }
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
