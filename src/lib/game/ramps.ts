// THE TILTED PIECES — the ramps, the steps and three roofs: drawn turned out of
// the way their art is authored, and met as a thin turned box.
//
// `[exe]` objects/ramps.md, objects/pog-format.md § Field 11. Every record
// that is not a pig reaches `Object::MakeCollider` with its field 11 and its
// box (0x4A6226..0x4A6245). Field 11 = 1 takes the arm at 0x4AA99A, which
// tests the piece's KIND — its name-table index less 0x1C, kept at
// `[obj+0x84]` by the breakable constructor (0x48D070) — not its name:
// kind 9 or kind 110 and up (0x4AA9A0..0x4AA9A8) goes to 0x4AAD65, which
//
// - turns the body's own 3×3 about the piece's own z by the angle of its box,
//   the box's rise over its run, in whole 4096ths of a turn (0x4AAD82,
//   0x4AAD8D), composed inside the yaw the constructor was handed (0x4AAE86);
// - and resizes its box into a PLANK through the piece's centre: 16 thick,
//   with the record's WIDTH along the turned x and the slope's length across
//   it (0x4AAED8..0x4AAF3E) — length and width exchanged, a defect of the exe
//   (docs/facts/exe-fixes.md).
//
// The draw takes the same 3×3 (0x45E110 copies `[body+0x20]` whole), so the
// art lies the way the box does. Every other piece of field 11 = 1 —
// `BRIDGE_S`, `D_BRID` — keeps the record's own box, upright (0x4AA9AA..0x4AA9FD).
//
// Over the 61 shipped maps 94 records carry field 11 = 1, of nine models, and
// seven of those are of the tilted kinds (objects/ramp-tilt.py, the table in
// objects/ramps.md § Which pieces, and how far). The remake has no name table
// for the kind, so the seven are named below.
//
// Pure: a record in, its turn and its plank out.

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

/** The plank's thickness, the 16 0x4AAF3E hands the box's y (objects/ramps.md
 * § The tilted piece's box). */
export const PLANK_THICKNESS = 16

/** Whether the record is a piece the exe tilts: field 11 = 1 and one of the
 * tilted kinds (0x4AA99A..0x4AA9A8). */
export const isTilted = (object: Pick<MapObject, 'name' | 'shape'>): boolean =>
  object.shape === SHAPE_PIECE && TILTED_KINDS.has(object.name.toUpperCase())

/**
 * The turn a tilted piece is drawn and met with, in 4096ths of a turn, about
 * its own z inside the yaw, lifting its own +x: `atan2(field 9, field 10)`
 * truncated to whole 4096ths (0x4AAD65..0x4AAD8D). 512 (45°) on the ramps and
 * steps, 302 (26.54°) on the roofs. Zero for a piece that is not tilted.
 */
export function tiltUnits(object: Pick<MapObject, 'name' | 'shape' | 'box'>): number {
  if (!isTilted(object)) return 0
  return Math.trunc(Math.atan2(object.box.y, object.box.x) * UNITS_PER_RADIAN)
}

/** …the same turn in radians, positive: the art's +x is lifted by it. */
export const tiltRadians = (object: Pick<MapObject, 'name' | 'shape' | 'box'>): number =>
  (tiltUnits(object) / 4096) * 2 * Math.PI

/**
 * **A tilted piece's box**, as 0x4AAF3E resizes it: half-extents along the
 * piece's own x, y and z before the turn. The x takes field 8 — the record's
 * width, `box.z` — and the z the slope's length, `hypot(field 9, field 10)`
 * truncated (objects/ramps.md § The tilted piece's box): on `BRID2_S` a plank
 * 512 along the 724 slope and 724 across its 514 width.
 */
export function plankOf(object: Pick<MapObject, 'box'>): { halfX: number; halfY: number; halfZ: number } {
  return {
    halfX: object.box.z / 2,
    halfY: PLANK_THICKNESS / 2,
    halfZ: Math.trunc(Math.hypot(object.box.y, object.box.x)) / 2
  }
}
