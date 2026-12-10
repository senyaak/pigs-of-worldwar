// A TRAIL ON ITS CARRIER: when the trail effect is made on a projectile, and
// where it stands each frame after (lib/game/trailMap.ts says which effect a
// kind carries; lib/game/trail.ts what the effect lays).
//
// Read in `weapons/fire/rocket-trail.md` and
// `weapons/fire/constructor-other-switch.md` (the disasm repo):
//
// - **When.** A trail the constructor, a destructor or the let-go hangs is
//   made with its carrier. One the update's map gives is made on the frame
//   the carrier's age `[proj+0xA4]` reaches 2 (0x43673E..0x43674F); the age is
//   counted only in states 2, 4 and 5 (0x43672D..0x436738), so a carrier that
//   arms in state 0 starts counting when it leaves it
//   (`weapons/fire/past-its-life.md`): the frame after its row's `+0x14`
//   arming frames.
// - **Where.** At the carrier, or — the missiles' 0x4367AD — `behind` units
//   back along the line it moved over its last frame: the offset (0, −200, 0)
//   is turned by the carrier's matrix (0x48A428..0x48A488), whose +y is that
//   frame's movement over its length (0x436163..0x436297), so it swings round
//   behind the missile as its path turns. A frame it does not move leaves the
//   matrix as it was.
// - **The first position stands on a stale byte, a defect of the exe.**
//   0x487620 takes the effect's first position (0x48A3D0 at 0x487756) before
//   0x4878DB writes the rotate byte `[+0xD0]`, and nothing in between clears
//   it, so the offset is turned by whatever the pool slot's last effect left
//   there. A slot no effect has used holds 0 (`effects/pool.md`): the offset
//   is taken unturned, 200 straight BELOW the missile, and that is where
//   Init's particle goes and what the first update measures its halfway
//   particle from. The remake keeps no pool of slots, so every trail is born
//   in a fresh one (docs/facts/exe-fixes.md). The reused slot's case — the
//   first puff turned behind the missile when the slot's last effect left a
//   byte of 1 — waits on the effect pool,
//   https://github.com/senyaak/pigs-of-worldwar/issues/807.
// - **The flame's 0x1B** lays its lines along the flame's pitch and yaw at
//   birth, the way it was sent (0x487780..0x48789A;
//   `weapons/fire/flame-trail.md` § The maker): the carrier keeps the
//   velocity it was first followed with, and hands each frame's to the
//   drops (0x48B269; lib/game/flameTrail.ts).
//
// Pure, game space (Y-down), stepped in whole exe frames.

import { advanceFlameTrail, flameDirection, flamePuffs, flameTrailSpent, hangFlameTrail } from './flameTrail'
import type { FlameTrail } from './flameTrail'
import type { Mote } from './motes'
import type { Point } from './pose'
import type { Random } from './random'
import { fromExeY, toExeY } from './terrain'
import { TrailId, advanceTrail, hangTrail, trailEffect, trailSpent } from './trail'
import type { Trail } from './trail'
import type { TrailHang } from './trailMap'

/** The age the update's dispatch makes its trail at (0x43674D). */
export const TRAIL_BIRTH_AGE = 2

/** A unit vector in the exe's own axes: up-positive y, heights doubled
 * (lib/game/terrain.ts `fromExeY`). */
type ExeDirection = Point

/** A trail once it is made: one of the four that lay along the way they
 * came, or the flame's. */
export type HungTrail = Trail | FlameTrail

/** Whether it is the flame's 0x1B. */
export const isFlameTrail = (trail: HungTrail): trail is FlameTrail => trail.effect.id === TrailId.Flame

/** One carrier's trail, before and after it is made. */
export interface TrailCarrier {
  hang: TrailHang
  /** The carrier's arming frames, its row's `+0x14`: frames in state 0 that
   * count no age. */
  arming: number
  /** The frames it has been followed. */
  frames: number
  /** The effect once it is made. */
  trail: HungTrail | null
  /** Its velocity, a distance a frame, the first frame it was followed with
   * one: the way it was sent. */
  launch: Point | null
  /** Where the carrier was last frame, or null before its first. */
  was: Point | null
  /** The way it moved over the last frame it moved — its matrix's +y — or
   * null before it has moved at all. */
  heading: ExeDirection | null
}

export const beginCarrier = (hang: TrailHang, arming: number): TrailCarrier => ({
  hang,
  arming,
  frames: 0,
  trail: null,
  launch: null,
  was: null,
  heading: null
})

/** The way a game-space move points, as a unit vector in the exe's axes, or
 * null for no move at all. */
const exeDirection = (from: Point, to: Point): ExeDirection | null => {
  const x = to.x - from.x
  const y = -toExeY(to.y - from.y)
  const z = to.z - from.z
  const length = Math.hypot(x, y, z)
  if (length === 0) return null
  return { x: x / length, y: y / length, z: z / length }
}

/**
 * Where the effect stands for a carrier at `at`: the exe's offset (0,
 * −behind, 0), turned by the matrix whose +y is `heading` — so `behind`
 * back along it — or taken as it is, straight below, when `heading` is null.
 */
export const hangPoint = (at: Point, behind: number, heading: ExeDirection | null): Point => {
  if (behind === 0) return { x: at.x, y: at.y, z: at.z }
  // (0, −behind, 0) in the exe's axes, unturned or turned.
  const offset = heading === null ? { x: 0, y: -behind, z: 0 } : { x: -behind * heading.x, y: -behind * heading.y, z: -behind * heading.z }
  // Up-positive in the exe, so the sign turns on the way into game space.
  return { x: at.x + offset.x, y: at.y - fromExeY(offset.y), z: at.z + offset.z }
}

/** One exe frame of a trail that is up, its carrier at `at` and moving at
 * `velocity`, or gone (both null). */
const advanceHung = (trail: HungTrail, at: Point | null, velocity: Point | null, random: Random): void => {
  if (isFlameTrail(trail)) advanceFlameTrail(trail, at, velocity, random)
  else advanceTrail(trail, at, random)
}

/** The flame's trail needs the flame's velocity; nothing else does. */
const needVelocity = (velocity: Point | null): Point => {
  if (velocity === null) throw new Error("a flame trail is followed with its flame's velocity")
  return velocity
}

/**
 * One exe frame of the carrier: `at` is where it is, or null once it is
 * gone — its trail then lays nothing more and what is up ages out. The frame
 * the trail is made, Init lays its particles; it lays from the next.
 * `velocity` is the carrier's own, a distance a frame: the flame's trail
 * needs it, the rest do not.
 */
export function stepCarrier(carrier: TrailCarrier, at: Point | null, random: Random, velocity: Point | null = null): void {
  if (at === null) {
    if (carrier.trail !== null) advanceHung(carrier.trail, null, null, random)
    return
  }
  if (carrier.launch === null && velocity !== null) carrier.launch = { x: velocity.x, y: velocity.y, z: velocity.z }
  if (carrier.was !== null) {
    const moved = exeDirection(carrier.was, at)
    if (moved !== null) carrier.heading = moved
  }
  carrier.was = { x: at.x, y: at.y, z: at.z }
  carrier.frames += 1
  if (carrier.trail !== null) {
    const flame = isFlameTrail(carrier.trail)
    advanceHung(carrier.trail, hangPoint(at, carrier.hang.behind, carrier.heading), flame ? needVelocity(velocity) : null, random)
    return
  }
  const due = carrier.hang.made ? carrier.frames === 1 : carrier.frames - carrier.arming === TRAIL_BIRTH_AGE
  if (!due) return
  // The stale rotate byte of a fresh slot: 0, the offset unturned.
  const where = hangPoint(at, carrier.hang.behind, null)
  const id = carrier.hang.effect
  carrier.trail = id === TrailId.Flame ? hangFlameTrail(where, flameDirection(needVelocity(carrier.launch))) : hangTrail(trailEffect(id), where)
}

/** What of its trail is up, to be drawn. */
export const carrierMotes = (carrier: TrailCarrier): Mote[] => {
  if (carrier.trail === null) return []
  return isFlameTrail(carrier.trail) ? flamePuffs(carrier.trail) : carrier.trail.motes
}

/** Whether a carrier that is gone has nothing left to draw. */
export const carrierSpent = (carrier: TrailCarrier): boolean => {
  if (carrier.trail === null) return true
  return isFlameTrail(carrier.trail) ? flameTrailSpent(carrier.trail) : trailSpent(carrier.trail)
}
