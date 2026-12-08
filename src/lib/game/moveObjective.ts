// MOVE TO OBJECTIVE — a record's command that runs when its object ARRIVES on
// a tile, rather than when it is finished: the drop point's crate and the
// medal for getting there.
//
// `Object::RunScript` (0x4AA170) does nothing for opcodes 7, 8 and 9. They are
// run by 0x4A7730, the routine that re-files a moving object in the map, which
// the world step calls on the frame an object's body enters another tile
// (0x4A8A4E..0x4A8AD8; `script/move-to-objective.md`). It runs the command
// only when all three hold:
//
// - the object is ON the command's own tile, `(ftol(v) + 0x4000) >> 9` of its
//   x and z against `[cmd+8]`, `[cmd+0xC]` (0x4A77D2..0x4A781D);
// - it is DOWN: the bottom of its box less than 32 over the ground under its
//   centre (`ftol(y) < g + half-height + 0x20`, 0x4A78B4);
// - a pig is the pig WHOSE TURN IT IS (0x4A78BC..0x4A78D9).
//
// Then the opcode picks (0x4A78F4..0x4A7903):
//
// - **7** makes a crate at the object's OWN spot — not the tile's centre — at
//   the ground's height there: model 0x15, the health crate, when `[cmd+3]` is
//   0xFF, holding `[cmd+4]`; else 0x14 holding `[cmd+3]` × `[cmd+4]`
//   (0x4A7B6D, 0x4A7C55). The sergeant says section **5** after the health
//   crate and **8** after the other (0x4A7C95..0x4A7CA5): files 06 and 09 —
//   "here are some toys", the drop point reached.
// - **8** makes a medal, model 0x17, the same way (0x4A7A0D), and he says
//   section **9** (0x4A7A53): file 10, the medal for doing it in time. Nothing
//   in the arm looks at a clock.
// - **9** makes nothing.
//
// Every arm spends the command (0x4A7CD3); a failed gate leaves it. Each of the
// shipped carriers is a spawn marker of the player's own side, and the loader
// hangs a marker's command on the pig it builds — so each pig carries its own,
// and every pig that gets there earns its own crate or medal
// (`e2e/002/objective-arrival.spec.ts` pins the list).
//
// `[cmd+3]` is field 15's high byte and, for opcode 7, a CRATE byte the loader
// has already remapped through 0x4D9DC8 (0x4A625F, 0x4A627E) — the remake's
// crate path reads it the same way as a placed crate's (lib/game/scriptDrop.ts,
// `crateFields`). `[cmd+4]` is field 16's low byte.
//
// Pure: a record in, a verdict out. WHEN a pig enters a tile is the battle's
// (lib/game/battle/objectives.ts); the command's state is the script's
// (lib/game/script.ts).

import type { MapObject } from '../formats/pog'
import { CRATE_RECORDS, HEALTH_BYTE, MEDAL_RECORD, SARGE_MEDICAL, crateFields } from './scriptDrop'
import type { ScriptDrop } from './scriptDrop'
import { fromExeY } from './terrain'

/** The three opcodes 0x4A7730 runs (0x4A779E..0x4A77AC: above 6, below 10).
 * The arm 10 would reach (0x4A7909) is behind that gate and never runs. */
export const ARRIVAL_SUPPLY_OPCODE = 7
export const ARRIVAL_MEDAL_OPCODE = 8
export const ARRIVAL_NOTHING_OPCODE = 9

/** The sergeant's section after a supply crate at the drop point (0x4A7C9D):
 * file 09, "here are some toys". */
export const SARGE_DROP_POINT = 8

/** …and after the medal (0x4A7A51): file 10, "a big fat medal". */
export const SARGE_IN_TIME = 9

/** How far over the ground the bottom of the body may be, in the exe's units
 * (`add 0x20`, 0x4A78A8). */
export const ARRIVAL_CLEARANCE = 0x20

/** A move-to-objective command, as 0x4A7130 built it. */
export interface MoveObjective {
  /** 7, 8 or 9. */
  opcode: number
  /** `[cmd+3]`, field 15's high byte. */
  value: number
  /** `[cmd+4]`, field 16's low byte. */
  amount: number
  /** `[cmd+8]`, `[cmd+0xC]`: the tile of fields 25 and 27. */
  tx: number
  tz: number
}

/** The tile a world coordinate is in: `(v + 0x4000) >> 9` (0x4A7130 for the
 * command's, 0x4A77D7..0x4A77E3 for the object's own, its float through
 * `ftol`). */
export const tileOf = (v: number): number => (Math.trunc(v) + 0x4000) >> 9

/** The move-to-objective command a record carries, or null. */
export function objectiveOf(record: MapObject): MoveObjective | null {
  const opcode = record.fields[14]
  if (opcode < ARRIVAL_SUPPLY_OPCODE || opcode > ARRIVAL_NOTHING_OPCODE) return null
  return {
    opcode,
    value: (record.fields[15] >> 8) & 0xff,
    amount: record.fields[16] & 0xff,
    tx: tileOf(record.fields[25]),
    tz: tileOf(record.fields[27])
  }
}

/** Whether a body at x, z stands on the command's tile (0x4A77E8, 0x4A781D). */
export const onObjective = (objective: MoveObjective, x: number, z: number): boolean =>
  tileOf(x) === objective.tx && tileOf(z) === objective.tz

/**
 * Whether a pig whose soles are at `soles` is down on `ground` — game space,
 * Y-down, so a pig over the ground has the smaller y. The exe asks it of the
 * body's centre against the ground plus the box's half-height plus 32
 * (0x4A7823..0x4A78B4), which for a box standing on its bottom face is the
 * bottom less than 32 over the ground.
 */
export const downOn = (soles: number, ground: number): boolean => ground - soles < fromExeY(ARRIVAL_CLEARANCE)

/**
 * What the command makes when its object arrives at x, z: a crate (7) or a
 * medal (8) at that spot, or null (9). `x` and `z` are the body's own,
 * truncated as `ftol` does (0x4A7B26, 0x4A7C0D, 0x4A79C5).
 */
export function arrivalDrop(objective: MoveObjective, x: number, z: number): ScriptDrop | null {
  const at = { x: Math.trunc(x), z: Math.trunc(z) }
  if (objective.opcode === ARRIVAL_MEDAL_OPCODE) {
    const fields = crateFields(MEDAL_RECORD, at.x, at.z, objective.value, objective.amount)
    return { section: SARGE_IN_TIME, ...at, name: MEDAL_RECORD.name, fields }
  }
  if (objective.opcode !== ARRIVAL_SUPPLY_OPCODE) return null
  const medical = objective.value === HEALTH_BYTE
  const crate = medical ? CRATE_RECORDS.medical : CRATE_RECORDS.supply
  const fields = crateFields(crate, at.x, at.z, objective.value, objective.amount)
  return { section: medical ? SARGE_MEDICAL : SARGE_DROP_POINT, ...at, name: crate.name, fields }
}
