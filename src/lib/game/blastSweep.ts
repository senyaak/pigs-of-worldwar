// A BLAST'S ONE SWEEP over a projectile in flight: whether it reaches it, and
// the push it hands it.
//
// Read in `weapons/projectile-contacts.md` § Meeting a blast,
// `movement/pairing.md` § A blast's sweep and
// `weapons/fire/blast-push-projectile.md` (the disasm repo). What the player
// sees:
//
// - an explosion reaches a shell in the air that is inside its radius at the
//   moment it goes off, and only then: the effect sweeps ONCE, at its first
//   update (0x48A579..0x48A593 → 0x489B10 → 0x409EF0), and a shell that flies
//   into the smoke a moment later meets nothing;
// - it shoves what it reaches away from the centre and UP, whatever the
//   side: across by the falloff, up by twice it (0x40A500), over the body's
//   mass, which is 30 for every projectile (0x4321D7) — and a gas or healing
//   cloud shoves nothing;
// - what the shell then does about being reached is its own handler's
//   (0x4381F0): the jetpack's pack (lib/game/jetpack.ts), the guided missile
//   (lib/game/guided.ts) and the homing missile (lib/game/homing.ts) go off,
//   one frame along their pushed velocity (`strike`, `lastMove`); every other
//   kind flies on along it (`shove`, lib/game/shellShove.ts), and the kinds
//   made blast-proof are not reached at all (`BLAST_PROOF`).
//
// The `blasted` event carries what a sweep is made of (lib/game/events.ts), so
// every projectile system hears every blast at the one seam a blast crosses
// (lib/game/blast.ts, `burst` and `mend`; lib/game/engine.ts hangs them on).
//
// - a shell hidden from the burst twice over — from it and from 128 above
//   it — is neither pushed nor set off: the sweep's two sight lines gate it as
//   they gate a pig (0x40A125..0x40A274, lib/game/blastSight.ts, `hidden`).
//
// Pure, game space (Y-down), like the rest of lib/game — but the exe measures
// body − burst in its own space, where heights are doubled, against a radius
// and a corner radius that are its own numbers; so the height difference goes
// through `toExeY` (lib/game/terrain.ts, docs/facts/space-and-scale.md) for
// the distance and the bearing, as lib/game/targetPick.ts and
// lib/game/aimError.ts do.

import type { Point } from './pose'
import { isNullPoint, projectileCollider } from './projectileCollider'
import type { Collider } from './projectileCollider'
import { hidden } from './blastSight'
import type { Own, SightSphere, SightWorld } from './blastSight'
import { toExeY } from './terrain'
import type { TerrainQuery } from './terrain'
import type { Velocity } from './tumble'
import type { ProjectileKind } from './waterContact'

/** A projectile in flight as the sweep moves it: where it is and its
 * velocity, a distance a frame. */
export type Flying = Point & Velocity

/** A blast as its sweep sees it: where it went off, the effect id it spawned,
 * its phantom sphere's radius (the row's +0x04, `[eff+0x60]`) and its force
 * (the row's +0x08, `[eff+0x64]`). */
export interface Sweep {
  at: Point
  effect: number
  radius: number
  force: number
}

/** Which effects carry a phantom and sweep: Init's common tail stores the
 * radius, force and damage and builds the sphere for `0x41 < id < 0x63`
 * (0x489493..0x4894C9 → 0x489A00, `weapons/fire/phantom-sweep.md`). */
export const sweeps = (effect: number): boolean => effect > 0x41 && effect < 0x63

/** …and which of them PUSH: every phantom but the gases' and the heal's, ids
 * 0x5D..0x60, whose flags are `(0, 0, 1)` — no wake, no push, no rays
 * (0x489AAA..0x489AB3; the push gate `[ph+0x51]`, 0x40A30E). */
export const pushes = (effect: number): boolean => sweeps(effect) && !(effect >= 0x5d && effect <= 0x60)

/** A projectile's mass, the body's `[+0x90]`: the literal 30 the constructor
 * hands the moving maker for every kind (0x4321D7 → 0x4A8CC0 → 0x410B33,
 * `weapons/fire/blast-push-projectile.md` § The mass). */
export const PROJECTILE_MASS = 30

/** The corner radius of a box collider of these SIZES — each halved into a
 * half-extent (0x405650 at 0x4AA990) and `sqrt(a² + b² + c²)` written to the
 * shape's `[+0xC]` (0x4056E2, `movement/collision-box.md`). It is what the
 * sweep's candidate builder adds to the blast's radius. */
export const boxCorner = (x: number, y: number, z: number): number => Math.hypot(x / 2, y / 2, z / 2)

/** The corner radius `[shape+0xC]` of a projectile's collider: a sphere's own
 * radius (0x4AAA95..0x4AAAC1), a box's `boxCorner`
 * (`weapons/fire/collider-by-kind.md` § What MakeCollider writes). */
export const colliderCorner = (collider: Collider): number =>
  'sphere' in collider ? collider.sphere : boxCorner(...collider.box)

/**
 * The kinds no blast's sweep ever reaches: the constructor sets bit 1 of the
 * body's `[+0x44]` for these alone (the compares 0x4322D3..0x432302, the OR at
 * 0x432307; the super airburst's two children again at 0x433962), and the
 * sweep drops a body that carries it, in its candidate builder (0x406A44) and
 * per hit (0x40A11B) — `weapons/projectile-contacts.md` § The projectile's
 * body. The airburst's shell (0) and sub-shell (11), the air strike's bomb
 * (2), the fire-rain droplets (21, 22), the cluster's bomblet (33), the plain
 * MINE (38), the tank's airburst (48), and 3 and 50: neither set off nor
 * moved.
 */
export const BLAST_PROOF: ReadonlySet<ProjectileKind> = new Set([0, 2, 3, 11, 21, 22, 33, 38, 48, 50])

/**
 * A projectile of `kind` centred at `centre` as a ball that can cut a blast's
 * sight line, or null when it cannot: only a collider that is a SPHERE is
 * asked — a box's owner, a projectile, carries `[obj+0x29]` 0 (0x4321EA) and
 * is passed over, and the null point never answers (0x4087A0; its collider is
 * a sphere of 16 only as far as `[shape+0xC]` goes) — and never one
 * the sweep drops, whose body carries `[body+0x44] & 2` (`BLAST_PROOF`;
 * 0x406A44, 0x40A182). So the grenades, the gas canisters, the medicine ball
 * and the pillbox's flame round, each a ball of 64 (0x4322AE, 0x432278), and
 * not the fire-rain droplets or the bomblet
 * (`weapons/fire/blast-sight-rays.md` § `[obj+0x29]`, the table's projectile
 * rows; `movement/sphere-point.md` § What the player sees).
 */
export function sightSphere(kind: ProjectileKind, centre: Point, key: SightSphere['key']): SightSphere | null {
  if (BLAST_PROOF.has(kind) || isNullPoint(kind)) return null
  const collider = projectileCollider(kind)
  return 'sphere' in collider ? { key, centre, radius: collider.sphere } : null
}

/**
 * The sweep over a projectile of `kind` whose body is centred at `centre` and
 * whose own handler does NOT set it off — the 15 ROCKET, the grenades, every
 * kind but the jetpack's pack and the two missiles (`strike` is theirs): the
 * push it adds to the velocity, a distance a frame, or null when the sweep
 * does not reach it, blast-proof (`BLAST_PROOF`) or out of reach (`reaches`,
 * with its kind's own collider) — or reaches it with no push: a gas or
 * healing cloud's phantom neither wakes nor pushes (`pushes`,
 * 0x40A2FA..0x40A30E), so a shell lying still stays still — or hides it from
 * the burst behind what `sight` holds (`hidden`, 0x40A272), its own ball
 * `own` never asked about its own line (0x40A16E). The handler does
 * nothing with the contact (0x438462 → 0x438481 → 0x43849B), so the shell
 * flies on along `v + push` (`weapons/projectile-contacts.md` § Meeting a
 * blast).
 */
export function shove(
  sweep: Sweep,
  kind: ProjectileKind,
  centre: Point,
  sight?: SightWorld,
  own?: Own
): Velocity | null {
  if (BLAST_PROOF.has(kind) || !pushes(sweep.effect)) return null
  if (!reaches(sweep, centre, colliderCorner(projectileCollider(kind)))) return null
  if (sight !== undefined && hidden(sweep, centre, sight, own)) return null
  return sweepPush(sweep, centre)
}

/** Body − burst as the exe takes it, in its own space: the candidate test
 * (0x406985..0x406A2D) and the force builder (0x40A539..0x40A5BB) both
 * subtract the two centres there, so the height difference is doubled back
 * (`toExeY`); across is the same in both spaces. */
const fromBurst = (sweep: Sweep, body: Point): Point => ({
  x: body.x - sweep.at.x,
  y: toExeY(body.y - sweep.at.y),
  z: body.z - sweep.at.z
})

/**
 * Whether the sweep reaches a body centred at `body` whose shape's corner
 * radius is `corner`: an effect that sweeps, and the two centres no farther
 * apart, in the exe's space (`fromBurst`), than the blast's radius and the
 * corner radius together — the candidate builder's reach, `[col+0xC]` plus
 * the phantom's own `[+0xC]` (0x406940..0x406A2D, `movement/sweep.md` § The
 * candidates). The pair test that follows (the box against the sphere,
 * 0x404200) narrows that by at most the box's own size at the rim; its face
 * routine 0x405C80 is unread (`movement/collision-box.md` § Open), so the
 * reach stops here.
 */
export const reaches = (sweep: Sweep, body: Point, corner: number): boolean => {
  const off = fromBurst(sweep, body)
  return sweeps(sweep.effect) && Math.hypot(off.x, off.y, off.z) <= sweep.radius + corner
}

/**
 * The share of its FORCE a blast's sweep pushes a body with, `distance` from
 * the burst to the body's centre: `1 − 3d/4R` over the phantom's radius `R`,
 * the row's +0x04 (`M = F − 3·F·d / 4R`, 0x40A726..0x40A7D5;
 * `weapons/fire/blast-push-projectile.md`). The whole force at the burst
 * itself and a quarter at the radius, with NO core: the damage's 512 of full
 * points (0x48CC33, `blastShare` in lib/game/grenade.ts) is not in it. Every
 * body the sweep pushes runs it — a projectile here (`sweepPush`) and a pig
 * (lib/game/blast.ts, `burst`).
 */
export const sweepFalloff = (distance: number, radius: number): number => 1 - (3 * distance) / (4 * radius)

/**
 * The push the sweep ADDS to a projectile's velocity, a distance a frame
 * (0x40A500, read whole; added at 0x40A41A..0x40A468): `M = F · (1 − 3d/4R)`
 * over the distance from the burst, across along the bearing from the burst
 * and up by `2M` whatever the side — the vertical is replaced, not scaled
 * (0x40A82A..0x40A83A) — each over the mass. The distance and the bearing are
 * the exe's (`fromBurst`). Nothing for a cloud that does not push (`pushes`),
 * and nothing across for a body on the burst itself, whose direction is
 * straight up (0x40A5C0..0x40A629). Y-down, so up is −y.
 */
export function sweepPush(sweep: Sweep, body: Point): Velocity {
  if (!pushes(sweep.effect)) return { vx: 0, vy: 0, vz: 0 }
  const off = fromBurst(sweep, body)
  const d = Math.hypot(off.x, off.y, off.z)
  const strength = sweep.force * sweepFalloff(d, sweep.radius)
  const across = d === 0 ? 0 : strength / d / PROJECTILE_MASS
  return { vx: off.x * across, vy: (-2 * strength) / PROJECTILE_MASS, vz: off.z * across }
}

/**
 * The sweep over one projectile that its handler SETS OFF — the jetpack's
 * pack, the guided and the homing missile: true when it reaches it
 * (`reaches`) and it is not hidden from the burst behind what `sight` holds
 * (`hidden`, 0x40A272: no contact and no push), and then its push is already
 * on its velocity. The push lands
 * whatever the projectile's state: it is the sweep's (0x40A364), not the
 * handler's; the handler's state 6 comes with the next frame's pump
 * (`weapons/projectile-contacts.md` § Meeting a blast).
 */
export function strike(sweep: Sweep, one: Flying, corner: number, sight?: SightWorld): boolean {
  if (!reaches(sweep, one, corner)) return false
  if (sight !== undefined && hidden(sweep, one, sight)) return false
  const push = sweepPush(sweep, one)
  one.vx += push.vx
  one.vy += push.vy
  one.vz += push.vz
  return true
}

/**
 * …and the one frame it still flies: the next step moves it along the pushed
 * velocity (0x410DE0, `p += v`), and the pump that follows sets it off where
 * that leaves it (`weapons/fire/blast-push-projectile.md` § A missile in
 * flight). The ground stops the move where the step's own contact would, as
 * at a landing (0x437F31). A move that ends in WATER bursts too: whether that
 * frame's water contact (the douse, 0x437CCE, which asks no state) reaches
 * the handler before the blast's state 6 is not read (senyaak/pigs-disasm#325),
 * so the order is a `[gap]` (docs/facts/weapons/jetpack.md).
 */
export function lastMove(one: Flying, query: Pick<TerrainQuery, 'height'>): void {
  one.x += one.vx
  one.y += one.vy
  one.z += one.vz
  one.y = Math.min(one.y, query.height(one.x, one.z))
}
