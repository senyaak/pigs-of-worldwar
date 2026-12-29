// THE BARREL — the gun model hung on a building or a vehicle, and where an
// EMPLACED gun's round is born.
//
// Every other weapon in the game comes out of the pig's own hand: `bullets.ts`
// asks `pose.boneToWorld` for `birthOffset(skill)` off the hand. The emplaced
// skills cannot: their records carry model **0** and attack clip **-1**, so
// nothing goes in the trotters and the pig does not animate the shot
// (`weapons/emplaced.md`). The gun is the carrier's, and the exe makes it an
// object of its own — body type 0x1361, built by the carrier's constructor
// (`objects/barrels.md`, 0x43E500) — with ONE free angle: a tilt in the
// carrier's own forward-up plane. It has no yaw of its own; left and right
// turn the whole carrier (lib/game/battle/gun.ts).
//
// Pure, game space, Y-down — like the rest of lib/game.

import { AIM_UNITS, aimRadians } from './aim'
import { buildingKind } from './buildings'
import type { Pig } from './game'
import { leanBasis } from './hullFrame'
import type { HullTilt } from './hullFrame'
import type { MountClass } from './mounts'
import type { Muzzle } from './muzzleFlash'
import type { Obstacle } from './obstacles'
import type { Point } from './pose'
import { vehicleKind } from './vehicles'
import { weaponOf } from './weapons'

/**
 * **The skills that belong to a mount rather than to a pig** — 39 LONG RANGE
 * SHELL, 40 MINE SHELL, 41 GAS SHELL, 42 FIRE RAIN SHELL, 43 1000 LBS SHELL and
 * 44 SHOCK SHELL on a BIG_GUN, 45 HEAVY M-GUN and 46 FLAME THROWER on a
 * pillbox, 47/48/49 on a vehicle.
 *
 * They are one group in the exe and the membership is not a guess: every
 * record carries model **0**, attack clip **-1** and the barrel-aiming byte
 * +0x15 of 1 (nothing in the trotters, no firing animation, the barrel follows
 * the aim), and every arm opens on the same test of `[pig+0x170]`
 * (`weapons/emplaced.md`; for 39, 41, 42, 43 and 44, `weapons/artillery.md` §
 * The fire arm, 0x47B456 — entries 33 and 35..38 of the table at 0x47CF8C —
 * and for 40 its twin 0x47B521; their records at 0x4D7F30, 0x4D7F80,
 * 0x4D7FD0, 0x4D8020, 0x4D8070 and 0x4D80C0). 50 JETPACK shares the empty
 * model and is NOT one of them — its arm has no such gate.
 */
const EMPLACED = [39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49]

/** Whether this skill's gun belongs to the thing the pig is sitting in. */
export const isEmplaced = (skill: number | null): boolean =>
  skill !== null && EMPLACED.includes(skill)

/**
 * One barrel: its model, where it hangs and where its muzzle is.
 *
 * `[exe]` `objects/barrels.md`, the six twelve-byte rows at **0x4C2D60**,
 * indexed by model index − 12 (0x43E571). World units in the carrier's own
 * frame, its centre the origin: `forward` along the model's +x, `up` along the
 * world's vertical; the sideways term is zero on all six and is left out. The
 * tip is `tip` units down the barrel's own +x (0x43ECB9, 0x43ED2C).
 */
export interface BarrelRow {
  /** The barrel's model, in every shipped map archive (`objects/barrels.py`). */
  model: string
  forward: number
  up: number
  tip: number
}

/**
 * Who gets which — the constructor's four callers (0x43F574, 0x43F49F,
 * 0x499BED, 0x499B6E). BUNKGUN and B_GUN are built by nobody and are left out;
 * every other building and vehicle has no barrel at all (0x43F4AB, 0x499A5A).
 */
const BUILDING_BARRELS: ReadonlyMap<number, BarrelRow> = new Map([
  [1, { model: 'BIGBAR', forward: -256, up: -96, tip: 819 }], // BIG_GUN, row 0
  [4, { model: 'PILLBAR', forward: 320, up: 96, tip: 150 }] // PILLBOX, row 2
])
const VEHICLE_BARRELS: ReadonlyMap<number, BarrelRow> = new Map([
  [1, { model: 'AMPHGUN', forward: 96, up: 128, tip: 122 }], // AM_TANK, row 3
  [3, { model: 'TANBAR', forward: 216, up: 128, tip: 67 }] // TANK, row 5
])

/** This mount's barrel, or null where it has none. */
export const barrelOf = (mount: MountClass, kind: number): BarrelRow | null =>
  (mount === 'vehicle' ? VEHICLE_BARRELS : BUILDING_BARRELS).get(kind) ?? null

/**
 * The barrel a map record carries, by the record's model name — what the
 * loader asks so the barrel's art is read beside its carrier's, and what the
 * scene hangs on the carrier's mesh. A building first, then a vehicle: the
 * exe's own loader order (lib/game/indoors.ts).
 */
export function barrelOfRecord(name: string): BarrelRow | null {
  const built = buildingKind(name)
  if (built !== null) return barrelOf('building', built)
  const driven = vehicleKind(name)
  return driven === null ? null : barrelOf('vehicle', driven)
}

/** Every barrel model a set of records needs read out of its archive. */
export const barrelModels = (names: Iterable<string>): string[] => {
  const models = new Set<string>()
  for (const name of names) {
    const row = barrelOfRecord(name)
    if (row) models.add(row.model)
  }
  return [...models]
}

/**
 * **Where the barrel's tip is**, in game space: the carrier's centre plus its
 * whole rotation — yaw and lean — times the hinge and the tilted tip.
 *
 * `[exe]` `objects/barrels.md`: attach 0x43E7B0 puts the barrel at the
 * carrier's position plus the carrier's 3×3 times the row's vector, and turns
 * it by the tilt `[+0x8C]` about the carrier's sideways axis
 * (0x43EA16..0x43EAF6), a positive angle lifting it; the tip is the barrel's
 * position plus its own matrix — the carrier's 3×3 times the tilt (0x43EAF6)
 * — times `(tip, 0, 0)` (0x43EC90). Both copy the 3×3 whole off the body and
 * hand it straight to the multiply (0x43E8C8..0x43E916, 0x43ECDD..0x43ED2C),
 * NOT transposed the way the drive's step is (0x404E80 at 0x49BB76,
 * lib/game/drive.ts `driveAxis`); and a hull's 3×3 carries its lean
 * (`objects/vehicle-collision.md` § The box turns with the hull, 0x4A83EE,
 * 0x4A850E). So the tip
 * goes through the hull's rotation as the barrel's bearing does
 * (lib/game/hullFrame.ts, `leanBasis`; `barrelBearing`), and leans with the
 * hull — where the barrel is drawn (three/mountArt.ts). The carrier's +x is
 * the model's, which runs along `(cos turn, −sin turn)` in game (x, z)
 * (lib/game/obstacles.ts), and `centre` is the carrier's body — the point its
 * art is drawn at (lib/game/mountCentre.ts): a set-down hull's body, a
 * building's stored centre. The exe cuts the hinge to whole numbers; the
 * remake keeps the fractions, as `barrelBearing` does.
 *
 * `tilt` and the lean in the 4096-unit circle, the tilt positive up. A
 * building never leans: its lean is level (lib/game/indoors.ts).
 */
export function barrelTip(
  centre: Point,
  turn: Obstacle['turn'],
  row: BarrelRow,
  tilt: number,
  lean: HullTilt
): Point {
  const angle = aimRadians(tilt)
  // Y counts DOWN, so a rise is a smaller number.
  const tip = leanBasis(turn, lean)({
    x: row.forward + row.tip * Math.cos(angle),
    y: -(row.up + row.tip * Math.sin(angle)),
    z: 0
  })
  return { x: centre.x + tip.x, y: centre.y + tip.y, z: centre.z + tip.z }
}

/**
 * **Where the barrel is hung** — the barrel object's own position, in game
 * space: the carrier's centre plus its whole rotation times the row's hinge.
 *
 * `[exe]` `objects/barrels.md`: attach 0x43E7B0 puts the barrel's body at the
 * carrier's position plus the carrier's 3×3 times `(forward, up, 0)`
 * (0x43E85E..0x43E916), and nothing moves it when the barrel tilts — the tilt
 * only turns it. It is what 0x4405D0 and 0x49C560 hand out as the barrel's
 * position, and what the barrel cam stands off (`weapons/fire/barrel-cam.md`,
 * lib/game/barrelCam.ts). The tip is down the barrel from here (`barrelTip`).
 */
export function barrelHinge(centre: Point, turn: Obstacle['turn'], row: BarrelRow, lean: HullTilt): Point {
  // Y counts DOWN, so a hinge above the centre is a smaller y.
  const hinge = leanBasis(turn, lean)({ x: row.forward, y: -row.up, z: 0 })
  return { x: centre.x + hinge.x, y: centre.y + hinge.y, z: centre.z + hinge.z }
}

/**
 * **A tip under the ground is put this far over it.** `[exe]`
 * `objects/barrels.md`: the fire head's two uses of the tip, 0x47A198 and
 * 0x47A20F.
 */
export const TIP_LIFT = 0x40

/** The way a mounted gun's round leaves (`barrelBearing`): a heading in this
 * engine's walking sense, and an elevation in the aim's 4096-to-the-turn
 * units, positive up (lib/game/aim.ts). */
export interface Bearing {
  heading: Pig['heading']
  aim: number
}

/**
 * **The hull's own heading**, which the pig in it is given and a tank's muzzle effect lies
 * along: the bearing of the first ROW of its 3×3, not of the nose, which is its first
 * column. On a level hull, and on one leaning one way alone and lying along either axis of
 * the world, the two are one.
 *
 * `[exe]` The seat 0x49A490: the arctangent of the row's third part over its first, negated
 * (0x49A50E..0x49A58B, 0x49A659; `effects/muzzle.md` § The spot and the direction). A yaw a
 * is a heading of π/2 − a. The row's two parts are how far along the world's x the hull's
 * own x and its own z reach.
 */
export function hullHeading(box: Obstacle, lean: HullTilt): Pig['heading'] {
  const place = leanBasis(box.turn, lean)
  return Math.atan2(place({ x: 0, y: 0, z: 1 }).x, place({ x: 1, y: 0, z: 0 }).x) + Math.PI / 2
}

/** What a mounted gun hands the flight, or a pig's own weapon fired from a seat
 * (lib/game/seatShot.ts): where the round is born, the way it leaves
 * (`barrelBearing`), and the box it is born in, the carrier's. */
export interface Mounted extends Bearing {
  from: Point
  carrier: Obstacle['id']
  /** Where its muzzle effect stands and lies (lib/game/battle/mountedShot.ts). Left out,
   * as the round does. */
  muzzle?: Muzzle
}

/**
 * **The way a level carrier points, never the pig inside it.** A heading in
 * this engine's walking sense, from the box's yaw.
 *
 * `[exe]` A pillbox's two arms take the building's own yaw, negated
 * (0x47A156..0x47A16F, `objects/barrels.md` § The round,
 * `weapons/emplaced.md`); the pig's facing is read by none of the five. The
 * box's +x runs along `(cos turn, −sin turn)` in game (x, z)
 * (lib/game/obstacles.ts), which a heading a quarter turn on walks along
 * (lib/game/drive.ts, `hullTurn` is the inverse). A level hull's barrel gives
 * the same bearing (`barrelBearing`); a leaning one's does not.
 */
export const carrierHeading = (box: Obstacle): Pig['heading'] => box.turn + Math.PI / 2

/**
 * **The way a mounted gun's round leaves**, its heading and its elevation.
 *
 * `[exe]` `objects/barrels.md` § The round:
 * - **a building** takes its heading from its own yaw, negated
 *   (0x47A156..0x47A16F, `carrierHeading`), and its elevation from the
 *   carrier's own angle (0x46A960) — the tilt. A building never leans.
 * - **a vehicle** takes both from the barrel object, `0x43EB70` (0x47B7D2):
 *   the barrel's matrix times (4096, 0, 0), cut back into a yaw and an
 *   elevation over the length of its level part. The barrel's matrix is the
 *   hull's 3×3 times its own tilt (attach 0x43E7B0, 0x43EAF6), and the hull's
 *   3×3 carries its lean (`objects/vehicle-collision.md` § The box turns with
 *   the hull, 0x4A83EE, 0x4A850E; lib/game/hullLean.ts). So a hull pitched nose-up adds its pitch
 *   to the barrel's elevation, and one rolled turns the barrel's line both
 *   sideways and up or down.
 *
 * The barrel's own +x, tilted (`barrelTip`, the drawn barrel of
 * three/mountArt.ts), goes through the hull's rotation (lib/game/hullFrame.ts,
 * `leanBasis`) — the same line the barrel is drawn along. The exe cuts the
 * vector and both angles to whole numbers; the remake keeps the fractions, as
 * its heading always has, so a level hull's round leaves as before, to the
float's last digits.
 * Past straight up, the level part points back over the hull and the heading
 * turns round with it, as the exe's arctangent does.
 *
 * `tilt` and the lean in 4096ths of a circle.
 */
export function barrelBearing(mount: MountClass, box: Obstacle, tilt: number, lean: HullTilt): Bearing {
  if (mount === 'building') return { heading: carrierHeading(box), aim: tilt }
  const angle = aimRadians(tilt)
  // Y counts DOWN, so a tilt up is a smaller y.
  const line = leanBasis(box.turn, lean)({ x: Math.cos(angle), y: -Math.sin(angle), z: 0 })
  return {
    // A heading walks along (sin h, cos h) (lib/game/projectile.ts, `fireShot`).
    heading: Math.atan2(line.x, line.z),
    aim: (Math.atan2(-line.y, Math.hypot(line.x, line.z)) / (2 * Math.PI)) * AIM_UNITS
  }
}

/** The heading a round from this pig leaves along: its mount's barrel's when
 * the gun is a mount's, its own otherwise. */
export const shotHeading = (pig: Pig, mounted: Mounted | undefined): Pig['heading'] =>
  mounted ? mounted.heading : pig.heading

/** The elevation a round leaves at: its mount's barrel's when the gun is a
 * mount's (`barrelBearing`), the sights' `aim` otherwise. */
export const shotAim = (aim: number, mounted: Mounted | undefined): number => (mounted ? mounted.aim : aim)

/** Where a shot's muzzle effect stands and lies: as its mount says, or at `at`, its own
 * point off the hand, the way the round goes. */
export const shotMuzzle = (pig: Pig, at: Point, aim: number, mounted: Mounted | undefined): Muzzle =>
  mounted?.muzzle ?? { at, heading: shotHeading(pig, mounted), aim: shotAim(aim, mounted) }

/**
 * The barrel's tilt, from what the pig inside holds and where it aims.
 *
 * `[exe]` `objects/barrels.md` § What moves the angle and
 * `weapons/emplaced.md` 0x4401D0: the tilt follows the aim of a skill whose
 * record +0x15 byte is 1 — the emplaced ones (`EMPLACED`), and a pig's own
 * weapon that aims, as the computer's medic takes up 17 or 33 in a tank
 * (`weapons/heal-from-vehicle.md`) — and anything else levels it (0x440200),
 * as putting the weapon away does (0x4692AE, 0x469317).
 * Taking one up is a JUMP, with no tween anywhere: level for 45 and 46 and 45°
 * up for everything else (0x46927C, 0x469281, 0x46922E; lib/game/aim.ts
 * `readyBarrelAim`).
 */
export const barrelTilt = (holding: number | null, aim: number): number =>
  weaponOf(holding).aims ? aim : 0
