// A LAID charge — TNT (37, kind 53) and skill 38's (kind 52) as a pig puts
// them down, and the MINE SHELL's mine-layers (kind 38) as they come down:
// where one is born, and which kinds are stilled dead where they first touch.
//
// `[exe]` `weapons/laid-charge-rest.md` (the disasm repo). The shot arm makes
// a laid charge with a charge of 0 and a pitch of 0 (0x47B336, 0x47B3EC), so
// it is born with no speed, at bone 5 plus row 2 of 0x4D0EE0 — (0, 0, 100),
// 0x47A07D, 0x47A128 — as the pig's last draw left the hand. Gravity is on
// from its birth (0x4A8E4B..0x4A8E55), so it drops straight down from there,
// or, born with its box in the ground, is lifted out of it on its first step
// (0x40E6D0); either way the ground's landing arm seats it at the ground under
// its birth point (0x437FA5..0x438048), level and unturned. How it falls and
// lands is lib/game/lobs.ts; this is the point and the rule.
//
// Pure, game space (Y-down).

import type { Pig } from './game'
import type { Point } from './pose'
import { projectileCollider } from './projectileCollider'
import { aboutY, turn } from './quaternion'
import { PIG_HEADING_OFFSET } from './skeleton'
import { fromExeY } from './terrain'
import type { ProjectileKind } from './waterContact'

/**
 * Where a laid charge is born, in the layer's own frame: `forward` the way
 * the model faces, `side` toward bone 5's arm (the model's +z), `up` over the
 * bottom face of the layer's box, which for a pig at rest is the ground under
 * it — the pig's feet here.
 *
 * Measured off `pig.hir` and `MCAP.MAD` at clip 77's keyframe 8, the last pose
 * drawn before the clip's event 65 makes the charge, with the row's 100 put
 * through the half-size skeleton (`weapons/laid-charge-rest.md` § The point,
 * `laid-charge-birth.py`): 181.3 forward, 10.0 to the side, 77.8 over the box
 * bottom. That is 181.6 across the ground from the layer's centre, outside its
 * box, so a charge never comes down on its own layer.
 */
export const LAID_BIRTH = { forward: 181.3, side: 10.0, up: 77.8 } as const

/**
 * The kinds whose first touch stills them where they are: the ground's arm
 * sends 38 and 39 (the mines) through 0x437F82 and 52 and 53 (skill 38's
 * charge and TNT) straight to 0x437FA5, which zeroes the velocity, takes the
 * body off the world's list, sets its rotation back to none and seats it; a
 * body's arm does the same three things to the same kinds without the seat
 * (0x4384AD..0x4384DF). `weapons/laid-charge-rest.md` § It stops dead.
 */
export const STILLED_KINDS: ReadonlySet<ProjectileKind> = new Set([38, 39, 52, 53])

/** Whether a projectile of this kind is stilled where it first touches. */
export const stillsOnTouch = (kind: ProjectileKind): boolean => STILLED_KINDS.has(kind)

/**
 * How far a laid charge's box reaches below its centre, in OUR units: half
 * the upright side `MakeCollider` gives its kind, halved again by 0x405650 —
 * b = 32 for the mines (0x432226), 64 for TNT (0x4322A2), 96 for skill 38's
 * charge (0x432296) (`weapons/laid-charge-rest.md` § Born with its box in the
 * ground; lib/game/projectileCollider.ts). An exe height, so through
 * `fromExeY`, as `MINE_HALF` is (lib/game/bodyTouch.ts).
 */
export function chargeHalfHeight(kind: ProjectileKind): number {
  const collider = projectileCollider(kind)
  if ('box' in collider) return fromExeY(collider.box[1] / 2)
  console.warn(`laidCharge: kind ${kind} is laid but its collider is not a box`)
  return 0
}

/**
 * The centre of a laid thing's box, whose UNDERSIDE is the place it is kept
 * at (`laidBirth`, lib/game/lobs.ts `layDown`): `chargeHalfHeight` over it
 * (Y-down: up is a smaller y). It is the body a blast's sweep measures from
 * (`weapons/fire/blast-push-projectile.md` § A resting AP MINE, TNT or skill
 * 38's charge: at rest its centre is b = 32, 64 or 96 of the exe's height
 * over the ground).
 */
export const chargeCentre = (at: Point, kind: ProjectileKind): Point => ({
  x: at.x,
  y: at.y - chargeHalfHeight(kind),
  z: at.z
})

/**
 * Where a charge of `kind` that `pig` lays is born: its UNDERSIDE, which is
 * the point a laid charge is kept at (lib/game/lobs.ts), its box's half-height
 * under the birth point (`LAID_BIRTH`). Over flat ground TNT's is 13.8 of the
 * exe's units over the ground and falls; skill 38's taller charge is born
 * with 18.2 of its box in the ground and is lifted.
 */
export function laidBirth(pig: Pick<Pig, 'position' | 'heading'>, kind: ProjectileKind): Point {
  // The model faces +x and is turned `heading + PIG_HEADING_OFFSET` about the
  // vertical, exactly as the scene turns a pig's art (lib/game/skeleton.ts,
  // `jointToWorld`), so the model's own +z is the side the point leans to.
  const across = turn(aboutY(pig.heading + PIG_HEADING_OFFSET), {
    x: LAID_BIRTH.forward,
    y: 0,
    z: LAID_BIRTH.side
  })
  return {
    x: pig.position.x + across.x,
    // Y-down: up is a smaller y.
    y: pig.position.y - fromExeY(LAID_BIRTH.up) + chargeHalfHeight(kind),
    z: pig.position.z + across.z
  }
}
