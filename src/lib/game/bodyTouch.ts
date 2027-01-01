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
// `shellTouching`). A gun's round, a dart or a flame ends on a laid mine
// (`mineTouching`).
//
// A round touches a pig or another projectile with its OWN body: its kind's
// collider, placed and turned (lib/game/projectileBody.ts,
// `weapons/fire/collider-by-kind.md`), by the pair test of the two shapes —
// not the birth box of 35 every kind loses in its constructor (0x432211).
// The map's boxes and the crates it touches the same way (lib/game/boxesMet.ts):
// a crate is the pickup's own box, as a wall is the building's.
//
// Game space (Y-down) throughout.

import { boxesMet, touchesObstacle } from './boxesMet'
import { leftToEnd } from './frameWay'
import type { FrameWay } from './frameWay'
import { orientedOf } from './obstacles'
import type { Obstacle, Obstruction } from './obstacles'
import type { Lob, Lobbed } from './grenade'
import { boxMet } from './disguise'
import type { Disguises } from './disguise'
import type { Pig } from './game'
import { chargeCentre, stillsOnTouch } from './laidCharge'
import type { Held } from './launchHold'
import { lobCentre } from './lobFlight'
import type { Oriented } from './orientedBox'
import type { Pickup } from './pickups'
import { pigBoxOn } from './pigBox'
import type { Point } from './pose'
import { UNTURNED, birthAxes, bodyOf, flightAxes, meetsBox } from './projectileBody'
import type { BoxBody, ProjectileBody } from './projectileBody'
import { projectileCollider } from './projectileCollider'
import { lobPose, turnsToFlight } from './projectilePose'
import type { ProjectileKind } from './waterContact'
import type { Wrecks } from './wreck'

/**
 * A PIG's body as a round touches it: its box, 160 × 320 × 160 from its feet up
 * and never turned (lib/game/pigBox.ts, 0x466F19, 0x479860), the one a
 * vehicle's hull and a wall meet.
 */
export const pigBox = (pig: Pick<Pig, 'position'>): Oriented => pigBoxOn(pig.position)

/**
 * A LOB's body where it now is (lib/game/projectileBody.ts): its kind's
 * collider about its centre — a sphere's centre is `lobCentre` over its
 * place, a laid thing's `chargeCentre` over its underside
 * (lib/game/laidCharge.ts), a contact round's its place — turned as the
 * physics has it: along its last frame's movement and by its spin for a
 * row whose +0x26 is 1 (`Lobbed.axes`; `turnsToFlight`, 0x4361F2), else the pose
 * it was born or laid in (`lobPose`, 0x432371, 0x437FBD).
 */
export function lobBody(shot: Lobbed, row: Lob): ProjectileBody {
  const collider = projectileCollider(row.kind)
  const centre =
    'sphere' in collider
      ? lobCentre(shot, collider.sphere)
      : stillsOnTouch(row.kind)
        ? chargeCentre(shot, row.kind)
        : shot
  const axes = turnsToFlight(row.kind) ? shot.axes : birthAxes(lobPose(shot))
  return bodyOf(row.kind, centre, axes)
}

/**
 * The pigs with a body for a round or a gas cloud to meet: all but the ones out
 * of the physics (`Wrecks.sheltered`: inside a building or a vehicle, on the way
 * in, or on a jetpack's ride) and the ones whose own shot is still leaving
 * (`holds`, lib/game/launchHold.ts).
 *
 * `[exe]` such a pig's body carries bit 0 of `[body+0x44]`, and no sweep takes
 * it as a candidate (0x406A3F, `movement/pairing.md`): a gun's round, a
 * fire-rain droplet and a gas cloud, which ask here, pass through it, so none
 * hurts, throws, scorches or gasses it (`objects/inside-update.md`,
 * `objects/climb-hit.md`, `weapons/gas-inside.md`).
 * `buildings` is absent in a bare spec, which has nothing to be inside of, and so is
 * `holds`; a cloud hands none, for it sweeps when a blast does, and `sheltered`
 * answers for that.
 */
export const bodied = (
  pigs: readonly Pig[],
  buildings: Pick<Wrecks, 'sheltered'> | undefined,
  holds?: Held
): readonly Pig[] =>
  pigs.filter(
    (pig) =>
      (buildings === undefined || !buildings.sheltered(pig)) && (holds === undefined || !holds.passes(pig))
  )

/**
 * The pigs under a CANOPY, as a projectile that touches one meets them.
 *
 * `[exe]` The pump hands a contact to both sides (0x4A8B4C, 0x4A8B5D), and the
 * pig's own, `Pig::OnHit` 0x477390, runs its canopy's arm before the arm of what
 * touched it: a projectile in flight is on the awake list, the gate refuses it,
 * and the canopy is lost (0x4775DA, 0x47788A..0x477893); only then comes the
 * switch and what the projectile itself does to a pig (0x477898 → 0x477DAD).
 * The arm asks nothing of the projectile's kind or state, so one that does the
 * pig nothing, or is still arming, takes the canopy all the same
 * (`parachute/object-landing.md`).
 */
export interface Canopies {
  /** A projectile in flight touches this pig: its canopy is gone, and it falls
   * on as a thrown pig. Called ahead of anything else the touch does. Nothing
   * for a pig with no canopy over it, so each canopy is lost once. True when
   * this touch took one. */
  touched(pig: Pig): boolean
}

/** Whether a round's `body` touches this pig: `pigTouching` for one of them. */
export const touchesPig = (body: ProjectileBody, pig: Pig, disguises?: Disguises): boolean =>
  !pig.gone && meetsBox(body, boxMet(pig, disguises))

/**
 * The pig a round's `body` touches, or null — whatever the round, once it is
 * in a state that bursts on a touch: its own collider against the pig's box
 * (`pigBox`), or a hidden pig's disguise's where the caller has `disguises`
 * (lib/game/disguise.ts), by the pair test of its shape (lib/game/projectileBody.ts, `meetsBox`).
 * `pigs` are the ones with a body to touch (`bodied`): whose the round
 * is, nothing asks.
 *
 * A pig that is `gone` has left only its boots and is no body; a dead one is a
 * corpse still in the world (lib/game/corpses.ts) and is touched like any pig.
 */
export function pigTouching(body: ProjectileBody, pigs: readonly Pig[], disguises?: Disguises): Pig | null {
  return pigs.find((pig) => touchesPig(body, pig, disguises)) ?? null
}

/**
 * The boxes of the DISGUISES a round's `body` touches: each a prop at rest, which takes
 * nothing from a lob, a contact round or a missile (0x4382EB..0x43832D, 0x48EE3B) and
 * does not move (0x413192..0x4131EF; `weapons/fire/walk-into-lob.md` § The lob against a
 * decoy). The pig under one is out of the physics, and is no body itself (0x47D3B6).
 */
export const disguisesTouched = (
  body: ProjectileBody,
  pigs: readonly Pig[],
  disguises: Disguises | undefined
): Oriented[] =>
  disguises === undefined
    ? []
    : pigs
        .filter((pig) => pig.hidden)
        .map((pig) => disguises.box(pig))
        .filter((box) => meetsBox(body, box))

/** A crate a round touches: its record, and its box where it now is. */
export interface CrateMet {
  id: Pickup['id']
  box: Obstacle
}

/**
 * The crate a round's `body` touches, or null — the CRATES, which are bodies
 * in the exe (the pickup class, type 0x135B) but not in this engine's
 * collision world (lib/game/obstacles.ts, `CRATE_TYPES` says why), so they are
 * asked here beside the pig.
 *
 * Each is its own box out of its record (`Pickup.body`, whose sides the exe
 * gives the pickup's collider, `objects/pickup-box.md`), met as any box of the
 * map is (lib/game/boxesMet.ts). `lift` is how far a crate still coming down is
 * from its resting place — its descent's height less its ground
 * (lib/game/airDrop.ts), 0 for one on the ground — so the box is met where the
 * crate now is. One the round's frame, `way`, began inside of waits for its end
 * (lib/game/frameWay.ts).
 */
export function crateTouching(
  body: ProjectileBody,
  crates: readonly Pickup[],
  lift: (id: Pickup['id']) => number,
  way: FrameWay | null = null
): CrateMet | null {
  for (const crate of cratesStanding(crates, lift)) {
    if (way !== null && leftToEnd(way, orientedOf(crate.box))) continue
    if (touchesObstacle(body, crate.box)) return crate
  }
  return null
}

/** Every crate, and its box where it now is. */
export const cratesStanding = (crates: readonly Pickup[], lift: (id: Pickup['id']) => number): CrateMet[] =>
  crates.map(({ id, body }) => {
    const by = lift(id)
    return { id, box: { ...body, top: body.top + by, bottom: body.bottom + by } }
  })

/** The crates as a flying round meets them. */
export interface CrateContact {
  /** The crate the round's body touches, on the ground or still coming down
   * (`crateTouching`), or null. */
  touching(body: ProjectileBody, way?: FrameWay): CrateMet | null
  /** The crate's own side of the touch: one still under its canopy loses it
   * and drops (0x4665B1..0x46664E, lib/game/airDrop.ts `touched`). */
  touched(id: Pickup['id']): void
}

/** …and as a gun's round and a droplet do, whose touch hurts one. */
export interface HurtCrates extends CrateContact {
  /** Every crate where it now is (`cratesStanding`): a gun's round is asked along its way
   * (lib/game/roundSweep.ts). */
  standing(): readonly CrateMet[]
  /** A round of a kind that hurts one has hit this body for `amount`, in 128ths, whole
   * (0x43832D, lib/game/pickupDamage.ts). A drum stands among the map's
   * boxes and is told by the same id; nothing for a box that is no pickup. */
  hurt(id: Pickup['id'], amount: number): void
}

/** Every BODY a flying round can meet: the map's boxes, the crates and the
 * pigs. */
export interface Bodies {
  /** The map's boxes — a building, a vehicle, a prop: touching one is a
   * contact like a pig's (0x4382EB → 0x438330 → 0x438462). */
  obstacles: Pick<Obstruction, 'around'>
  /** …and the crates, which this engine keeps out of its collision world. */
  crates: CrateContact
  pigs: () => readonly Pig[]
  /** Who of the pigs has no body: see `bodied`. */
  buildings?: Pick<Wrecks, 'sheltered'>
  holds?: Held
  /** A hidden pig is met as its disguise (lib/game/disguise.ts). Optional: a bare spec
   * has none. */
  disguises?: Disguises
  /** The canopy a met pig is under, and loses to the touch. Optional: a bare
   * spec drops nobody. */
  canopies?: Canopies
}

/**
 * Whether a round's own `body`, its middle come there `from` since the test
 * before, in the frame `way`, meets a BODY — a box (a building, a vehicle, a prop), a crate or a pig, a hidden
 * one by its disguise's box (`pigTouching`) — and the other side's half of it.
 *
 * The other side takes nothing from the touch itself: a standing pig, a
 * vehicle, a building, a prop at rest and a crate on the ground answer a
 * projectile toucher with nothing (0x478052, 0x49C650, 0x4406B0, 0x48EE12,
 * 0x46679E; `weapons/jetpack.md` § The other side). A crate still under its
 * canopy drops (0x4665B1..0x46664E), and so does a pig under one (`Canopies`).
 *
 * A gun's BARREL is no body to meet: it is out of the physics for good
 * (`objects/barrels.md`, 0x43E5F9), and a round meets its carrier's box.
 */
export function bodyMet(body: ProjectileBody, from: Point, bodies: Bodies, way?: FrameWay): boolean {
  const later = (box: Oriented): boolean => way !== undefined && leftToEnd(way, box)
  if (boxesMet(bodies.obstacles, body, from, (_, box) => later(box)).boxes.length > 0) return true
  const crate = bodies.crates.touching(body, way)
  if (crate !== null) {
    bodies.crates.touched(crate.id)
    return true
  }
  const pigs = bodied(bodies.pigs(), bodies.buildings, bodies.holds).filter(
    (pig) => !later(boxMet(pig, bodies.disguises))
  )
  const pig = pigTouching(body, pigs, bodies.disguises)
  if (pig === null) return false
  bodies.canopies?.touched(pig)
  return true
}

/**
 * Whether a round's BOX body touches another PROJECTILE's, one of `shells` —
 * any, flying or lying, each its own kind's body where it is
 * (lib/game/projectileBody.ts). Two projectiles are paired like any two
 * bodies, with no test of what they are (`movement/pairing.md`, 0x407A6C), by
 * the pair test of their shapes (`meetsBox`), and the contact reaches both
 * handlers; the other side takes nothing from the touch of a missile
 * (0x4382DE passes the damage call for a projectile toucher, and a missile's
 * kind sends the other's handler on to nothing but its own a2 test, which
 * only a missile passes, 0x438401 → 0x438462; `weapons/projectile-contacts.md`
 * § Meeting another projectile). The rounds that ask are the two missiles,
 * whose bodies are boxes (0x43225C).
 */
export function shellTouching(own: BoxBody, shells: readonly ProjectileBody[]): boolean {
  return shells.some((shell) => meetsBox(shell, own.box))
}

/**
 * The kinds that END on touching a mine or a charge of kinds 38..41: the
 * guns' rounds (12..19), the fire-rain droplet (21), the two flame
 * throwers' flames (23, 45), the darts (36, 54) and the HMG's (44). Their
 * handler, met by a projectile of kinds 38..41, goes to state 6 (0x438401 →
 * 0x438429 → 0x43845C); every other kind passes on, and the mine's own
 * handler does nothing to it (`weapons/projectile-contacts.md` § Meeting
 * another projectile). The arm takes 22 too, which the exe never builds
 * (0x431F00, `weapons/fire/projectile-builders.md`).
 */
export const ENDS_ON_A_MINE: ReadonlySet<ProjectileKind> = new Set([
  12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 23, 36, 44, 45, 54
])

/** Half a laid mine's box, every side: kinds 38..41 get the box resized to 64
 * (0x432226, halved by 0x405650 at 0x4AA990; `weapons/fire/collider-by-kind.md`). */
export const MINE_HALF = 32

/**
 * A laid mine's BOX where it lies on the ground: 64 on every side, seated with
 * its centre half its height over the ground under it and unturned
 * (0x437FA5..0x438048,
 * `weapons/laid-charge-rest.md` § After it rests).
 */
export const mineBox = (mine: Point): Oriented => ({
  centre: { x: mine.x, y: mine.y - MINE_HALF, z: mine.z },
  axes: UNTURNED,
  half: [MINE_HALF, MINE_HALF, MINE_HALF]
})

/**
 * The one of `mines`, each given by where it lies on the ground, that a
 * projectile's `body` touches, or null: its own collider against the mine's
 * box (`mineBox`), by the pair test of its shape (lib/game/projectileBody.ts,
 * `meetsBox`). A gun's round or a dart, the null point, meets it inside or on
 * a face (`movement/collision-box.md` § Box and point, 0x403ED0); a flame, a
 * sphere of 64 (0x4322AE), out to its radius past a face and a square past an
 * edge (`movement/box-sphere.md` § When it hits, 0x404200). Who ends on the
 * touch is `ENDS_ON_A_MINE`'s.
 */
export const mineTouching = <Mine extends Point>(body: ProjectileBody, mines: readonly Mine[]): Mine | null =>
  mines.find((mine) => meetsBox(body, mineBox(mine))) ?? null
