// What a pig carries onto the field: its record's kit — its class's own in a
// game of one player, its family's in a game of more (lib/game/classRecords.ts).
//
// The 128-byte record per class at 0x4d02e0 does not stop at health (+0x00,
// lib/game/health.ts) and the walk grant (+0x04, lib/game/movement.ts): from
// +0x08 on it is `(skill, amount)` pairs, −1 for unlimited, ended by a `0,−1`
// pair — the class's KIT (`movement/notes.md` has the record's shape,
// `weapons/mines.md` its first twelve rows). A pig in the original steps onto
// the field already armed — a grunt with its bayonet, rifle and three
// grenades before it has seen a crate — so the crates are a top-up, not the
// source; the kit is copied into the slots of lib/game/inventory.ts
// (`outfit`).
//
// The rows below were read whole out of `warhogs_.exe` on 2026-08-19 — all
// twenty-four records, where the notes' table had stopped at class 11 and had
// cut class 4's row short. Classes 15 and 16 continue the hero family — 16 is
// the ACE the `AC_ME` marker names (lib/game/spawns.ts). Records 17..22 are
// the FAMILIES, which the pig constructor hands out in every game of more
// than one player (`FAMILY_KIT`); record 23 never reaches a pig
// (`skills/class-records.md`).
//
// Pure: the tables, and the slots a record starts a pig with.

import type { ClassRecord } from './classRecords'
import { UNLIMITED } from './inventory'
import { resort } from './inventory'
import type { Slot } from './inventory'

const INF = UNLIMITED

/** One record's kit: `[skill, amount]` pairs in the record's own order,
 * skill ids named in lib/game/skills.ts. */
type Kit = readonly (readonly [number, number])[]

/** What each class starts with in a game of one player (exe 0x4d02e0,
 * record +0x08). */
export const CLASS_KIT: readonly Kit[] = [
  // 0 GRUNT — bayonet, rifle, three grenades
  [[3, INF], [7, INF], [19, 3]],
  // 1 GUNNER — trotter, pistol, bazooka
  [[1, INF], [6, INF], [29, INF]],
  // 2 BOMBARDIER — the gunner's, and three mortars
  [[1, INF], [6, INF], [29, INF], [28, 3]],
  // 3 PYROTECH — five mortars, three flamethrowers, an airburst
  [[1, INF], [6, INF], [29, INF], [28, 5], [14, 3], [31, 1]],
  // 4 COMMANDO — knife, bazooka, a machine gun, sniper rifle, conceal,
  // an airburst, a jetpack, a cluster grenade, three medicine darts,
  // a poison gas, a TNT
  [[2, INF], [29, INF], [9, 1], [11, INF], [55, INF], [31, 1], [50, 1],
   [20, 1], [17, 3], [26, 1], [37, 1]],
  // 5 SAPPER — trotter, rifle bell, three mines, a TNT
  [[1, INF], [12, INF], [35, 3], [37, 1]],
  // 6 ENGINEER — a suicide, two TNT, three super grenades besides
  [[1, INF], [12, INF], [35, 3], [51, 1], [37, 2], [27, 3]],
  // 7 SABOTEUR — the super rifle, three of the TNT and the grenades
  [[1, INF], [13, INF], [35, 3], [37, 3], [27, 3], [51, 1]],
  // 8 SCOUT — knife, rifle, conceal, a poison gas, a pick pocket
  [[2, INF], [7, INF], [55, INF], [26, 1], [54, 1]],
  // 9 SNIPER — the sniper rifle, two pick pockets, a suicide
  [[2, INF], [11, INF], [55, INF], [26, 1], [54, 2], [51, 1]],
  // 10 SPY — three pick pockets, a TNT, three cattle prods
  [[2, INF], [11, INF], [55, INF], [26, 1], [54, 3], [37, 1], [5, 3]],
  // 11 ORDERLY — knife, rifle, three healing hands, three grenades
  [[2, INF], [7, INF], [52, 3], [19, 3]],
  // 12 MEDIC — three medicine darts and medicine balls besides
  [[2, INF], [7, INF], [52, 3], [17, 3], [33, 3], [19, 3]],
  // 13 SURGEON — three rifle bursts and a tranquilliser dart on top
  [[2, INF], [7, INF], [52, 3], [8, 3], [17, 3], [33, 3], [18, 1], [19, 3]],
  // 14 HERO — sword, bazooka, sniper rifle and conceal unlimited; one each
  // of TNT, airburst, jetpack, cluster grenade, heavy machine gun, special
  // ops, plane, poison gas and medic; three medicine darts
  [[4, INF], [29, INF], [37, 1], [31, 1], [50, 1], [20, 1], [10, 1],
   [11, INF], [55, INF], [57, 1], [58, 1], [17, 3], [26, 1], [53, 1]],
  // 15 — between HERO and ACE, named by nothing: three jetpacks, a cluster
  // air strike and a tranquilliser dart where the hero had the rifles
  [[4, INF], [29, INF], [37, 1], [31, 1], [50, 3], [20, 1], [10, 1],
   [57, 1], [58, 1], [59, 1], [18, 1], [26, 1], [53, 1]],
  // 16 ACE — 15's, and an unlimited shockwave
  [[4, INF], [29, INF], [37, 1], [31, 1], [50, 3], [20, 1], [10, 1],
   [57, 1], [58, 1], [59, 1], [18, 1], [26, 1], [53, 1], [56, INF]]
]

/**
 * What each FAMILY record starts a pig with — records 17..22 of the same
 * table, the kit of every pig in a game of more than one player. Read whole
 * by `skills/class-records.py`; the constructor copies it at 0x466CB7
 * (`skills/class-records.md`).
 */
export const FAMILY_KIT: ReadonlyMap<ClassRecord, Kit> = new Map<ClassRecord, Kit>([
  // 17 — the GRUNT's: bayonet, a grenade launcher, five high explosives, rifle,
  // three cluster grenades
  [17, [[3, INF], [30, INF], [21, 5], [7, INF], [20, 3]]],
  // 18 — the gunners' (1..3): trotter, bazooka, three mortars, pistol, one
  // flame thrower
  [18, [[1, INF], [29, INF], [28, 3], [6, INF], [14, 1]]],
  // 19 — the engineers' (5..7): trotter, a grenade launcher, three TNT,
  // shotgun, three super grenades
  [19, [[1, INF], [30, INF], [37, 3], [12, INF], [27, 3]]],
  // 20 — the spies' (8..10): knife, a grenade launcher, hide, sniper rifle,
  // three poison gas
  [20, [[2, INF], [30, INF], [55, INF], [11, INF], [26, 3]]],
  // 21 — the medics' (11..13): knife, a grenade launcher, healing hands,
  // rifle burst, three tranquilliser darts
  [21, [[2, INF], [30, INF], [52, INF], [8, INF], [18, 3]]],
  // 22 — the commando's and the heroes' (4, 14 up): cattle prod, bazooka,
  // three jetpacks, machine gun
  [22, [[5, INF], [29, INF], [50, 3], [9, INF]]]
])

/**
 * The slots a pig built from `record` starts the battle with: the record's
 * pairs copied straight into the slots, as `Pig::Pig` copies them
 * (0x466CB7..0x466CEB) — not handed over like a crate, so no slot carries the
 * byte a crate's new slot gets (`gained`, written 0 at 0x466CD7;
 * `skills/shockwave-held.md`) — and re-sorted at once into rising skill order
 * (0x466D10, the respawn's 0x46748A). No kit names a skill twice. A record off the
 * end of the table is a grunt — the same fallback its health and its art take.
 */
export function outfit(record: ClassRecord): Slot[] {
  const kit = CLASS_KIT[record] ?? FAMILY_KIT.get(record) ?? CLASS_KIT[0]
  const slots: Slot[] = kit.map(([skill, amount]) => ({ skill, amount }))
  resort(slots)
  return slots
}
