// Which pig — or crate, or box — a CONTACT round touches, if any.
//
// A projectile in state 2 — the contact class, armed — turns to state 6 and
// bursts on touching any body that is not a projectile or an effect
// (`weapons/cluster.md`, 0x438462; `weapons/jetpack.md` § The pack's side reads
// the whole handler, 0x4381F0). A pig is type 0x1357 and goes straight there
// (0x4382D6). The boxes, buildings and props the map's obstacles stand for are
// the same arm; the lobs meet them in `lobs.ts`, and the rounds that fly
// themselves — the jetpack, the two missiles — ask all three at once here
// (`bodyMet`).
//
// What the round meets other projectiles and effects with is nothing: the lobs
// are not bodies to one another here, which is the exe's refusal of 0x135D and
// 0x135E at the same address. The two missiles are the exception: their
// row's a2 sets them off on touching any other projectile, after that refusal
// (0x438481, `weapons/projectile-contacts.md` § Meeting another projectile;
// `shellTouching`). A gun's round or a dart ends on a laid mine
// (`mineTouching`).
//
// Game space (Y-down) throughout.

import { originY } from './body'
import { fromExeFrames } from './ballistics'
import { PIG_RADIUS, penetrates } from './obstacles'
import type { Obstruction } from './obstacles'
import { armed } from './grenade'
import type { Lob, Lobbed } from './grenade'
import type { Pig } from './game'
import type { Pickup } from './pickups'
import type { Point } from './pose'
import { fromExeY } from './terrain'
import type { ProjectileKind } from './waterContact'

/**
 * How big a round's own body is: the semi-axis its shape keeps.
 *
 * The body factory hands a projectile 0x23 for every kind but 12 and 40
 * (0x4A8ED5, `bulletSize` in lib/game/projectile.ts) and builds it in the
 * sphere class, `edx = 2` (0x4A8EDB), whose constructor halves what it is
 * handed into the semi-axes it keeps (0x405710, `[0x4BC08C]` = 0.5;
 * `movement/sweep.md` § What is IN the list). So 17.5 — the same halving that
 * makes a pig's 0xAA the 85 of `PIG_RADIUS`. Every lob is a kind other than
 * 12 and 40.
 */
export const ROUND_RADIUS = 0x23 * 0.5

/**
 * How near a pig's centre a round has to come to touch it: the two semi-axes
 * end to end. Both shapes keep three equal ones, so the touch is the same in
 * every direction. The fine test the pair goes through (0x406BB0's shape vtable)
 * has not been followed; two round bodies of these sizes touching at their sum
 * is what the semi-axes give.
 */
export const TOUCH_REACH = PIG_RADIUS + ROUND_RADIUS

/**
 * The THROWER's launch hold, in the engine's frames.
 *
 * Every fire arm writes 0x0A to the firer's `[pig+0x1A2]` and sets bit 0 of
 * its body's `[+0x44]` — its body out of the world — and Update drains the
 * count at 0x46D18F; 0x476CE0 puts the body back
 * (`weapons/fire/blast-third-pass-phantom-sphere.md`). Read in the arms of the
 * mortar (0x47ADB9), the bazooka (0x47AE75), the two airbursts (0x47AF31) and
 * the grenade family (0x47B1CD). So a round cannot touch its own thrower for
 * ten frames, and after them it can (`weapons/missiles.md`, 0x47AFED).
 *
 * The round's own first contact puts the body back early (0x43828C); a contact
 * round that touches anything but water has burst by then, and an early skip
 * off water is not carried over.
 */
export const LAUNCH_HOLD = 10

/**
 * The pig this contact round is touching now, or null.
 *
 * A pig that is `gone` has left only its boots and is no body; a dead one is a
 * corpse still in the world (lib/game/corpses.ts) and is touched like any pig.
 */
export function touchedPig(shot: Lobbed, row: Lob, pigs: readonly Pig[]): Pig | null {
  if (!row.contact || !armed(shot, row)) return null
  return pigTouching(shot, shot.owner, shot.age < fromExeFrames(LAUNCH_HOLD), pigs)
}

/**
 * The pig a round's body touches at `at`, or null — whatever the round, once
 * it is in a state that bursts on a touch. `owner` is passed over while
 * `held` is up: its thrower is out of the world for the launch hold.
 */
export function pigTouching(
  at: { x: number; y: number; z: number },
  owner: number | undefined,
  held: boolean,
  pigs: readonly Pig[]
): Pig | null {
  for (const pig of pigs) {
    if (pig.gone) continue
    if (held && pig.id === owner) continue
    const dx = at.x - pig.position.x
    const dy = at.y - originY(pig.position.y, pig.body)
    const dz = at.z - pig.position.z
    if (dx * dx + dy * dy + dz * dz <= TOUCH_REACH * TOUCH_REACH) return pig
  }
  return null
}

/**
 * The crate a round's point is inside, or null — the CRATES, which are bodies
 * in the exe (the pickup class, type 0x135B) but not in this engine's
 * collision world (lib/game/obstacles.ts, `CRATE_TYPES` says why), so they are
 * asked here beside the pig.
 *
 * Each is its own box out of its record (`Pickup.body`) at its resting place,
 * met as `ObstacleField.stopper` meets a box: a point, with no radius of its
 * own. `lift` is how far a crate still coming down is from that place — its
 * descent's height less its ground (lib/game/airDrop.ts), 0 for one on the
 * ground — so the box is met where the crate now is.
 */
export function crateTouching(
  at: Point,
  crates: readonly Pickup[],
  lift: (id: Pickup['id']) => number
): Pickup['id'] | null {
  for (const crate of crates) {
    const y = at.y - lift(crate.id)
    if (y < crate.body.top || y > crate.body.bottom) continue
    if (penetrates(crate.body, at.x, at.z, 0)) return crate.id
  }
  return null
}

/** The crates as a flying round meets them. */
export interface CrateContact {
  /** The crate the round's point is in, on the ground or still coming down
   * (`crateTouching`), or null. */
  touching(at: Point): Pickup['id'] | null
  /** The crate's own side of the touch: one still under its canopy loses it
   * and drops (0x4665B1..0x46664E, lib/game/airDrop.ts `touched`). */
  touched(id: Pickup['id']): void
}

/** Every BODY a flying round can meet: the map's boxes, the crates and the
 * pigs. */
export interface Bodies {
  /** The map's boxes — a building, a vehicle, a prop: touching one is a
   * contact like a pig's (0x4382EB → 0x438330 → 0x438462). */
  obstacles: Pick<Obstruction, 'stopper'>
  /** …and the crates, which this engine keeps out of its collision world. */
  crates: CrateContact
  pigs: () => readonly Pig[]
}

/**
 * Whether a round's body at `at` meets a BODY — a box (a building, a vehicle,
 * a prop), a crate or a pig — and the other side's half of it. `owner` is
 * passed over while `held` is up (`pigTouching`).
 *
 * The other side takes nothing from the touch itself: a standing pig, a
 * vehicle, a building, a prop at rest and a crate on the ground answer a
 * projectile toucher with nothing (0x478052, 0x49C650, 0x4406B0, 0x48EE12,
 * 0x46679E; `weapons/jetpack.md` § The other side). A crate still under its
 * canopy drops (0x4665B1..0x46664E).
 *
 * A gun's BARREL is no body to meet: it is out of the physics for good
 * (`objects/barrels.md`, 0x43E5F9), and a round meets its carrier's box.
 */
export function bodyMet(at: Point, bodies: Bodies, owner: Pig['id'] | undefined, held: boolean): boolean {
  if (bodies.obstacles.stopper(at.x, at.y, at.z) !== null) return true
  const crate = bodies.crates.touching(at)
  if (crate !== null) {
    bodies.crates.touched(crate)
    return true
  }
  return pigTouching(at, owner, held, bodies.pigs()) !== null
}

/**
 * How near two projectiles' centres come to touch: both bodies' semi-axes end
 * to end, the rule `TOUCH_REACH` gives a round against a pig, with a round on
 * both sides. Each kind's own collider in place of the round's semi-axis is
 * senyaak/pigs-of-worldwar#483.
 */
export const SHELL_REACH = 2 * ROUND_RADIUS

/**
 * Whether a round's body at `at` touches another PROJECTILE's, one of
 * `shells` — any, flying or lying. Two projectiles are paired like any two
 * bodies, with no test of what they are (`movement/pairing.md`, 0x407A6C),
 * and the contact reaches both handlers; the other side takes nothing from
 * the touch of a missile (0x4382DE passes the damage call for a projectile
 * toucher, and a missile's kind sends the other's handler on to nothing
 * but its own a2 test, which only a missile passes,
 * 0x438401 → 0x438462; `weapons/projectile-contacts.md` § Meeting another
 * projectile).
 */
export function shellTouching(at: Point, shells: readonly Point[]): boolean {
  for (const shell of shells) {
    const dx = at.x - shell.x
    const dy = at.y - shell.y
    const dz = at.z - shell.z
    if (dx * dx + dy * dy + dz * dz <= SHELL_REACH * SHELL_REACH) return true
  }
  return false
}

/**
 * The kinds that END on touching a mine or a charge of kinds 38..41: the
 * guns' rounds (12..19), the fire-rain droplets (21, 22), the two flame
 * throwers' flames (23, 45), the darts (36, 54) and the HMG's (44). Their
 * handler, met by a projectile of kinds 38..41, goes to state 6 (0x438401 →
 * 0x438429 → 0x43845C); every other kind passes on, and the mine's own
 * handler does nothing to it (`weapons/projectile-contacts.md` § Meeting
 * another projectile).
 */
export const ENDS_ON_A_MINE: ReadonlySet<ProjectileKind> = new Set([
  12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 36, 44, 45, 54
])

/** The kinds whose body is the disabled null point: the guns' rounds, the
 * darts and the HMG's (0x432243, `weapons/projectile-contacts.md` § The
 * projectile's body; lib/game/projectileCollider.ts). */
const NULL_POINT_KINDS: ReadonlySet<ProjectileKind> = new Set([12, 13, 14, 15, 16, 17, 18, 19, 36, 44, 54])

/**
 * The kinds of `ENDS_ON_A_MINE` whose touch is built: those whose body is the
 * null point, which meets the mine's box as a point (`mineTouching`). The two
 * flames, kinds 23 and 45, are spheres of 64 (0x4322AE) and meet the box by
 * the box-against-sphere test 0x404200, whose face routine 0x405C80 is unread
 * (`movement/collision-box.md` § Open; senyaak/pigs-disasm#324): they fly on
 * past a mine for now. The fire-rain droplets (21, 22) do not exist yet (#502).
 */
export const MEETS_A_MINE_AS_A_POINT: ReadonlySet<ProjectileKind> = new Set(
  [...ENDS_ON_A_MINE].filter((kind) => NULL_POINT_KINDS.has(kind))
)

/** Half a laid mine's box, every side: kinds 38..41 get the box resized to 64
 * (0x432226, halved by 0x405650 at 0x4AA990; `weapons/fire/collider-by-kind.md`).
 * An exe number, so its height goes through `fromExeY`. */
export const MINE_HALF = 32

/**
 * Whether a point at `at` — a round's, whose null point meets a box when its
 * centre is inside the box or on a face (`movement/collision-box.md` § Box and
 * point, 0x403ED0) — touches one of `mines`, each given by where it lies on
 * the ground. A laid mine is seated with its centre half its height over the
 * ground under it, unturned (0x437FA5..0x438048,
 * `weapons/laid-charge-rest.md` § After it rests).
 */
export function mineTouching(at: Point, mines: readonly Point[]): boolean {
  const half = fromExeY(MINE_HALF)
  for (const mine of mines) {
    if (Math.abs(at.x - mine.x) > MINE_HALF || Math.abs(at.z - mine.z) > MINE_HALF) continue
    if (Math.abs(at.y - (mine.y - half)) <= half) return true
  }
  return false
}
