// THE TILTED PIECES — the ramps, the steps and three roofs: drawn turned out of
// the way their art is authored. And which pieces a pig walks on, which is
// still the remake's stand-in (`isWalkway`, at the end).
//
// `[exe]` objects/ramps.md, objects/pog-format.md § Field 11. Every record
// that is not a pig reaches `Object::MakeCollider` with its field 11 and its
// box (0x4A6226..0x4A6245). Field 11 = 1 takes the arm at 0x4AA99A, which
// tests the piece's KIND — its name-table index less 0x1C, kept at
// `[obj+0x84]` by the breakable constructor (0x48D070) — not its name: kind 9
// or kind 110 and up (0x4AA9A0..0x4AA9A8) goes to 0x4AAD65, which turns the
// body's own 3×3 about the piece's own z by the angle of its box, the box's
// rise over its run, in whole 4096ths of a turn (0x4AAD82, 0x4AAD8D), composed
// inside the yaw the constructor was handed (0x4AAE86). The draw takes the same
// 3×3 (0x45E110 copies `[body+0x20]` whole), so the art lies that way. Every
// other piece of field 11 = 1 — `BRIDGE_S`, `D_BRID` — stands as authored
// (0x4AA9AA..0x4AA9FD).
//
// Over the 61 shipped maps 94 records carry field 11 = 1, of nine models, and
// seven of those are of the tilted kinds (objects/ramp-tilt.py, the table in
// objects/ramps.md § Which pieces, and how far). The remake has no name table
// for the kind, so the seven are named below.
//
// Pure: a record in, its turn out.

import { SHAPE_PIECE } from '../formats/pog'
import type { MapObject } from '../formats/pog'

/**
 * The models of the tilted kinds, by the name a record pairs them with — the
 * kind test of 0x4AA9A0..0x4AA9A8 over the nine models that carry field 11 = 1
 * on the shipped maps (objects/ramps.md § Which pieces, and how far).
 */
const TILTED_KINDS = new Set([
  'BRID2_S', // index 37, kind 9 — CAMP, ISLAND, LAKE, OASIS
  'STS_ST01', // index 186, kind 158 — RIDGE
  'M1S_ST01', // index 254, kind 226 — DEMO2, ICEFLOW, SEPIA1
  'BRR02PPP', // index 215, kind 187 — RUMBLE
  'STR06PPP', // index 185, kind 157 — MASHED, a roof
  'SNR05PPP', // index 288, kind 260 — DEMO2, ICEFLOW, a roof
  'W1R06PPP' // index 358, kind 330 — BAY, a roof
])

/** 4096ths of a turn per radian as the exe truncates them: `[0x4BD790]`
 * (0x4AAD8D, objects/ramps.md). */
const UNITS_PER_RADIAN = 651.94

/** A whole turn in the units the tilt is counted in. */
const TURN = 4096

/** Whether the record is a piece the exe tilts: field 11 = 1 and one of the
 * tilted kinds (0x4AA99A..0x4AA9A8). */
export const isTilted = (object: Pick<MapObject, 'name' | 'shape'>): boolean =>
  object.shape === SHAPE_PIECE && TILTED_KINDS.has(object.name.toUpperCase())

/**
 * The turn a tilted piece is drawn with, in 4096ths of a turn, about its own z
 * inside the yaw, lifting its own +x: `atan2(field 9, field 10)` truncated to
 * whole 4096ths (0x4AAD65..0x4AAD8D) — 512 (45°) on the ramps and steps, 302
 * (26.54°) on the roofs. Zero for a piece that is not tilted.
 */
export function tiltUnits(object: Pick<MapObject, 'name' | 'shape' | 'box'>): number {
  if (!isTilted(object)) return 0
  return Math.trunc(Math.atan2(object.box.y, object.box.x) * UNITS_PER_RADIAN)
}

/** …the same turn in radians, positive: the art's +x is lifted by it. */
export const tiltRadians = (object: Pick<MapObject, 'name' | 'shape' | 'box'>): number =>
  (tiltUnits(object) / TURN) * 2 * Math.PI

/**
 * **The pieces a pig can WALK on — the remake's stand-in, not yet the exe's.**
 *
 * `[exe]` objects/ramps.md § The tilted piece's box, § How a pig walks on one:
 * every field-11 = 1 piece is a BOX body in the collision world — the record's
 * own box for `BRIDGE_S` and `D_BRID`, and for the seven tilted pieces a thin
 * plank turned with the art (0x4AAD65..0x4AAF3E). Building that plank is the
 * rest of #393, which waits on the step-up's height (#811): with the step-up
 * at today's 64 the plank's lip at a ramp's foot is a wall.
 *
 * Until then the walk takes the record's own box for six of the nine models —
 * the four 45° pieces with a top that CLIMBS across it (`sloped`,
 * lib/game/obstacles.ts), and `BRIDGE_S` and `D_BRID` flat, the ABUTMENTS at a
 * bridge's ends: their top lands within 4 units of the deck sections beside
 * them (CAMP: 1724 and 1733 against 1728). The three roofs are not walked on.
 */
const WALKWAYS = new Set(['BRID2_S', 'M1S_ST01', 'STS_ST01', 'BRR02PPP', 'BRIDGE_S', 'D_BRID'])

/** Whether this piece is walked on in the remake's stand-in (`WALKWAYS`). */
export const isWalkway = (name: MapObject['name']): boolean => WALKWAYS.has(name.toUpperCase())
