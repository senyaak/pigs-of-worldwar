// THE COMPUTER'S LISTER — every deed a computer pig could do this think, in
// the order the exe's lister 0x441A00 makes them (`ai/skill-choice.md` § The
// lister 0x441A00, kind by kind; `ai/inside.md` § What the lister offers a pig
// inside). The scorer prices each (lib/game/plan.ts names its prices) and the
// list keeps the priced ones, highest first (lib/game/planList.ts).
//
// A deed is the exe's record `{kind, pig, target, skill}`. Each kind runs when
// its bit is in the think's mask, and the kinds run in this order: 0x10000,
// 0x80, 0x100, 0x200, 0x400, 0x40, 2, 0x20000, 1, 0x10, 4, 0x2000. Within a
// kind, the pig's slots go in slot order, rising by skill (0x441D8A..0x441DAB,
// 0x442118..0x442124; the re-sort 0x468F80, docs/facts/pig-slots.md), and a
// mount's cells in magazine order.
//
// With no target there are no deeds at all: the exe's lister runs the picker
// 0x448F70(pig, 0) first when its target is 0 (0x441A62..0x441A70), and when
// that finds nobody it answers 0 before any kind is listed
// (0x441A83..0x441A97; `ai/rethink-no-target.md` § A re-think that starts
// with 0). The picker is the brain's (lib/game/grunt.ts), so a target still
// null here is that answer. The head's other two answers, a pig in state 8 or
// one `CanTakeTurn` refuses (0x441A4D, 0x441A5C), are not here: a dead pig
// leaves the pig list and the brain passes before it thinks, a pig off the
// field or frozen is never given the turn (lib/game/battle/handover.ts,
// 0x48F8E0), and what freezes a pig in its own turn, a gas cloud's touch or a
// dart, is a hit, which ends that turn (docs/facts/weapons/gas.md, 0x467c56).
//
// No arm lists 53 MEDIC, 54, 55 HIDE or 56 SHOCKWAVE: the slot filters are
// 1..5, 6..32, {17, 33, 52} and {34..38, 50, 51, 57..59}, so the computer
// never chooses them (`ai/skill-choice.md`, 0x441D8C, 0x441F88, 0x442118,
// 0x44230E).
//
// Pure: what the pig carries and sees in, the deeds out.

import type { FieldPig } from './ai'
import type { Slot } from './inventory'
import type { MountClass } from './mounts'

/** A deed's kind, `+0` of the record. */
export enum Kind {
  /** A shot of 6..32, or a mount's round (0x441FD4..0x442162). */
  Shot = 0x1,
  /** A blow of 1..5, or 0x43 in a vehicle (0x441CFB..0x441DE3). */
  Blow = 0x2,
  /** Each pig of another side (0x44221C..0x442270); never priced. */
  Enemy = 0x4,
  /** A heal of 17, 33 or 52 for a hurt friend (0x442164..0x44221A). */
  Heal = 0x10,
  /** A crate (0x441C8E..0x441CF9). */
  Crate = 0x40,
  /** Into another building (0x441AF5..0x441B49). */
  IntoBuilding = 0x80,
  /** Out of its own building (0x441B4B..0x441BBD). */
  OutOfBuilding = 0x100,
  /** Into another vehicle (0x441BBF..0x441C1C). */
  IntoVehicle = 0x200,
  /** Out of its own vehicle (0x441C1E..0x441C8C). */
  OutOfVehicle = 0x400,
  /** The special kit: charges, 34, the jetpack, SUICIDE, the air calls
   * (0x442272..0x44236D). */
  Special = 0x2000,
  /** The target once more (0x441AB3..0x441AF2). */
  Target = 0x10000,
  /** The late drop's list: a heal for a friend, a shot from where it stands
   * (0x441DE5..0x441FD2). */
  Stand = 0x20000
}

/** The think's mask, `[0x4C2EA0]` = 0x27D3: kinds 1, 2, 0x10, 0x40, 0x80,
 * 0x100, 0x200, 0x400 and 0x2000 (`ai/walk.md` § The think, 0x441895). */
export const THINK_MASK = 0x27d3

/** The turn's re-think on the target the first time it runs out of plans:
 * kind 0x10000 alone (`ai/walk.md` § The turn, 0x441798). */
export const RETRY_MASK = 0x10000

/** The give-up's re-think on the next target: kinds 1, 2, 0x40 and 0x2000
 * (`ai/walk.md` § The turn, 0x449FC0 at 0x44A02E). */
export const GIVE_UP_MASK = 0x2043

/** The skill of a deed that names none, −1 (0x441AD1). */
export const NO_SKILL = -1

/** The skill kind 2 lists for a pig in a vehicle (0x441D3E). */
export const VEHICLE_BLOW = 0x43

/** A crate as the lister and the scorer read it: where it lies, and what it
 * holds — a skill, or health when `skill` is null (the constructor's kinds 0
 * and 1, `[+0x80]`; `skills/crate-makers.md`). */
export interface CrateSpot {
  x: number
  y: number
  z: number
  skill: number | null
}

/** A building or a vehicle on the map, as kinds 0x80 and 0x200 list them. */
export interface MountSpot {
  id: number
  /** A vehicle's kind `[+0xA4]`; 0x200 lists only kinds under 5 (0x441BDE). */
  kind: number
}

/** One deed: the exe's record. */
export interface Deed {
  kind: Kind
  /** The pig it is about, `+8`: the target, or a pig of kind 4. Null for a
   * deed about a crate or a mount. */
  target: FieldPig | null
  /** The crate of kind 0x40. */
  crate: CrateSpot | null
  /** The building or vehicle of kinds 0x80..0x400. */
  mount: MountSpot | null
  /** `+0xC`; `NO_SKILL` for a deed that names none. */
  skill: Slot['skill']
  /** The packed point `+0x14`, whole x and z, with flag 8 of `+0x10` set:
   * where the arm goes instead of the target. The lister writes none; the
   * scorer does: the spot of 50 and 57 and the group's middle for 34
   * (lib/game/specialPrice.ts), and for 33 at a friend (lib/game/healPrice.ts). */
  point: { x: number; z: number } | null
}

/** What the lister is asked with. */
export interface ListerAsk {
  /** Which kinds to list. */
  mask: number
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** Its slots, in slot order, rising by skill: `[pig+0x2E8]` of them (0x441A9A). */
  carrying: readonly Slot[]
  /** The building or vehicle it sits in, with its magazine, or null on foot. */
  inside: { mount: MountClass; id: number; kind: number; magazine: readonly Slot[] } | null
  /** The controller's target, `[ai+0x3C4]`; null when it has none. */
  target: FieldPig | null
  /** The pig list in its order (kind 4). */
  field: readonly FieldPig[]
  /** The crates still lying (kind 0x40). */
  crates: readonly CrateSpot[]
  /** The map's buildings (kind 0x80) and vehicles (kind 0x200). */
  buildings: readonly MountSpot[]
  vehicles: readonly MountSpot[]
}

/** The slot count kind 0x40 needs to be under: 15 (0x441CAB). */
const CRATE_ROOM = 15

/** The vehicle kinds kind 0x200 lists: under 5 (0x441BDE). */
const VEHICLE_KINDS = 5

const HEALS: readonly number[] = [17, 33, 52]

/** Kind 0x2000 on foot: 34..38, 50, 51, 57..59 (0x44230E..0x44232F). */
const SPECIAL_ON_FOOT = (skill: number): boolean =>
  (skill >= 34 && skill <= 38) || skill === 50 || skill === 51 || (skill >= 57 && skill <= 59)

/** …and inside anything only the air calls, 57..59 (0x4422C0..0x4422D4). */
const SPECIAL_INSIDE = (skill: number): boolean => skill >= 57 && skill <= 59

/** The medics, ORDERLY, MEDIC and SURGEON (0x442175..0x442186). */
const MEDICS: readonly FieldPig['rank'][] = [11, 12, 13]

/** **0x441A00**: the deeds of one think, in the lister's order. */
export function listDeeds(ask: ListerAsk): Deed[] {
  const { mask, me, carrying, inside, target } = ask
  const deeds: Deed[] = []
  // Still no target after the picker: no deeds (0x441A83..0x441A97).
  if (target === null) return deeds
  const add = (kind: Kind, skill: number, about: Partial<Pick<Deed, 'target' | 'crate' | 'mount'>> = {}): void => {
    deeds.push({ kind, skill, target: about.target ?? null, crate: about.crate ?? null, mount: about.mount ?? null, point: null })
  }
  // Own: the target's controller is this one, `[+0x194]` (0x441D12 and on).
  const own = target !== null && target.side === me.side ? target : null
  const enemy = target !== null && target.side !== me.side ? target : null
  const building = inside !== null && inside.mount === 'building' ? inside : null
  const vehicle = inside !== null && inside.mount === 'vehicle' ? inside : null
  const has = (bit: number): boolean => (mask & bit) !== 0

  if (has(Kind.Target)) add(Kind.Target, NO_SKILL, { target })
  if (has(Kind.IntoBuilding)) {
    for (const one of ask.buildings) {
      if (building !== null && one.id === building.id) continue
      add(Kind.IntoBuilding, NO_SKILL, { mount: one })
    }
  }
  if (has(Kind.OutOfBuilding) && building !== null) {
    add(Kind.OutOfBuilding, NO_SKILL, { mount: { id: building.id, kind: building.kind } })
  }
  if (has(Kind.IntoVehicle)) {
    for (const one of ask.vehicles) {
      if (vehicle !== null && one.id === vehicle.id) continue
      if (one.kind >= VEHICLE_KINDS) continue
      add(Kind.IntoVehicle, NO_SKILL, { mount: one })
    }
  }
  if (has(Kind.OutOfVehicle) && vehicle !== null) {
    add(Kind.OutOfVehicle, NO_SKILL, { mount: { id: vehicle.id, kind: vehicle.kind } })
  }
  if (has(Kind.Crate) && inside === null && carrying.length < CRATE_ROOM) {
    for (const crate of ask.crates) add(Kind.Crate, NO_SKILL, { crate })
  }
  if (has(Kind.Blow) && enemy !== null) {
    // In a vehicle one record of 0x43; in a building none (0x441D66); on foot
    // each slot of 1..5 with an amount, the target not inside (0x441D8A..0x441DAB).
    if (vehicle !== null) add(Kind.Blow, VEHICLE_BLOW, { target })
    else if (building === null && enemy.inside === null) {
      for (const slot of carrying) {
        if (slot.skill >= 1 && slot.skill <= 5 && slot.amount !== 0) add(Kind.Blow, slot.skill, { target })
      }
    }
  }
  if (has(Kind.Stand) && target !== null) {
    if (own !== null) {
      for (const slot of carrying) {
        if (HEALS.includes(slot.skill) && slot.amount !== 0) add(Kind.Stand, slot.skill, { target })
      }
    } else if (inside !== null) {
      // Every cell, its amount not tested (0x441E85..0x441F5F).
      for (const cell of inside.magazine) add(Kind.Stand, cell.skill, { target })
    } else {
      for (const slot of carrying) {
        if (slot.skill >= 6 && slot.skill <= 32) add(Kind.Stand, slot.skill, { target })
      }
    }
  }
  if (has(Kind.Shot) && enemy !== null) {
    // A mount's cells with an amount, never the pig's own slots
    // (0x44201F, 0x44209F); on foot each slot of 6..32 with one (0x442118..0x442124).
    const slots = inside !== null ? inside.magazine : carrying
    for (const slot of slots) {
      if (slot.amount === 0) continue
      if (inside === null && (slot.skill < 6 || slot.skill > 32)) continue
      add(Kind.Shot, slot.skill, { target })
    }
  }
  if (has(Kind.Heal) && MEDICS.includes(me.rank) && own !== null) {
    // The target not at its ceiling (0x4421D0..0x4421D9), and itself only
    // with 33 (0x4421DB..0x4421E2).
    if (own.health !== own.maxHealth) {
      for (const slot of carrying) {
        if (!HEALS.includes(slot.skill) || slot.amount === 0) continue
        if (own.id === me.id && slot.skill !== 33) continue
        add(Kind.Heal, slot.skill, { target })
      }
    }
  }
  if (has(Kind.Enemy)) {
    for (const pig of ask.field) if (pig.side !== me.side) add(Kind.Enemy, NO_SKILL, { target: pig })
  }
  if (has(Kind.Special) && enemy !== null) {
    for (const slot of carrying) {
      if (slot.amount === 0) continue
      if (inside !== null ? SPECIAL_INSIDE(slot.skill) : SPECIAL_ON_FOOT(slot.skill)) {
        add(Kind.Special, slot.skill, { target })
      }
    }
  }
  return deeds
}
