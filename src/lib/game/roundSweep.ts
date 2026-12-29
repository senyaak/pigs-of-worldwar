// WHAT A GUN'S ROUND REACHES of the bodies standing in its way: the map's boxes, the
// crates and the pigs, each by the round's own shape.
//
// - A gun's round and a dart are the null point, met anywhere on their travel, on the
//   face they came in by (`movement/sweep-point-mover.md`, 0x405F00).
// - `[exe]` A flame (a ball of 64) and the 15 ROCKET (a box of 64) have a size, and the
//   sweep asks about one whole frame of theirs (`movement/sweep.md` § The test). The step
//   being longer than their extent, their CENTRE is followed: one that goes into a body
//   from outside is put back one extent short of it (0x407247..0x40725E), and what the
//   round touches there with its own shape is what it meets, the ground among it
//   (0x40764A, 0x4076C5; `weapons/fire/body-and-ground.md`). Otherwise the shape is asked
//   where the frame ends, and so it is for a round that began the frame inside a body.
//
// The remake flies a frame in pieces, so what a sized round comes to is worked out for the
// frame it is in, and holds from the piece that brings it that far (`arrived`). A frame that
// meets no body is not touched here: the ground stops it in pieces, at its centre.
//
// Pure, game space, Y-down.

import { FRAME_SECONDS } from './ballistics'
import type { CrateMet } from './bodyTouch'
import { boxEntry } from './boxEntry'
import { extentOf, movedTo } from './boxesMet'
import type { SolidBody } from './boxesMet'
import { groundBox } from './boxGround'
import { leftToEnd } from './frameWay'
import type { FrameWay } from './frameWay'
import type { Obstacle } from './obstacles'
import type { Oriented, Vec } from './orientedBox'
import type { Pig } from './game'
import { meetsBox } from './projectileBody'
import type { Shot } from './projectile'
import { liftCentre, touchGround } from './sphereGround'
import { sweepWalk } from './sweepWalk'
import type { TerrainQuery } from './terrain'

/** A body a round can meet, and its box where it now is. */
export type Standing = { box: Oriented } & ({ obstacle: Obstacle } | { crate: CrateMet } | { pig: Pig })

/** What a sized round's frame comes to: where the sweep leaves its body, which bodies it
 * touches there, and whether the round has flown that far. */
export interface FrameSwept {
  body: SolidBody
  at: Vec
  met: Standing[]
  arrived: boolean
}

const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

/** How far a round goes in a frame. */
export const frameLength = (shot: Shot): number => Math.hypot(shot.vx, shot.vy, shot.vz) * FRAME_SECONDS

/** Where the frame a round is flying ends if nothing stops it. */
export const frameEnd = (shot: Shot, way: FrameWay): Vec => ({
  x: way.from.x + shot.vx * FRAME_SECONDS,
  y: way.from.y + shot.vy * FRAME_SECONDS,
  z: way.from.z + shot.vz * FRAME_SECONDS
})

/** The bodies a point meets on its way `from` the place it was tested at last. */
export const pointMeets = (at: Vec, from: Vec, way: FrameWay, bodies: readonly Standing[]): Standing[] =>
  bodies.filter(({ box }) => !leftToEnd(way, box) && boxEntry(box, from, at) !== null)

/** The frame a round of some size is flying, swept whole among `bodies`. */
export function sweepFrame(shot: Shot, body: SolidBody, way: FrameWay, bodies: readonly Standing[]): FrameSwept {
  const { at, met } = sweepWalk(way.from, frameEnd(shot, way), extentOf(body), bodies, (centre, one) =>
    meetsBox(movedTo(body, centre), one.box) ? one : null
  )
  // The nudge keeps a sum of pieces from stopping a hair short of the place.
  const arrived = way.ended || apart(shot, way.from) >= apart(at, way.from) - 1e-6
  return { body: movedTo(body, at), at, met, arrived }
}

/** Whether a round of some size touches the ground where it is: a ball by 0x40AB10, a box
 * by its corners (0x40E6D0). */
export const touchesLand = (body: SolidBody, query: TerrainQuery): boolean =>
  'sphere' in body
    ? touchGround(query, liftCentre(query, body.sphere, body.radius), body.radius) !== null
    : groundBox(body.box, (x, z) => query.height(x, z), true) !== null

/** How low a body reaches: what touches level water (Y-down, so the largest y). */
export const lowestOf = (body: SolidBody): number =>
  'sphere' in body
    ? body.sphere.y + body.radius
    : body.box.centre.y + body.box.axes.reduce((sum, axis, k) => sum + Math.abs(axis.y) * body.box.half[k], 0)
