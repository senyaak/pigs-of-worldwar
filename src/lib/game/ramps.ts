// THE TILTED PIECES — the ramps, the steps and three roofs: turned out of the
// way their art is authored, the art and the box together. And the size of that
// box: the plank (`plankOf`).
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
// 3×3 (0x45E110 copies `[body+0x20]` whole), so the art and the box lie the
// same way. Every
// other piece of field 11 = 1 — `BRIDGE_S`, `D_BRID` — stands as authored
// (0x4AA9AA..0x4AA9FD).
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

/** How thick a tilted piece's box is, through the slope: 16.0 (0x4AAF15). */
export const PLANK_THICKNESS = 16

/**
 * **The size of a tilted piece's box, along its own axes once turned**: a plank
 * through the slope's plane (0x4AAED8..0x4AAF3E, `Shape::Resize` 0x405650;
 * objects/ramps.md § The tilted piece's box). It has the art's angle and lies
 * where the art lies.
 *
 * **Its two sides are EXCHANGED, and that is the exe's**: the piece's width
 * (field 8) runs along the slope, its x, and the slope's own length — the rise
 * and the run together, whole — runs across it, its z. A `BRID2_S`, 512 wide and
 * 724 along its slope, has a box 512 along the slope and 724 across it: it covers
 * the middle of the slope and sticks out 106 past each side. A defect of the exe,
 * built as it is (docs/facts/exe-fixes.md).
 */
export function plankOf(object: Pick<MapObject, 'box'>): MapObject['box'] {
  const { x: run, y: rise, z: width } = object.box
  return { x: width, y: PLANK_THICKNESS, z: Math.trunc(Math.hypot(rise, run)) }
}
