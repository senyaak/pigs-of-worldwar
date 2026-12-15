// WHO A BLAST CATCHES: the one test of distance in a blast's sweep. How much it
// hurts what it caught is the falloff's (lib/game/grenade.ts, `blastFalloff`),
// and how hard it throws it the sweep's push (lib/game/blastPush.ts).
//
// `[exe]` `movement/box-sphere.md` § A blast's sweep has no distance limit: the
// sweep 0x409EF0 hands its own centre over as the move (0x40A0D1), so neither of
// its two reach tests ever refuses a body, and the pair test of the blast's
// sphere against the body's own collider decides alone. What the player sees:
//
// - a pig on the ground is caught in a SQUARE round the burst, 80 past the
//   blast's radius along the world's x and along its z, whichever way the pig
//   looks: its box is never turned (`movement/collision-box.md`). On a diagonal
//   that is farther out than the radius by almost half of it;
// - anything else that is a box is caught the same way round its own faces,
//   turned as it stands: a hull, a building, a wall, a missile in flight;
// - a ball — a grenade, a gas canister — is caught nearer than the two radii
//   together (0x408D60);
// - a bullet or a dart never: a point has no hit in a sweep whose move has no
//   length (0x4087B0 → 0x408C59, `weapons/projectile-contacts.md`);
// - and nothing filed past the burst's own cell of the map's 2048 grid and the
//   eight round it (0x40686D..0x4068C2; lib/game/filingGrid.ts), which only a
//   blast of 2048 can reach out of.
//
// Pure, game space (Y-down); the pair test is made in the exe's space, where
// heights are doubled (lib/game/projectileBody.ts).

import { filedIn, filedRound } from './filingGrid'
import type { Pig } from './game'
import type { Oriented, Vec } from './orientedBox'
import type { Point } from './pose'
import { UNTURNED, exeSpace, meetsSphere } from './projectileBody'
import type { ProjectileBody } from './projectileBody'

/** Where a blast's sphere stands, game space, and how big it is: the row's +0x04,
 * `[eff+0x60]`. */
export interface BlastSphere {
  at: Point
  radius: number
}

/** A pig's half-extents along the world's axes, the exe's units: the box 160 × 320
 * × 160 `Pig::Pig` gives it (0x466F19, halved by 0x405650;
 * `movement/collision-box.md` § A pig's box). */
export const PIG_HALF = [80, 160, 80] as const

/**
 * A pig's collider as a blast meets it, in the exe's space: never turned (the
 * identity 3×3, 0x4065FA), standing on its feet, its centre 160 over them
 * (`Pig::GetGroundY`, 0x479860).
 */
export function pigCollider(pig: Pick<Pig, 'position'>): Oriented {
  const feet = exeSpace(pig.position)
  return { centre: { x: feet.x, y: feet.y - PIG_HALF[1], z: feet.z }, axes: UNTURNED, half: PIG_HALF }
}

const centreOf = (body: ProjectileBody): Vec =>
  'point' in body ? body.point : 'sphere' in body ? body.sphere : body.box.centre

/** Whether a blast catches this body, in the exe's space. */
export function catches(blast: BlastSphere, body: ProjectileBody): boolean {
  if ('point' in body) return false
  const home = filedIn(blast.at.x, blast.at.z)
  const centre = centreOf(body)
  if (home === null || !filedRound(home, centre.x, centre.z)) return false
  return meetsSphere(body, { sphere: exeSpace(blast.at), radius: blast.radius })
}

/** …and whether it catches this pig. */
export const catchesPig = (blast: BlastSphere, pig: Pick<Pig, 'position'>): boolean =>
  catches(blast, { box: pigCollider(pig) })
