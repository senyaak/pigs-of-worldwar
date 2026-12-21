// WHERE A PROJECTILE'S BLAST STANDS: on the projectile's own centre, made
// whole.
//
// `[exe]` `weapons/fire/blast-push-projectile.md` § Where the blast is
// centred (the disasm repo): `Projectile::Detonate` 0x4327E0 reads the
// body's position at its head, each axis cut to a whole number by 0x4AE390
// (a truncation toward zero, `ai/path-search.md`, 0x4AE397..0x4AE3AF), into
// three words of its frame (0x432862, 0x432889, 0x4328A8). Every effect it
// builds — the blast's picture and the phantom that sweeps, hurts and throws
// — takes its place from those words and from nothing else, and no arm moves
// them: a grenade going off in the air goes off there, not on the ground
// under it. 0x43593B, once taken for a move, is the scorch's ground test,
// after the effects (`effects/blast-scorch.md`).
//
// Where the centre itself is — a sphere's over its lob's place, a laid
// charge's over its underside — is the projectile's own business
// (lib/game/bodyTouch.ts, `lobCentreOf`); this only makes it whole, in the
// exe's space: x and z as they are, the height doubled and back
// (lib/game/terrain.ts, `toExeY`). A truncation is odd, so the exe's height
// running up where ours runs down changes nothing.
//
// Pure.

import type { Point } from './pose'
import { fromExeY, toExeY } from './terrain'

/** The point a projectile centred at `centre` (game space) bursts at: each
 * of the exe's coordinates cut toward zero (0x4AE390 at 0x43285B,
 * 0x43287F, 0x4328A1). */
export const burstPoint = (centre: Point): Point => ({
  x: Math.trunc(centre.x),
  y: fromExeY(Math.trunc(toExeY(centre.y))),
  z: Math.trunc(centre.z)
})
