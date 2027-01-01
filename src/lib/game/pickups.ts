// The crates a pig collects by walking into them.
//
// Every POG record of the crate kinds is one (lib/game/obstacles.ts, `isPickup`), and
// field 14 at 19 says that something is written in it (lib/formats/pog.ts): field 15's
// high byte says WHAT — 0xFF is a health crate, anything else is
// a crate value that the loader turns into a skill id through the table at
// 0x4D9DC8 (`movsx edi,[eax+4D9DC8h]` at 0x4A5B7A, lib/game/skills.ts) —
// and field 16 is the amount. With anything else in field 14, a command's opcode as
// CMASS's CRATE1 has, nothing is (0x4A5B52..0x4A5B9C), and it hands over a roll
// (lib/game/crateRoll.ts).
//
// What each kind does is `Pig::GiveSkill` at 0x465425:
//
// - a SKILL crate adds its amount to the pig's inventory, or takes a new
//   slot (lib/game/inventory.ts);
// - a HEALTH crate hands the amount straight to the pig — the exe shifts it
//   left by 7 into its own internal health units;
// - and while the TRAINING flag is up (0x5207A8) two things change: every
//   skill arrives UNLIMITED (0x465625) and every health crate is worth 50
//   (0x46597B), whatever the map said.
//
// Pure: objects in, pickups out, plus the reach test.

import { HEALTH_CRATE_TYPE, PROPOINT_TYPE, boxOf, isPickup, orientedOf } from './obstacles'
import type { Obstacle } from './obstacles'
import { overlap } from './orientedBox'
import type { Vec } from './orientedBox'
import { pigBoxOn } from './pigBox'
import type { MapObject } from '../formats/pog'
import { skillFromCrate } from './skills'
import { UNLIMITED } from './inventory'

/** What the training ground hands over for a health crate. */
export const TRAINING_HEALTH = 50

/** The loader's −1 for a skill or an amount no record says (0x4A5B99). */
export const UNWRITTEN = -1

// There is no ceiling to top a pig up TO: `Pig::Heal` (0x467fd0) adds and
// stops, and nothing in it looks at the maximum the constructor worked out.
// A 50-point crate on a 50-point grunt leaves it at a hundred and the
// original allows it (lib/game/health.ts).

/**
 * What walking into this hands over. A `point` is a PROPOINT — the campaign's
 * promotion currency — and it goes nowhere near the pig's inventory, so every
 * reader tells the two apart HERE rather than by what is inside.
 */
export type PickupKind = 'crate' | 'point'

export interface Pickup {
  /** The POG record's own 1-based id — what identifies its art. */
  id: number
  x: number
  z: number
  /** Crate or promotion point (lib/game/obstacles.ts, `PROPOINT_TYPE`). */
  kind: PickupKind
  /** Skill id, or null on a health crate; `UNWRITTEN` in a weapon crate that
   * hands over a roll (lib/game/crateRoll.ts). On a POINT this is what the record
   * happens to say, and nothing reads it: a point is taken by its KIND. */
  skill: number | null
  /** Rounds of that skill, or health points; `UNWRITTEN` where no record says. */
  amount: number
  /** The crate's own box, out of its record. A pickup is not IN the
   * collision world (lib/game/obstacles.ts), so this is only ever what it is
   * collected by — the pig walks through the box and takes it. */
  body: Obstacle
}

/** What the record says is in it, or the skill and amount the load made it with
 * (`MapObject.made`). */
const writtenIn = ({ contents, made, type }: MapObject): Pick<Pickup, 'skill' | 'amount'> => {
  if (made !== undefined) return { skill: made.skill, amount: made.amount }
  if (contents === null) return { skill: type === HEALTH_CRATE_TYPE ? null : UNWRITTEN, amount: UNWRITTEN }
  return { skill: contents.weapon === null ? null : skillFromCrate(contents.weapon), amount: contents.amount }
}

/** Every crate and promotion point on a map. */
export function pickupsOf(objects: MapObject[]): Pickup[] {
  const pickups: Pickup[] = []
  for (const object of objects) {
    if (!isPickup(object)) continue
    pickups.push({
      id: object.id,
      x: object.x,
      z: object.z,
      kind: object.type === PROPOINT_TYPE ? 'point' : 'crate',
      ...writtenIn(object),
      body: boxOf(object)
    })
  }
  return pickups
}

/**
 * Whether a pig with its feet at `feet`, game space, has walked into this crate:
 * its box (lib/game/pigBox.ts) against the crate's own, box against box, up and
 * down as well as across (`movement/collision-box.md`, 0x402610). So one on a roof
 * is not taken from the ground under it. The pig is free to be inside it because a
 * pickup is kept out of the collision world.
 */
export function reached(pickup: Pickup, feet: Vec): boolean {
  return overlap(pigBoxOn(feet), orientedOf(pickup.body))
}

/**
 * What the contents of a crate are worth to the pig that reached it — the
 * amounts the training ground overrides included.
 */
export function worthOf({ skill, amount }: Pick<Pickup, 'skill' | 'amount'>, training: boolean): number {
  if (skill === null) return training ? TRAINING_HEALTH : amount
  return training ? UNLIMITED : amount
}
