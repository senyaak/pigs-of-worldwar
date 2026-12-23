// Where 34 HOMING MISSILE and 58 AIR STRIKE are going — the target a press
// puts down, and which press does what.
//
// Read whole in `weapons/targeting.md` (the disasm repo): the weapon-in-hand
// handler 0x493BB0, the FIRE handler's placement block 0x4938C0..0x493A89,
// the fire switch's arm 0x493EA3 and the snap 0x497B40. What the player sees:
//
// - the moment the missile comes into the trotters a targeting view opens
//   (the camera goes up over the field, lib/game/targetView.ts; the battle
//   holds it in lib/game/homingAim.ts);
// - the first FIRE press puts the target down where the view looks
//   (`groundPoint`, lib/game/targetView.ts) — onto a
//   pig if one stands within 1024 of it, measured flat — turns the pig to face
//   it, and closes the view;
// - the press after that is an ordinary gauge press, and its release fires
//   the missile at the target (lib/game/homing.ts).
//
// Pure, game space (Y-down), like the rest of lib/game. Nothing here draws or
// makes a noise: a placement says what it snapped onto and whoever presents
// the battle squeals for it.

import { originY } from './body'
import { SKILL } from './skills'
import { TO_UNITS } from './targetView'
import type { Point } from './pose'
import type { Pig } from './game'

/** The skill this is for. 57, 58 and 59 open the same view (byte map
 * 0x493DC4) but place and fire at one press (0x493F93). */
export const HOMING_SKILL = 34

/** The skills that take the targeting view: 34, 57 SPECIAL OPS, 58 AIR
 * STRIKE and 59 CLUSTER AIR STRIKE (byte map 0x493DC4,
 * `weapons/fire/airstrike-press.md`). */
export const TARGETED: ReadonlySet<number> = new Set([
  HOMING_SKILL,
  SKILL.SPECIAL_OPS,
  SKILL.AIR_STRIKE,
  SKILL.CLUSTER_AIR_STRIKE
])

/** The ones of those whose press puts the point down and fires at once, the
 * fire switch's arm 0x493F93 (57..59). */
export const STRIKES: ReadonlySet<number> = new Set([SKILL.SPECIAL_OPS, SKILL.AIR_STRIKE, SKILL.CLUSTER_AIR_STRIKE])

/** The PAGE keys' ramp on the strike's bearing: a fresh press turns it 2, each
 * held frame 2 more, at most 0x40 a frame (0x4962A7, 0x49637B..0x49639D,
 * `weapons/fire/airstrike-press.md`). */
export const BEARING_STEP = 2
export const BEARING_RAMP = 0x40

/** How near a pig — or, with no pig, a vehicle, building, breakable or
 * pickup — must stand to the point for the target to snap onto it: 0x400,
 * the snap's starting `ebp` (0x497B59). */
export const SNAP_REACH = 0x400

/** One turn of the exe's angles, the units every bearing here is in. */
export const ANGLE_UNITS = 4096

/** Which press it was, in the order the player makes them. */
export enum TargetPress {
  /** The view is up: this press puts the target down (0x4938C0). */
  Place = 'place',
  /** The view is down and a target is placed: an ordinary gauge press, whose
   * release fires (0x493A8E, then 0x493EA3 lets it through). */
  Charge = 'charge',
  /** 57 SPECIAL OPS, 58 AIR STRIKE or 59 with the view up: the press puts the
   * point down AND fires, at once (0x493F93). */
  Strike = 'strike',
  /** Nothing in hand that targets, or nothing placed to fire at. */
  None = 'none'
}

/** The view and the target of the pig that holds the missile. */
export interface Targeting {
  /** Whether the targeting view is up (raised at 0x493C71). */
  open: boolean
  /** Where the missile will go — kept on the pig (0x49395A) — or null
   * while nothing has been placed. */
  target: Point | null
  /** The airstrikes' bearing, 4096ths — `[game+0x45E]`, zeroed when a
   * targeted skill comes into the trotters (0x493C77) and turned by the PAGE
   * keys while 57..59 is up (0x496358). */
  bearing: number
  /** The PAGE keys' ramp `[game+0x308]`, and which way they were held last
   * frame (−1 PAGE UP, +1 PAGE DOWN, 0 neither). */
  ramp: number
  held: number
}

/** What a placement came to. */
export interface Placement {
  /** The target, snapped. */
  target: Point
  /** The pig it snapped onto, which squeals for it (0x497F06), or null. */
  pig: Pig | null
  /** The heading the placing pig turns to, toward the target (0x493A47), in
   * this engine's convention: forward is `(sin h, cos h)`. */
  facing: number
}

export const createTargeting = (): Targeting => ({ open: false, target: null, bearing: 0, ramp: 0, held: 0 })

/**
 * A skill has come into the trotters. Every site that puts one into the hand
 * calls the weapon-in-hand handler with 1 (`weapons/fire/weapon-in-hand-camera.md`),
 * and its arm for 34 raises the flag (0x493C71). Anything else in hand leaves
 * it down.
 */
export function takeInHand(state: Targeting, skill: number | null): void {
  state.open = skill !== null && TARGETED.has(skill)
  if (state.open) state.bearing = 0
}

/** …and put away: the handler's 0 arm for 34 drops the flag first thing
 * (0x493CFC). */
export function putAway(state: Targeting): void {
  state.open = false
}

/**
 * Which press a FRESH press of FIRE is, for a pig holding `skill`.
 *
 * With the view up it places (0x4938C9 tests the flag); with it down the
 * press falls to the gauge (0x493A8E) and the fire switch's arm for 34 lets
 * the release through because the flag is down (0x493EA3). A closed view with
 * nothing placed is a state the exe's flow does not reach — the view opens
 * every time the missile is taken in hand — and the press does nothing.
 */
export function pressOf(state: Targeting, skill: number | null): TargetPress {
  // 57..59 reach the fire switch at the press — no gauge — and its arm
  // 0x493F93 places and fires at once (`weapons/fire/airstrike-press.md`).
  if (skill !== null && STRIKES.has(skill)) return state.open ? TargetPress.Strike : TargetPress.None
  if (skill !== HOMING_SKILL) return TargetPress.None
  if (state.open) return TargetPress.Place
  return state.target === null ? TargetPress.None : TargetPress.Charge
}

/** The flat distance the snap measures: 0x44E850 over whole units, with the
 * candidate's height replaced by the point's (0x497C27..0x497C38). */
const flatDistance = (a: Point, b: Point): number => {
  const dx = Math.trunc(a.x) - Math.trunc(b.x)
  const dz = Math.trunc(a.z) - Math.trunc(b.z)
  return Math.trunc(Math.sqrt(dx * dx + dz * dz))
}

/**
 * Snap a point onto what stands near it — 0x497B40, read to its end.
 *
 * Every pig on the field is a candidate, a dead one included; a pig whose
 * body is gone is not (the snap skips state 8; state 1, a pig not yet in the
 * battle, has no counterpart here). Strictly under `SNAP_REACH`, measured
 * flat, the NEAREST wins and the target becomes the pig's own position —
 * its body origin, the point every blow is measured against
 * (lib/game/body.ts). Only when no pig is taken do `things` get the same
 * test: the vehicles, buildings, breakables and pickups of the exe's object
 * list (body types 0x1358..0x135B, 0x497D67), each by its own position.
 */
export function snapTarget(point: Point, pigs: readonly Pig[], things: readonly Point[]): Omit<Placement, 'facing'> {
  let nearest = SNAP_REACH
  let at: Point = { x: point.x, y: point.y, z: point.z }
  let taken: Pig | null = null
  for (const pig of pigs) {
    if (pig.gone) continue
    const body = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    const away = flatDistance(body, point)
    if (away >= nearest) continue
    nearest = away
    at = body
    taken = pig
  }
  if (taken) return { target: at, pig: taken }
  for (const thing of things) {
    const away = flatDistance(thing, point)
    if (away >= nearest) continue
    nearest = away
    at = { x: thing.x, y: thing.y, z: thing.z }
  }
  return { target: at, pig: null }
}

/**
 * The exe's bearing from one point to another — 0x44E8E0: `atan2(dz, dx)`
 * and `atan2(dy, flat)` in 4096ths, truncated and masked to a turn
 * (0x44E8A0), each 0 when both its arguments are. The exe's factor is a hair
 * short (`TO_UNITS`), so a right angle is 0x3FF: a line straight up leans by
 * one (`turns/drop-and-shove.md` § A pig dead in the middle). `dy` is
 * UP-positive, the exe's own sense, so this engine's Y-down difference is negated; x and z
 * are the exe's own (lib/formats/pog.ts says why the map is not mirrored).
 */
export function bearingOf(from: Point, to: Point): { yaw: number; pitch: number } {
  const dx = Math.trunc(to.x) - Math.trunc(from.x)
  const dy = Math.trunc(from.y) - Math.trunc(to.y)
  const dz = Math.trunc(to.z) - Math.trunc(from.z)
  const angle = (b: number, a: number): number =>
    a === 0 && b === 0 ? 0 : Math.trunc(Math.atan2(b, a) * TO_UNITS) & (ANGLE_UNITS - 1)
  return { yaw: angle(dz, dx), pitch: angle(dy, Math.trunc(Math.hypot(dx, dz))) }
}

/** An exe yaw, forward `(cos a, sin a)`, as this engine's heading, forward
 * `(sin h, cos h)`: the same direction, a quarter turn the other way round. */
export const headingOfYaw = (yaw: number): number => Math.PI / 2 - (yaw * 2 * Math.PI) / ANGLE_UNITS

/** …and back, in whole units. */
export const yawOfHeading = (heading: number): number =>
  Math.round(((Math.PI / 2 - heading) * ANGLE_UNITS) / (2 * Math.PI)) & (ANGLE_UNITS - 1)

/**
 * The placement press: the view's ground point, snapped; the target kept on
 * the pig and the view closed (0x49395A..0x493992); and the pig turned to
 * face it (0x493A2E..0x493A47).
 */
export function place(
  state: Targeting,
  placer: Pig,
  ground: Point,
  pigs: readonly Pig[],
  things: readonly Point[]
): Placement {
  const snapped = snapTarget(ground, pigs, things)
  state.target = snapped.target
  state.open = false
  const from = { x: placer.position.x, y: originY(placer.position.y, placer.body), z: placer.position.z }
  return { ...snapped, facing: headingOfYaw(bearingOf(from, snapped.target).yaw) }
}

/**
 * The PAGE keys on the airstrikes' bearing, one frame — the targeting arm's
 * block for 57..59 (0x49633F..0x49642B, `weapons/fire/airstrike-press.md`).
 * `keys` is −1 for PAGE UP (input bit 0x400, which turns it DOWN), +1 for PAGE
 * DOWN (0x800, UP), 0 for neither or both. A fresh press sets the ramp to
 * `BEARING_STEP`, a held one adds as much up to `BEARING_RAMP`; the bearing
 * moves by the ramp and wraps to a turn.
 */
export function turnBearing(state: Targeting, keys: number): void {
  if (keys !== 0) {
    state.ramp = keys === state.held ? Math.min(state.ramp + BEARING_STEP, BEARING_RAMP) : BEARING_STEP
    state.bearing = (state.bearing + keys * state.ramp) & (ANGLE_UNITS - 1)
  }
  state.held = keys
}

/** What the strike's press came to: where the airship goes, the bearing it
 * comes in on, and the heading the pig turns to, this engine's convention. */
export interface StrikeOrder {
  target: Point
  bearing: number
  facing: number
}

/**
 * The airstrikes' press, 0x493F93: the view's ground point as it is — no snap
 * (0x497B40 is not called) — kept on the pig with the bearing
 * (0x493FCF..0x493FE4), the pig turned to face it (0x4940E6..0x4940FD) and the
 * view closed (0x4941FB).
 */
export function strike(state: Targeting, placer: Pig, ground: Point): StrikeOrder {
  state.target = { x: ground.x, y: ground.y, z: ground.z }
  state.open = false
  const from = { x: placer.position.x, y: originY(placer.position.y, placer.body), z: placer.position.z }
  return {
    target: { ...state.target },
    bearing: state.bearing,
    facing: headingOfYaw(bearingOf(from, state.target).yaw)
  }
}
