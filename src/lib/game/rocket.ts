// 15 ROCKET's end: what it does when it meets something.
//
// Read in `weapons/missiles/rows.md`, `weapons/missiles/destructors.md`,
// `weapons/missiles/contacts.md` § The ROCKET, kind 46, and
// `weapons/fire/damage.md` (the disasm repo). What the player sees:
//
// - the rocket goes off the moment it touches anything — the ground, a pig, a
//   wall, a dummy, a vehicle, a fire-rain droplet: its contact sets state 6
//   from the contact class it flies in (0x437F31 on the ground, 0x43847B on a
//   body), and state 6 runs its destructor;
// - the touch itself hurts nothing and makes no noise: `Pig::HitByProjectile`
//   refuses kind 0x2E (0x47872F..0x478756), the other-body arm hands
//   TakeDamage only to the guns' kinds (0x4382EB..0x43831C), and both
//   handlers' sound switches send kind 46 to an arm that plays nothing
//   (0x43804B → 0x438168, 0x438330 → 0x438462);
// - all the harm is the burst there (0x433344): effect 0x4B, fifty points at
//   the centre over the row's radius of 1024, less towards the edge, thrown
//   with the row's force of 3900, and the explosion's E_1 at 100/100
//   (0x4333B5..0x4333C6);
// - it passes through another shell in flight or lying, a laid mine among
//   them (0x438462 refuses a projectile; lib/game/bodyTouch.ts), and water
//   puts it out with no burst (lib/game/waterContact.ts).
//
// Pure, game space (Y-down), like the rest of lib/game.

import type { Charge } from './blast'
import { blastReach } from './grenade'
import { projectileOf } from './projectile'
import type { ProjectileKind } from './waterContact'

/** The 15 ROCKET's skill: its record +0x10 is id 434 (lib/game/projectile.ts). */
export const ROCKET_SKILL = 15
/** …and its kind, id 434 less 388: row 46 at 0x4C2760. */
export const ROCKET_KIND: ProjectileKind = 46
/** What its destructor spawns: effect 0x4B (pushed at 0x433388). */
export const ROCKET_EFFECT_ID = 0x4b
/** Row 46's +0x04, the blast's radius, 1024 (0x4C2764), which the destructor
 * hands 0x487AD0 as the effect's sphere (0x43337D..0x433387). */
export const ROCKET_RADIUS = 1024

/** Whether a round of this kind goes off in its blast when it meets
 * something, rather than hurting what it touched. Of the guns' rows only the
 * ROCKET's is in no direct-hit list (0x47872F..0x478756, 0x4382EB..0x43831C)
 * and has a destructor that raises a blast (0x433344). */
export const goesOffOnTouch = (kind: ProjectileKind): boolean => kind === ROCKET_KIND

/**
 * The burst the destructor puts down (0x433344..0x433396): effect 0x4B with
 * row 46's radius, force and damage — its +0x04, +0x08 and +0x0C, read
 * straight off the row (0x433370..0x43337D), as the two missiles' are
 * (lib/game/guided.ts, lib/game/homing.ts).
 */
export function rocketCharge(): Charge {
  const row = projectileOf(ROCKET_SKILL)
  if (row === null || row.kind !== ROCKET_KIND) throw new Error('skill 15 has no ROCKET row')
  return { damage: row.damage, reach: blastReach(ROCKET_RADIUS), effect: ROCKET_EFFECT_ID, force: row.blast }
}
