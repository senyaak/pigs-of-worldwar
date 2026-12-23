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
// - a flame-thrower flame caught in an explosion veers away from it and
//   sharply up, and flies straight on along that line;
// - a bullet or a dart in flight is never touched by an explosion, however
//   close (`shoveRound`, 0x408AF7);
// - a grenade lying still is thrown back into the air;
// - a laid AP MINE, TNT or skill 38's charge lying still is thrown too, and stilled
//   again where it comes down (lib/game/lobs.ts, `layDown`), its countdown
//   running on; the plain MINE never moves (`BLAST_PROOF`);
// - the airburst's shells, the cluster's bomblets and the rest of
//   `BLAST_PROOF` are neither set off nor moved;
// - a gas or healing cloud shoves nothing (lib/game/blastSweep.ts, `pushes`);
// - a shell hidden from the burst behind a wall or a hill is not shoved
//   (lib/game/blastSight.ts, the sweep's two sight lines).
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
import { lobBody } from './bodyTouch'
import type { SightWorld } from './blastSight'
import { shove } from './blastSweep'
import type { Sweep } from './blastSweep'
import { lobOf } from './grenade'
import type { Lobbed } from './grenade'
import { chargeCentre, stillsOnTouch } from './laidCharge'
import { lobCentre } from './lobFlight'
import type { Point } from './pose'
import { projectileOf } from './projectile'
import type { Shot } from './projectile'
import { UNTURNED, bodyOf, flightAxes } from './projectileBody'
import { isNullPoint, projectileCollider } from './projectileCollider'
import type { Velocity } from './tumble'
import type { ProjectileKind } from './waterContact'

/** Add a push of units a frame to a velocity of units a second. */
const add = (shell: Velocity, push: Velocity): void => {
  shell.vx += fromExeSpeed(push.vx)
  shell.vy += fromExeSpeed(push.vy)
  shell.vz += fromExeSpeed(push.vz)
}

/**
 * The sweep over one LOB — a grenade, a gas canister, the medicine ball, a
 * contact shell (the bazooka's, the mortar's, the super airburst's), a laid
 * charge — flying, rolling or lying still. True when it was shoved: the push
 * is on its velocity, and one lying still is moving again. The body is the
 * lob's own collider (`bodyCentre`).
 *
 * A LAID CHARGE lying still is thrown like the rest: the stilling took it
 * off the world's list, and every phantom but a gas's wakes it back onto it
 * (0x40A2FA..0x40A309 → 0x4A9720) before the push; its gravity was never
 * taken off it, and its own handler does nothing with the contact (0x4383E6
 * → 0x438495). Its state and fuse are not touched
 * (`weapons/fire/blast-push-projectile.md` § A resting AP MINE, TNT or skill
 * 38's charge; `weapons/laid-charge-rest.md` § After it rests). The plain
 * MINE is never reached (`BLAST_PROOF`, 0x432307, 0x40A11B).
 *
 * Not swept: one the water doused, which is out of the physics while it sinks
 * (bit 0 of `[body+0x44]`, 0x437D57..0x437D60; the sweep's candidates skip it,
 * 0x406A3F).
 */
export function shoveLob(sweep: Sweep, shot: Lobbed, sight?: SightWorld): boolean {
  if (shot.doused) return false
  const row = lobOf(shot.skill)
  if (row === null) {
    console.warn(`shellShove: a lob of skill ${shot.skill} has no row`)
    return false
  }
  // …its own ball never asked about its own line (0x40A16E).
  const push = shove(sweep, row.kind, lobBody(shot, row), bodyCentre(shot, row.kind), sight, shot)
  if (push === null) return false
  add(shot, push)
  shot.resting = false
  return true
}

/**
 * Where a lob's body is centred: a sphere's centre sits `lobLift` over the
 * lob's place (lib/game/lobFlight.ts); a laid thing's box stands on its place,
 * its underside (lib/game/laidCharge.ts, `chargeCentre`); any other box's
 * centre is the place.
 */
export const bodyCentre = (shot: Point, kind: ProjectileKind): Point => {
  const collider = projectileCollider(kind)
  if ('sphere' in collider) return lobCentre(shot, collider.sphere)
  if (stillsOnTouch(kind)) return chargeCentre(shot, kind)
  return shot
}

/**
 * The sweep over one ROUND of a gun, flying. True when it was shoved
 * (`weapons/fire/blast-push-projectile.md` § A missile in flight and § A
 * gun's round, a dart and a flame).
 *
 * - A gun's round (kinds 12..19, 44) or a DART (36, 54) is NEVER reached: its
 *   body is the null point (0x432243), whose pair test 0x4087B0 takes the
 *   blast's move, of length zero, down its swept arm, where both roots are 0
 *   and the bound `root < 0` fails (0x408AF7): no hit, so no contact, no
 *   push, at the blast's own centre included. It flies on as if no blast
 *   were there.
 * - The 15 ROCKET (a box of 64, turned to its flight) and the two FLAMES
 *   (kinds 23, 45, spheres of 64, 0x4322AE) are reached by their own collider
 *   (`shove`) and take the push once. None of them has gravity
 *   (row +0x24 is 0: 0x4C2784, 0x4C23EC, 0x4C275C) and state 2 sets no
 *   velocity (0x436150), so each keeps `v + push`, a straight line on a new
 *   heading, which `advanceShot` flies (lib/game/projectile.ts); their
 *   handler does nothing with the blast (0x4383E6 → 0x438462 → 0x438495).
 *
 * A round the water put out is out of the physics (0x437D57..0x437D60).
 */
export function shoveRound(sweep: Sweep, shot: Shot, sight?: SightWorld): boolean {
  if (shot.sink !== null) return false
  const row = projectileOf(shot.skill)
  if (row === null) {
    console.warn(`shellShove: a round of skill ${shot.skill} is not a gun's`)
    return false
  }
  if (isNullPoint(row.kind)) return false
  const body = bodyOf(row.kind, shot, flightAxes({ x: shot.vx, y: shot.vy, z: shot.vz }) ?? UNTURNED)
  const push = shove(sweep, row.kind, body, shot, sight, shot)
  if (push === null) return false
  add(shot, push)
  return true
}
