// What a pig under a canopy TOUCHES, and what each touch is: a landing, the
// loss of the canopy, or a crate met in passing.
//
// `[exe]` `parachute/object-landing.md`, `Pig::OnHit`'s canopy arm 0x4775BC.
// Every body the pig's box overlaps after its move answers the gate 0x479AD0,
// which passes only when both hold:
//
// - the other body is not MOVING: one of the moving class on the awake list
//   refuses (0x479AD4..0x479B01), a still one passes, whatever it is;
// - the face touched looks UP: the y of the contact's normal is 0.65 or more
//   (0x479B04..0x479B1D, the float at 0x4BD344).
//
// Passed, the pig lands; refused, the canopy is lost (0x4776B4 → 0x47788A).
// A PROJECTILE is one of the moving class, on the awake list from its birth
// (0x4322BF) and never put to sleep, so a grenade lying on the ground takes the
// canopy like one in flight. Only a mine or a charge STILLED where it lies is
// off the list (0x4A9E50 at 0x437FAE, `weapons/laid-charge-rest.md`), and is
// landed on like any still body. A HIDE decoy is a breakable (0x48D063), a prop
// at rest.
// The PICKUPS stand apart (0x4775E7..0x477616): a drum is landed on, a weapon
// crate only by a pig whose fifteen slots are full, a health crate and a
// promotion point never; and a pickup that is not landed on, the gate refused
// or not, leaves the canopy as it was (0x4776B4).
//
// The touch is the exe's: the two boxes where they stand (0x402610,
// lib/game/boxContact.ts), the pig's own 160 across and 320 tall
// (`movement/collision-box.md`, 0x466F19).
//
// Pure, game space, Y-down.

import { contactNormal } from './boxContact'
import type { Pig } from './game'
import { PIG_HEIGHT, orientedOf, topAt } from './obstacles'
import type { Obstacle } from './obstacles'
import { overlap, radiusAlong } from './orientedBox'
import type { Oriented, Vec } from './orientedBox'
import type { Pickup } from './pickups'
import { pigBoxOn } from './pigBox'
import type { Point } from './pose'
import { meetsBox } from './projectileBody'
import type { BoxBody, ProjectileBody } from './projectileBody'

/** The least of "up" a face may look and be landed on (0x4BD344). */
export const LANDS_ON = 0.65

export enum CanopyBodyKind {
  /** A building, a prop or a vehicle: anything of the map's boxes, and a HIDE
   * decoy (lib/game/decoyBox.ts). */
  Object = 'object',
  Pig = 'pig',
  /** A crate or a promotion point. */
  Pickup = 'pickup',
  Projectile = 'projectile'
}

/** A projectile as the canopy's gate asks of it: its body, and whether it is on
 * the awake list. One that is not is a mine or a charge stilled where it lies,
 * and every such kind's body is a box (`weapons/fire/collider-by-kind.md`). */
export type FiledProjectile = { moving: true; body: ProjectileBody } | { moving: false; body: BoxBody }

/** One body near a pig under a canopy. `moving` is the exe's awake body of the
 * moving class. */
export type CanopyBody =
  | {
      kind: CanopyBodyKind.Object
      box: Obstacle
      moving: boolean
      /** Whether it is one of the pickup class all the same: a DRUM, always
       * landed on (0x477608..0x477611), whose side leaves the canopy as it was
       * like any pickup's; and a crate that holds nothing, which stands here as
       * a solid box (senyaak/pigs-of-worldwar#1124). */
      pickup: boolean
    }
  | { kind: CanopyBodyKind.Pig; pig: Pig; moving: boolean }
  | {
      kind: CanopyBodyKind.Pickup
      id: Pickup['id']
      /** Its box where it now is, one still coming down included. */
      box: Obstacle
      moving: boolean
      /** Whether THIS pig lands on it: a weapon crate met with a full kit
       * (0x4775EF..0x477606). */
      held: boolean
    }
  | ({ kind: CanopyBodyKind.Projectile } & FiledProjectile)

/** What one touch comes to. */
export enum CanopyTouch {
  Landed = 'landed',
  Lost = 'lost',
  /** A pickup, and the canopy as it was. */
  Passed = 'passed'
}

/** A body of a box's shape: all but a projectile on the awake list. */
type BoxShaped = Exclude<CanopyBody, { kind: CanopyBodyKind.Projectile; moving: true }>

/** A body's box. */
const boxOfBody = (body: BoxShaped): Oriented => {
  switch (body.kind) {
    case CanopyBodyKind.Pig:
      return pigBoxOn(body.pig.position)
    case CanopyBodyKind.Projectile:
      return body.body.box
    default:
      return orientedOf(body.box)
  }
}

/** The world's vertical. */
const VERTICAL: Vec = { x: 0, y: 1, z: 0 }

/** The highest point of a projectile's body. */
const topOfProjectile = (body: ProjectileBody): number => {
  if ('point' in body) return body.point.y
  if ('sphere' in body) return body.sphere.y - body.radius
  return body.box.centre.y - radiusAlong(body.box, VERTICAL)
}

/** The top of a body over (x, z). */
export const topOf = (body: CanopyBody, at: Point): number => {
  switch (body.kind) {
    case CanopyBodyKind.Pig:
      return body.pig.position.y - PIG_HEIGHT
    case CanopyBodyKind.Projectile:
      return topOfProjectile(body.body)
    default:
      return topAt(body.box, at.x, at.z)
  }
}

/** How far into a body the pig has to be to be touching it: two boxes that
 * share a face touch nothing, whatever the sums round to. */
const HAIR = 1e-6

/** Whether a pig with its feet at `at` touches this body. */
export function touches(body: CanopyBody, at: Point): boolean {
  const raised = { ...at, y: at.y - HAIR }
  if (body.kind === CanopyBodyKind.Projectile) return meetsBox(body.body, pigBoxOn(raised))
  return overlap(pigBoxOn(raised), boxOfBody(body))
}

/** What touching this body is to a pig under a canopy with its feet at `at`; null
 * when it does not touch it. */
export function touchOf(body: CanopyBody, at: Point): CanopyTouch | null {
  if (!touches(body, at)) return null
  // Refused before its face is asked (0x479AD4..0x479B01).
  if (body.kind === CanopyBodyKind.Projectile && body.moving) return CanopyTouch.Lost
  // Out of the body met; null when the two boxes make no contact.
  const normal = contactNormal(pigBoxOn(at), boxOfBody(body))
  if (normal === null) return null
  // The gate 0x479AD0: still, and the face looking up (Y counts down).
  const landed = !body.moving && -normal.y >= LANDS_ON
  switch (body.kind) {
    case CanopyBodyKind.Pickup:
      return landed && body.held ? CanopyTouch.Landed : CanopyTouch.Passed
    case CanopyBodyKind.Object:
      if (landed) return CanopyTouch.Landed
      return body.pickup ? CanopyTouch.Passed : CanopyTouch.Lost
    case CanopyBodyKind.Pig:
    case CanopyBodyKind.Projectile:
      return landed ? CanopyTouch.Landed : CanopyTouch.Lost
  }
}
