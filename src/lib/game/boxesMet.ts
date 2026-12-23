// WHICH OF THE MAP'S BOXES A PROJECTILE'S BODY TOUCHES, and the face it touches
// one on.
//
// `[exe]` A building, a vehicle, a prop and a crate are the box class
// (`movement/collision-box.md`), and a projectile meets each by the pair test of
// its own kind's shape against that box (`weapons/fire/collider-by-kind.md`, the
// switch at 0x432211; lib/game/projectileBody.ts, `meetsBox`): the null point
// inside it or on a face (0x4084C0), a sphere by 0x404200, a box by 0x402610.
//
// A RAMP is the one shape here that is not a box: the exe's is a turned plank,
// and the remake's stand-in is a wedge in the record's upright box
// (lib/game/obstacles.ts, `topAt`; senyaak/pigs-of-worldwar#393). A body touches
// it when it touches the box and is not wholly over the slope.
//
// Pure, game space (Y-down).

import { boxContact } from './boxContact'
import type { BoxContact } from './boxContact'
import { faceNormal, holds, orientedOf } from './obstacles'
import type { Obstacle, Obstruction } from './obstacles'
import { contains, radiusAlong } from './orientedBox'
import type { Vec } from './orientedBox'
import { meetsBox } from './projectileBody'
import type { ProjectileBody } from './projectileBody'
import { sphereContact } from './sphereContact'

/** A projectile's body with a size of its own: all but the null point. */
export type SolidBody = Exclude<ProjectileBody, { point: Vec }>

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z

const middleOf = (body: SolidBody): Vec => ('sphere' in body ? body.sphere : body.box.centre)

/** How far over a ramp's slope a body's middle is (negative under it), and the
 * slope's normal, out of the ramp. */
function overSlope(body: SolidBody, ramp: Obstacle): { by: number; normal: Vec } {
  const normal = faceNormal(ramp)
  const at = middleOf(body)
  const from = { x: at.x - ramp.x, y: at.y - (ramp.top + ramp.bottom) / 2, z: at.z - ramp.z }
  return { by: dot(from, normal), normal }
}

/** How far the body reaches from its middle along `axis`. */
const reachAlong = (body: SolidBody, axis: Vec): number =>
  'sphere' in body ? body.radius : radiusAlong(body.box, axis)

/** Whether a projectile's body touches this box. */
export function touchesObstacle(body: ProjectileBody, box: Obstacle): boolean {
  if ('point' in body) return holds(box, body.point.x, body.point.y, body.point.z)
  const whole = orientedOf(box)
  if (!box.sloped) return meetsBox(body, whole)
  // The wedge's slope runs through the inside of the record's box, where a ball
  // clear of all six faces touches none of them (0x404200).
  if (!meetsBox(body, whole) && !contains(whole, middleOf(body))) return false
  const { by, normal } = overSlope(body, box)
  return by < reachAlong(body, normal)
}

/** Every box of the map a projectile's body touches where it stands. */
export function boxesMet(field: Pick<Obstruction, 'around'>, body: ProjectileBody): Obstacle[] {
  const [at, reach] =
    'point' in body
      ? [body.point, 0]
      : [middleOf(body), 'sphere' in body ? body.radius : Math.hypot(...body.box.half)]
  return field.around(at.x, at.z, reach).filter((box) => touchesObstacle(body, box))
}

/**
 * The contact a projectile's body makes on a box it touches: where, and the
 * normal out of the box. A sphere's by 0x404200 (`sphereContact`), a box's by
 * 0x402610 (`boxContact`); on a ramp the slope's own from over it.
 */
export function contactOn(body: SolidBody, box: Obstacle): BoxContact | null {
  if (box.sloped) {
    const { by, normal } = overSlope(body, box)
    if (by >= 0) {
      const at = middleOf(body)
      return { normal, point: { x: at.x - normal.x * by, y: at.y - normal.y * by, z: at.z - normal.z * by } }
    }
  }
  const met = orientedOf(box)
  return 'sphere' in body ? sphereContact(met, body.sphere, body.radius) : boxContact(body.box, met)
}
