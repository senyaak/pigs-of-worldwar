// How much of the walk a pig is GRANTED — the second field of its record.
//
// Every record of the class table at 0x4D02E0 carries, at `+0x04`, the
// sixteenths of the walk request a pig built from it covers (the exe's
// `[pig+0x3BC]`, which `Pig::Walk` multiplies the request by at 0x46AD0D;
// lib/game/movement.ts turns it into a speed). The pig constructor copies it
// in: from the class itself in a game of one player (0x466AE8), from the
// picked record in a game of more (0x466AFF). In a game of one player the
// record IS the class (lib/game/classRecords.ts), so one lookup by the pig's
// `record` answers both. Read whole by `skills/class-records.py`
// (`skills/class-records.md`).
//
// Pure: a record in, a number out.

import type { ClassRecord } from './classRecords'

/** A walk grant: the sixteenths of the walk request a pig covers. */
export type WalkGrant = number

/**
 * The classes' own grants, records 0..16 — what a pig walks at in the
 * campaign. A GRUNT carries 13; the COMMANDO and the top of the tree (the
 * HERO, the ACE, the LEGEND) 15; the SNIPER and the SPY 14.
 */
export const CLASS_WALK_GRANT: readonly WalkGrant[] = [
  13, // 0  GRUNT
  13, // 1  GUNNER
  13, // 2  BOMBARDIER
  13, // 3  PYROTECH
  15, // 4  COMMANDO
  13, // 5  SAPPER
  13, // 6  ENGINEER
  13, // 7  SABOTEUR
  13, // 8  SCOUT
  14, // 9  SNIPER
  14, // 10 SPY
  13, // 11 ORDERLY
  13, // 12 MEDIC
  13, // 13 SURGEON
  15, // 14 HERO
  15, // 15 ACE
  15 // 16 LEGEND
]

/**
 * The FAMILY records' grants, 17..22 — what every pig walks at in a game of
 * more than one player, whatever its rank inside the family.
 */
export const FAMILY_WALK_GRANT: ReadonlyMap<ClassRecord, WalkGrant> = new Map<ClassRecord, WalkGrant>([
  [17, 13], // the GRUNT
  [18, 13], // the gunners, 1..3
  [19, 14], // the engineers, 5..7
  [20, 14], // the spies, 8..10
  [21, 15], // the medics, 11..13
  [22, 15] // the commando and the heroes, 4 and 14 up
])

/** A grunt's grant — record 0's thirteen. */
export const GRUNT_WALK_GRANT = CLASS_WALK_GRANT[0]

/** The grant of a pig built from this record — the exe's `[pig+0x3BC]`. A
 * record off the end of the table is a grunt, the fallback its health takes
 * (lib/game/health.ts, `maxHealthFor`). */
export const walkGrantFor = (record: ClassRecord): WalkGrant =>
  CLASS_WALK_GRANT[record] ?? FAMILY_WALK_GRANT.get(record) ?? GRUNT_WALK_GRANT
