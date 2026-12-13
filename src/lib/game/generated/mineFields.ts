// The mine fields' draws: where each field is and what shape it takes.
//
// `[exe]` `objects/gen-objects.md` § The mines: initMap's step 0x4531F0
// (0x45395E) runs between joining and the interior, and draws from the same
// stream, so the interior and everything after it follow from these draws.
// For each of `[0x520764]` fields: r = `rand % 10 + 5`, column `rand % 32 + 16`,
// row `rand % 32 + 16` (0x45322B..0x453267); the field 0x452EF0 draws
// d = `rand % 100` (0x452EF7) and then, for a broken ring (d 11..90), four gap
// angles `rand & 0xFFF` (0x45307D); for a line (d 0..10), `rand & 1`
// (0x453139) and four gap starts `rand % 48 + 8` (0x45316B, 0x4531B8); a disc
// (d 91..99) draws nothing more.
//
// Which tiles each field covers, and the mine bit and texture the tile pass
// gives them, are the mines' own subject (#544); this module only draws the
// fields, so that the stream the ground goes on with is the exe's.
//
// Pure: the stream in, the fields out.

import type { CrtRand } from './crtRand'

export enum FieldShape {
  /** d 91..99: a filled disc of radius r/2. */
  Disc = 'disc',
  /** d 11..90: a ring of radius r with four gaps. */
  Ring = 'ring',
  /** d 0..10: a line right across the map with four gaps of four tiles. */
  Line = 'line'
}

/** One field as 0x4531F0 and 0x452EF0 draw it. */
export interface MineField {
  col: number
  row: number
  /** r, 5..14. */
  radius: number
  shape: FieldShape
  /** A line along a row (`rand & 1` clear, 0x45314E) or a column; false for the other shapes. */
  alongRow: boolean
  /** The ring's four gap angles (of 4096), or the line's four gap starts; empty for a disc. */
  gaps: number[]
}

/** 0x452EF0's own draws for one field at (col, row) of radius r. */
function drawField(rand: CrtRand, col: number, row: number, radius: number): MineField {
  const d = rand.below(100)
  if (d > 90) return { col, row, radius, shape: FieldShape.Disc, alongRow: false, gaps: [] }
  if (d > 10) {
    const gaps = [0, 1, 2, 3].map(() => rand.next() & 0xfff)
    return { col, row, radius, shape: FieldShape.Ring, alongRow: false, gaps }
  }
  const alongRow = (rand.next() & 1) === 0
  const gaps = [0, 1, 2, 3].map(() => rand.below(48) + 8)
  return { col, row, radius, shape: FieldShape.Line, alongRow, gaps }
}

/**
 * 0x4531F0's draws: `count` fields. A mirrored level's second field
 * (0x453271..0x45328E) is not drawn: a code never sets MIRRORED.
 */
export function drawMineFields(rand: CrtRand, count: number): MineField[] {
  const fields: MineField[] = []
  for (let k = 0; k < count; k++) {
    const radius = rand.below(10) + 5
    const col = rand.below(32) + 16
    const row = rand.below(32) + 16
    fields.push(drawField(rand, col, row, radius))
  }
  return fields
}
