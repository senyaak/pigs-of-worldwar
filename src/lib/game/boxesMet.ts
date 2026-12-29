// WHICH OF THE MAP'S BOXES A PROJECTILE'S BODY TOUCHES on a piece of its way, and
// the face it touches one on.
//
// `[exe]` A building, a vehicle, a prop and a crate are the box class
// (`movement/collision-box.md`), and so is a ramp, a step and a roof, the thin
// turned plank (`objects/ramps.md`; lib/game/obstacles.ts, `orientedOf`). A
// projectile meets each by the pair test of its own kind's shape against that box
// (`weapons/fire/collider-by-kind.md`, the switch at 0x432211;
// lib/game/projectileBody.ts, `meetsBox`): the null point 0x4084C0, a sphere by
// 0x404200, a box by 0x402610.
//
// None of the three has its middle go through a box thinner than its step:
//
// - the null point is met anywhere on its travel, on the face it came in by
//   (`movement/sweep-point-mover.md`, 0x405F00);
// - a sphere or a box that moved farther than its extent has its centre followed,
//   and is tested where that leaves it (`movement/sweep.md` § The test;
//   lib/game/sweepWalk.ts). One that moved less is tested at its end alone,
//   and reaches back from there to a box its centre has crossed.
//
// Pure, game space (Y-down).

import { boxContact } from './boxContact'
import type { BoxContact } from './boxContact'
import { boxEntry } from './boxEntry'
import { orientedOf } from './obstacles'
import type { Obstacle, Obstruction } from './obstacles'
import type { Oriented, Vec } from './orientedBox'
import { meetsBox } from './projectileBody'
import type { ProjectileBody } from './projectileBody'
import { sphereContact } from './sphereContact'
import { sweepWalk } from './sweepWalk'

/** A projectile's body with a size of its own: all but the null point. */
export type SolidBody = Exclude<ProjectileBody, { point: Vec }>

/** What a projectile's body touches, and its body where the sweep left it. */
export interface BoxesMet {
  boxes: Obstacle[]
  body: ProjectileBody
}

const middleOf = (body: ProjectileBody): Vec =>
  'point' in body ? body.point : 'sphere' in body ? body.sphere : body.box.centre

/** Where the middle of `body` was when the thing it is the body of, now at `at`, was
 * at `was`: a lob's place is not its collider's middle (lib/game/bodyTouch.ts,
 * `lobBody`). */
export function middleBefore(body: ProjectileBody, at: Vec, was: Vec): Vec {
  const middle = middleOf(body)
  return { x: middle.x - at.x + was.x, y: middle.y - at.y + was.y, z: middle.z - at.z + was.z }
}

/** How far a body reaches from its middle at the most… */
export const reachOf = (body: SolidBody): number => ('sphere' in body ? body.radius : Math.hypot(...body.box.half))

/** …and its extent, slot +0x14: a sphere's radius (0x406650), a box's smallest
 * half-side (0x402210). */
export const extentOf = (body: SolidBody): number => ('sphere' in body ? body.radius : Math.min(...body.box.half))

/** The same body, its middle at `centre`. */
export const movedTo = (body: SolidBody, centre: Vec): SolidBody =>
  'sphere' in body ? { sphere: centre, radius: body.radius } : { box: { ...body.box, centre } }

/** Whether a projectile's body touches this box where it stands. */
export const touchesObstacle = (body: ProjectileBody, box: Obstacle): boolean => meetsBox(body, orientedOf(box))

/** A box the sweep does not ask: the hull a pig in a seat let the ball go inside of,
 * which is asked on its own (lib/game/lobs.ts, `meetSeat`), and one a frame began
 * inside of, until it ends (lib/game/frameWay.ts). A mount whose own gun has
 * just fired is not among what the field finds (lib/game/obstacles.ts, `passOver`). */
export type PassedOver = (id: Obstacle['id'], box: Oriented) => boolean

/**
 * Every box of the map a projectile's body touches, having come `from` to where it
 * stands since the test before; `from` is a place of its middle.
 */
export function boxesMet(
  field: Pick<Obstruction, 'around'>,
  body: ProjectileBody,
  from: Vec,
  passedOver: PassedOver = () => false
): BoxesMet {
  const at = middleOf(body)
  const travel = Math.hypot(at.x - from.x, at.z - from.z)
  const near = field
    .around(at.x, at.z, travel + ('point' in body ? 0 : reachOf(body)))
    .map((obstacle) => ({ obstacle, box: orientedOf(obstacle) }))
    .filter(({ obstacle, box }) => !passedOver(obstacle.id, box))
  if ('point' in body) {
    return { boxes: near.filter(({ box }) => boxEntry(box, from, at) !== null).map(({ obstacle }) => obstacle), body }
  }
  const { at: left, met } = sweepWalk(from, at, extentOf(body), near, (centre, { box, obstacle }) =>
    meetsBox(movedTo(body, centre), box) ? obstacle : null
  )
  return { boxes: met, body: movedTo(body, left) }
}

/**
 * The contact a projectile's body makes on a box it touches, the map's or a pig's: where, and the
 * normal out of the box. A sphere's by 0x404200 (`sphereContact`), a box's by
 * 0x402610 (`boxContact`).
 */
export function contactOn(body: SolidBody, met: Oriented): BoxContact | null {
  return 'sphere' in body ? sphereContact(met, body.sphere, body.radius) : boxContact(body.box, met)
}
