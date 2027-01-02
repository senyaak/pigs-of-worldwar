// WHAT HURTS A VEHICLE — a ground hull's health, the blast and the round that
// take it down, and the moment it is a wreck.
//
// `[exe]` `objects/vehicle-wreck.md` in the disasm repo. Every hurt goes through
// the class's TakeDamage (0x49A1F0, vtable slot +0x34): a wreck takes nothing
// (0x49A1F8), the amount comes off `[veh+0x4C]` (0x49A211), a point or more
// floats its number unless the caller asks for quiet (0x49A20E), and at 0x7F or
// less — under one point — the health is zeroed and the hull is a wreck
// (0x49A2D8..0x49A2E4). Two callers reach it from a weapon: the blast's contact
// handler (`Vehicle::OnHit` 0x49C650) and a round's (`Projectile::OnHit`, the
// other-body arm 0x4382EB). The third, the water (0x49C53A), is
// lib/game/hullWater.ts.
//
// The wreck itself — the bang, the pigs put out, the blast — runs on the hull's
// NEXT update (0x49ABB9), which is lib/game/hullWreck.ts.
//
// Pure, and game space (Y-down) like the rest of lib/game.

import type { MapObject } from '../formats/pog'
import type { Emit } from './events'
import type { Building } from './indoors'
import { hullBoxOf } from './hullBody'
import { colliderPose } from './hullCollider'
import { mountCentre } from './mountCentre'
import type { Oriented } from './orientedBox'
import type { Point } from './pose'
import { DAMAGE_UNIT, projectileOf } from './projectile'
import { ownHealth } from './targets'
import { HULL_SHAPES, vehicleHealth, vehicleKind } from './vehicles'

/**
 * Whether a vehicle of this kind is a GROUND hull — AMLAUNCH, AM_TANK, BOAT,
 * TANK or CARRY. The two flyers, AIRSHIP1 and PP1 (5, 6), take the update's
 * other arm: a one-point blast and the airship's crate (`objects/airship.md`
 * § The wreck, 0x49AC5B), and no map places either.
 */
export const isGroundHull = (kind: Building['kind']): boolean => kind >= 0 && kind <= 4

/**
 * What a hull starts with, in 128ths: `[exe]` the constructor's row of the stat
 * table, 19200 — 150 points — for every ground kind (0x49991D, lib/game/vehicles.ts
 * `vehicleHealth`), and over it the record's own field 12 when that is not 0xFF,
 * shifted up by seven (the loader's common tail, 0x4A6179..0x4A61AA,
 * `objects/name-table.md` § A record may carry its own health). GENMUD's TANK and
 * AM_TANK carry 25 there (`objects/vehicle-health.py`).
 */
export function hullHealthOf(object: MapObject, kind: Building['kind']): number {
  const own = ownHealth(object)
  return own === null ? vehicleHealth(kind) : own * DAMAGE_UNIT
}

/**
 * **What a blast takes off a hull, cut to whole points.** `[exe]` 0x49C699..0x49C69E:
 * the falloff every body runs (0x48CBA0; `blastFalloff`, lib/game/grenade.ts) and
 * then `cdq; and edx,7F; add; sar 7; shl 7`, which drops the fraction of a point
 * toward zero. In 128ths, as TakeDamage takes it.
 */
export const blastOnHull = (falloff: number): number => Math.trunc(falloff / DAMAGE_UNIT) * DAMAGE_UNIT

/**
 * **The projectile kinds whose round hurts a hull**: `[exe]` the other-body arm of
 * `Projectile::OnHit` hands TakeDamage its row's +0x0C for kinds 0x0C..0x13,
 * 0x15..0x17, 0x24, 0x36, 0x2C and 0x2D and for no other (0x43831E..0x43832D,
 * `objects/vehicle-wreck.md` § A bullet). A grenade, a shell, a rocket or a
 * missile is not among them: its blast reaches the hull instead.
 */
const HULL_ROUNDS: ReadonlySet<number> = new Set([
  0x0c, 0x0d, 0x0e, 0x0f, 0x10, 0x11, 0x12, 0x13, 0x15, 0x16, 0x17, 0x24, 0x36, 0x2c, 0x2d
])

/**
 * What a round of this skill takes off a hull or a building (0x43832D is the one
 * call for both, `objects/building-hits.md`), in 128ths, or null when its kind
 * does not hurt one. The row's damage WHOLE: no cut to points and no shotgun
 * count, which are `Pig::HitByProjectile`'s, a pig's only (0x43831E).
 */
export function roundOnHull(skill: number): number | null {
  const row = projectileOf(skill)
  if (row === null || !HULL_ROUNDS.has(row.kind)) return null
  return row.damage
}

/** One ground hull's health, as the blasts and the rounds see it. */
export interface HullHealth {
  /** The POG record's own id — the mount's (lib/game/indoors.ts). */
  id: Building['id']
  kind: Building['kind']
  /** What it has left, in 128ths: `[veh+0x4C]`. */
  health: number
  /** `[veh+0x170] = 3`: wrecked, and waiting for its next update to go. */
  wrecked: boolean
}

/**
 * **TakeDamage**, 0x49A1F0: `amount` in 128ths off the hull. True when the
 * floating number shows — over 0x7F and not quiet (0x49A20E). A wreck takes
 * nothing (0x49A1F8); a hull left with 0x7F or less is zeroed and wrecked
 * (0x49A2D8..0x49A2E4), whatever hurt it.
 */
export function takeDamage(hull: HullHealth, amount: number, quiet: boolean): boolean {
  if (hull.wrecked) return false
  hull.health -= amount
  if (hull.health <= 0x7f) {
    hull.health = 0
    hull.wrecked = true
  }
  return amount > 0x7f && !quiet
}

/** What `createHulls` needs of the battle. */
export interface HullParts {
  objects: readonly MapObject[]
  /** Every mount still on the map, where it now stands (lib/game/indoors.ts,
   * `Indoors.all`). */
  mounts: () => readonly Building[]
}

/** One ground hull standing, and where its body is now. */
export interface StandingHull {
  hull: HullHealth
  /** The hull's body, where it is drawn from (lib/game/mountCentre.ts): what
   * a blast is measured against and where its own goes off. */
  at: Point
  /** …and its collider as a blast's sweep meets it: its kind's box about that
   * body, turned and leaned with it
   * (lib/game/hullCollider.ts). */
  box: Oriented
}

/** Every ground hull's health, and the two weapon paths into it. */
export interface Hulls {
  /** Every ground hull still on the map, wrecked or not. */
  standing(): StandingHull[]
  /**
   * A blast's share reached this hull: `[exe]` `Vehicle::OnHit` 0x49C650 —
   * TakeDamage with the share cut to points (`blastOnHull`), not quiet
   * (0x49C6B1), and then the clang, `I_METAL`, on every blast that reaches it,
   * a wreck's too (0x49C744).
   */
  blasted(one: StandingHull, amount: number): void
  /** A round stopped in the hull with this record id: its row's whole damage
   * (`roundOnHull`), not quiet (0x43832D). No clang. */
  shot(id: Building['id'], skill: number): void
  /** …and a fire-rain droplet that ended on it, by the same call (0x43832D):
   * `amount` in 128ths (lib/game/droplet.ts). An id that is no hull's is passed by. */
  hurt(id: Building['id'], amount: number): void
  /** The hulls wrecked since the last call, taken off this list: their update
   * makes the wreck (lib/game/hullWreck.ts). */
  due(): StandingHull[]
}

export function createHulls(parts: HullParts, emit: Emit): Hulls {
  const all: HullHealth[] = []
  for (const object of parts.objects) {
    const kind = vehicleKind(object.name)
    if (kind === null || !isGroundHull(kind)) continue
    all.push({ id: object.id, kind, health: hullHealthOf(object, kind), wrecked: false })
  }
  const standing = (): StandingHull[] => {
    const out: StandingHull[] = []
    for (const hull of all) {
      const mount = parts.mounts().find((one) => one.id === hull.id)
      if (mount === undefined) continue
      out.push({ hull, at: mountCentre(mount), box: hullBoxOf(colliderPose(mount), HULL_SHAPES[hull.kind]) })
    }
    return out
  }
  const take = (one: StandingHull, amount: number): void => {
    if (!takeDamage(one.hull, amount, false)) return
    emit({ kind: 'damaged', at: { ...one.at }, amount: amount / DAMAGE_UNIT, structure: true })
  }
  const hurt = (id: Building['id'], amount: number): void => {
    const one = standing().find((each) => each.hull.id === id)
    if (one !== undefined) take(one, amount)
  }
  return {
    standing,
    blasted(one, amount) {
      take(one, amount)
      emit({ kind: 'clanged', at: { ...one.at } })
    },
    shot(id, skill) {
      const amount = roundOnHull(skill)
      if (amount !== null) hurt(id, amount)
    },
    hurt,
    due() {
      const out = standing().filter((one) => one.hull.wrecked)
      for (const one of out) all.splice(all.indexOf(one.hull), 1)
      return out
    }
  }
}
