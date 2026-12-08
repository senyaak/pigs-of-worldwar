// AN OBJECT FINISHED THAT MAKES A PICKUP — the supply drop, the medical drop
// and the medal.
//
// `Object::RunScript` (0x4AA170) runs a record's command when the object is
// finished, on the command's own opcode through the 23-entry byte table at
// 0x4AA814. Four of its arms make a pickup out of nothing (`script/notes.md`,
// "Running one" and "Still open"; `skills/crate-makers.md`):
//
// - opcode **1** (0x4AA1BD) and **2** (0x4AA2E0), straight away;
// - opcode **13** (0x4AA4C8) and **14** (0x4AA3FB), behind the head the arms
//   of 13..18 share (0x4AA369): nothing at all while ANOTHER live command waits
//   on the same label — `lib/game/script.ts`'s to answer, since it knows who is
//   still standing.
//
// **2 and 14 make a MEDAL**: model **0x17** (0x4AA357, 0x4AA46E), row 23 of the
// object name table, PROPOINT (`objects/name-table.md`) — the promotion point a
// map places, which hands its finder one medal (`Pig::GiveSkill`'s kind 3,
// 0x4659D2; lib/game/medalTally.ts). The arm hands the constructor `[cmd+3]` ×
// `[cmd+4]` as its skill and amount (0x4AA34C, 0x4AA347), which that kind
// never reads. It goes to the command's tile at the ground's height, as the
// crate does, and the sergeant says section **6**, file 07 (0x4AA4BC) — "I am
// so impressed I am dropping you a medal".
//
// 1 and 13 build the crate the same way. `[cmd+3]` — field 15's high byte — is
// tested against 0xFF (0x4AA1DD, 0x4AA4E8): 0xFF makes model **0x15** with the
// amount `[cmd+4]` and no skill, anything else model **0x14** with `[cmd+3]`
// as its skill and `[cmd+4]` as the count (0x464150's third and fourth
// arguments). 0x14 and 0x15 are rows 20 and 21 of the object name table,
// CRATE1 and CRATE2 (`objects/name-table.md`) — the weapon crate and the
// health crate a map places. Where: the command's own TILE, `tile << 9 −
// 0x3F00` on both axes, at the height `Map::SampleHeight` (0x4A5140) gives
// there. And then the sergeant, one tail for both opcodes (0x4AA5EB):
// section **5** after a health crate, **4** after the other — files 06
// (medical supplies) and 05 (a supply drop).
//
// **The value byte is a CRATE byte, not a skill id**: the loader replaces it
// through 0x4D9DC8 for opcodes 1, 7 and 13 unless it is 0xFF (0x4A624A..0x4A627E),
// the same table a placed crate's contents go through. So the crate made here
// is exactly the record a map would have placed — field 14 = 19, field 15's
// high byte the contents, field 16 the count — and the remake's one crate path
// reads it (lib/game/pickups.ts). The medal's value byte goes through no table
// (0x4A624A tests for 1, 7 and 13 only), and nothing reads it.
//
// Pure: a record in, a pickup record out.

import { FIELD_COUNT, objectFromFields } from '../formats/pog'
import type { MapObject } from '../formats/pog'
import { HEIGHT_SCALE } from './terrain'

/** Field 14 on a record that hands something over (`formats/pog.ts`,
 * CARRIES). */
const CARRIES = 19

/** The two opcodes whose arm makes a crate (0x4AA814: 1 → 0x4AA1BD; 13 →
 * the shared head 0x4AA369, then 0x4AA4C8). */
export const SUPPLY_OPCODE = 1
export const GUARDED_SUPPLY_OPCODE = 13

/** The two opcodes whose arm makes a medal (0x4AA814: 2 → 0x4AA2E0; 14 → the
 * shared head 0x4AA369, then 0x4AA3FB). */
export const MEDAL_OPCODE = 2
export const GUARDED_MEDAL_OPCODE = 14

/** The value byte that means a HEALTH crate (0x4AA1DD, 0x4AA4E8). */
export const HEALTH_BYTE = 0xff

/** The sergeant's sections the tails pass (0x4AA5FB, 0x4AA60D, 0x4AA4BC) — one
 * lower than the file's number (lib/game/sergeant.ts, `sargeFile`). */
export const SARGE_SUPPLY = 4
export const SARGE_MEDICAL = 5
export const SARGE_MEDAL = 6

/** How many lines his remark is drawn from: the tail calls `0x43B850(section,
 * 1, 8, 100, 0)`, and the builder rolls `rand() % (hi − lo + 1) + lo` for any
 * range that is not −1 (0x43B8EE..0x43B902). */
export const SARGE_DROP_LINES = 8

/**
 * The two crates the arm can make, as every shipped map places them.
 *
 * `[measured]` over all 61 POGs (`e2e/002/objective-drop.spec.ts` counts them
 * again): every one of the 411 CRATE1 records is object type 67 with box counts
 * (4, 3, 3) in fields 8..10, and every one of the 129 CRATE2 records type 68
 * with (4, 2, 2). The exe takes the made crate's body off the model (0x464150);
 * the remake takes it off those records, which name the same art.
 */
export const CRATE_RECORDS = {
  supply: { name: 'CRATE1', type: 67, box: [4, 3, 3] },
  medical: { name: 'CRATE2', type: 68, box: [4, 2, 2] }
} as const

/**
 * The medal, as every shipped map places it: `[measured]` over all 61 POGs
 * (`e2e/002/objective-medal.spec.ts` counts them again), every one of the 11
 * PROPOINT records is object type 395 (`PROPOINT_TYPE`, lib/game/obstacles.ts)
 * with box counts (3, 6, 3).
 */
export const MEDAL_RECORD = { name: 'PROPOINT', type: 395, box: [3, 6, 3] } as const

/** The record a made pickup copies: its model, its object type and its box. */
export interface MadeRecord {
  readonly name: MapObject['name']
  readonly type: MapObject['type']
  readonly box: readonly [number, number, number]
}

/**
 * A command's tile back to a world coordinate: `tile << 9 − 0x3F00`
 * (0x4AA1CB..0x4AA1D7), the centre of the 512-unit tile the loader quantised
 * field 25 or 27 into with `(field + 0x4000) >> 9` (0x4A7130). The file's
 * x and z are the world's as they stand (`formats/pog.ts`).
 */
export function tileCentre(field: number): number {
  return ((field + 0x4000) >> 9) * 512 - 0x3f00
}

/** What finishing a record makes, before it has an id or a height. */
export interface ScriptDrop {
  /** The section he speaks (`SARGE_SUPPLY`, `SARGE_MEDICAL` or `SARGE_MEDAL`). */
  section: number
  /** Where it goes, world x and z. */
  x: number
  z: number
  /** The model, CRATE1, CRATE2 or PROPOINT. */
  name: MapObject['name']
  /** The pickup's fields as a map would store them, id and height still 0. */
  fields: Int16Array
}

/** The pickup a record of opcode 1, 2, 13 or 14 makes when it is finished, or
 * null for every other record. The guard of 13 and 14 is the caller's
 * (lib/game/script.ts). */
export function dropOf(object: MapObject): ScriptDrop | null {
  const opcode = object.fields[14]
  const medal = opcode === MEDAL_OPCODE || opcode === GUARDED_MEDAL_OPCODE
  if (!medal && opcode !== SUPPLY_OPCODE && opcode !== GUARDED_SUPPLY_OPCODE) return null
  // `[cmd+3]`, field 15's high byte, and `[cmd+4]`, field 16's LOW byte
  // (0x4A7130 is handed `lo16`).
  const value = (object.fields[15] >> 8) & 0xff
  const amount = object.fields[16] & 0xff
  const x = tileCentre(object.fields[25])
  const z = tileCentre(object.fields[27])
  if (medal) {
    const fields = crateFields(MEDAL_RECORD, x, z, value, amount)
    return { section: SARGE_MEDAL, x, z, name: MEDAL_RECORD.name, fields }
  }
  const medical = value === HEALTH_BYTE
  const crate = medical ? CRATE_RECORDS.medical : CRATE_RECORDS.supply
  const fields = crateFields(crate, x, z, value, amount)
  return { section: medical ? SARGE_MEDICAL : SARGE_SUPPLY, x, z, name: crate.name, fields }
}

/**
 * A pickup made in the battle, as a map would store its record: CRATE1,
 * CRATE2 or PROPOINT at world `x`, `z`, carrying crate byte `value` ×
 * `amount`, id and height still 0. The script's drop above makes one; so does
 * the skip-turn ladder (lib/game/skipLadder.ts), whose crate is the same model
 * 0x14.
 */
export function crateFields(
  crate: MadeRecord,
  x: number,
  z: number,
  value: number,
  amount: number
): Int16Array {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = x
  fields[2] = z
  fields[7] = crate.type
  ;[fields[8], fields[9], fields[10]] = crate.box
  fields[14] = CARRIES
  // High byte the contents, low byte the wait label — none: a made crate
  // waits on nothing and signals nothing.
  fields[15] = value << 8
  fields[16] = amount
  return fields
}

/**
 * The made crate as a record, standing on `ground` (game space, Y-down).
 *
 * The exe hands the constructor the height `Map::SampleHeight` gives at the
 * tile (0x4AA219), and the body settles from there. The remake's records are
 * stood by their box: a POG y is the CENTRE of the record's own box, with the
 * box's bottom on the terrain — `[measured]` over 5456 shape-0 records,
 * `objects/placement.md` — so the made crate is put the same way, its box's
 * bottom on the ground.
 */
export function crateRecord(
  drop: Pick<ScriptDrop, 'name' | 'fields'>,
  id: number,
  ground: number
): MapObject {
  const fields = drop.fields.slice()
  fields[3] = id
  const record = objectFromFields(drop.name, fields)
  // Centre = ground − half the box (Y-down), and the stored y is an elevation
  // in the PMG's height space (lib/game/scenery.ts, `restingPlaceOf`).
  fields[1] = Math.round(-(ground - record.box.y / 2) / HEIGHT_SCALE)
  return objectFromFields(drop.name, fields)
}
