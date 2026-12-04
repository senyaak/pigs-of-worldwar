// A BLAST SHOVES A SHELL IN FLIGHT: the rocket, a grenade, every projectile
// whose own handler does not set it off when a blast's sweep reaches it.
//
// Read in `weapons/projectile-contacts.md` § Meeting a blast and
// `weapons/fire/blast-push-projectile.md` § What the push does next (the
// disasm repo). What the player sees:
//
// - a plain rocket, a grenade or any other shell caught in an explosion does
//   not go off: the explosion shoves it away from the centre and up, and it
//   flies on along its new path — the 15 ROCKET in a straight line, having no
//   gravity (row +0x24 is 0, 0x4C2784), a grenade on its arc;
// - a grenade lying still is thrown back into the air;
// - the airburst's shells, the cluster's bomblets and the rest of
//   `BLAST_PROOF` are neither set off nor moved;
// - a gas or healing cloud shoves nothing (lib/game/blastSweep.ts, `pushes`).
//
// The sweep itself — whether it reaches, and the push — is
// lib/game/blastSweep.ts (`shove`); this is where each kind of shell keeps its
// body's centre and its velocity. The push lands at once, as the jetpack's
// and the missiles' do (`strike`): the effect sweeps in the same world update
// as the burst (0x48A579), so the next frame's line is `v + push`.
//
// Pure, game space (Y-down); a shell's velocity is units a SECOND here, the
// sweep's push a distance a frame.

import { fromExeSpeed } from './ballistics'
import { shove } from './blastSweep'
import type { Sweep } from './blastSweep'
import { isPlanted, lobOf } from './grenade'
import type { Lobbed } from './grenade'
import { lobCentre } from './lobFlight'
import type { Point } from './pose'
import { projectileOf } from './projectile'
import type { Shot } from './projectile'
import { projectileCollider } from './projectileCollider'
import type { Velocity } from './tumble'
import type { ProjectileKind } from './waterContact'

/** The 15 ROCKET's kind (its record's id 434, `lib/game/projectile.ts`). */
export const ROCKET_KIND: ProjectileKind = 46

/** Add a push of units a frame to a velocity of units a second. */
const add = (shell: Velocity, push: Velocity): void => {
  shell.vx += fromExeSpeed(push.vx)
  shell.vy += fromExeSpeed(push.vy)
  shell.vz += fromExeSpeed(push.vz)
}

/**
 * The sweep over one LOB — a grenade, a gas canister, the medicine ball, a
 * contact shell (the bazooka's, the mortar's, the super airburst's) — flying,
 * rolling or lying still. True when it was shoved: the push is on its
 * velocity, and one lying still is moving again. The body is the lob's own
 * collider: a sphere's centre sits `lobLift` over the lob's place
 * (lib/game/lobFlight.ts), a box's is the place.
 *
 * Not swept: one the water doused, which is out of the physics while it sinks
 * (bit 0 of `[body+0x44]`, 0x437D57..0x437D60; the sweep's candidates skip it,
 * 0x406A3F); and a PLANTED charge, which the exe does throw (0x40A2FA..0x40A309
 * wake it, `weapons/fire/blast-push-projectile.md` § A resting AP MINE, TNT or
 * skill 38's charge) and which the remake keeps where it was put until
 * senyaak/pigs-of-worldwar#396 builds its throw and its landing.
 */
export function shoveLob(sweep: Sweep, shot: Lobbed): boolean {
  if (shot.doused || isPlanted(shot.skill)) return false
  const row = lobOf(shot.skill)
  if (row === null) {
    console.warn(`shellShove: a lob of skill ${shot.skill} has no row`)
    return false
  }
  const collider = projectileCollider(row.kind)
  const centre: Point = 'sphere' in collider ? lobCentre(shot, collider.sphere) : shot
  const push = shove(sweep, row.kind, centre)
  if (push === null) return false
  add(shot, push)
  shot.resting = false
  return true
}

/**
 * The sweep over one ROUND of a gun, flying. True when it was shoved.
 *
 * Only the 15 ROCKET is: its flight is read — no gravity (row +0x24 is 0,
 * 0x4C2784) and an update that sets no velocity (state 2), so it keeps
 * `v + push` for good, a straight line on a new heading
 * (`weapons/fire/blast-push-projectile.md` § A missile in flight) — and its
 * box of 64 is a shape the sweep's reach takes whole. The guns' other rounds,
 * the darts and the flames are reached in the exe too — the rounds' and the
 * darts' null point a DISABLED shape whose reach the candidate builder cuts
 * by `[0x4BC0C4]` (`movement/sweep.md`, 0x406940), the flames spheres of 64
 * (0x4322AE) — but whether their rows give them gravity is not read; this engine flies them straight (lib/game/projectile.ts,
 * `advanceShot`), so they are left as they fly. A round the water put out is
 * out of the physics (0x437D57..0x437D60).
 */
export function shoveRound(sweep: Sweep, shot: Shot): boolean {
  if (shot.sink !== null) return false
  const row = projectileOf(shot.skill)
  if (row === null) {
    console.warn(`shellShove: a round of skill ${shot.skill} is not a gun's`)
    return false
  }
  if (row.kind !== ROCKET_KIND) return false
  const push = shove(sweep, row.kind, shot)
  if (push === null) return false
  add(shot, push)
  return true
}
