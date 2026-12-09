// THE DEBRIEF TOKEN'S OWN MATRIX — the 3×3 turn the exe writes into the PROPOINT
// object every time it draws one (`[exe]` debrief/token.md § The draw, 0x480BC0).
//
// Pure, with no three.js in it: `three/tokenScene.ts` places the mesh by it and
// lights the normals by it, and a unit spec holds it to the reading.
//
// The library multiplies a ROW vector by it (`_d3d.dll` 0x10011624..0x10011676),
// so each row is where one of the model's axes goes. Its world is x right,
// y UP, z away from the eye.

import type { Direction } from './objectLight'

/** Steps in a whole turn — the exe's cos/sin tables (`[0x51C4F8]`). */
export const TURN_STEPS = 4096

/** The draw turns by the page's angle less a quarter turn (0x480BD8). */
const QUARTER_TURN = 0x400

/** The three rows, the model's x, y and z axes as they land in the world. */
export type Rows = readonly [Direction, Direction, Direction]

/**
 * The matrix for the page's `angle` (steps of TURN_STEPS): a turn about the
 * vertical by θ = (angle − 0x400) & 0xFFF, and y = −1, which stands the PSX
 * model (−Y up) the right way up. No scale (0x480BC0..0x480C7F).
 */
export function tokenRows(angle: number): Rows {
  const theta = (((angle - QUARTER_TURN) & (TURN_STEPS - 1)) / TURN_STEPS) * 2 * Math.PI
  const cos = Math.cos(theta)
  const sin = Math.sin(theta)
  return [
    [cos, 0, sin],
    [0, -1, 0],
    [-sin, 0, cos]
  ]
}

/** `v` times the rows — where a model direction points in the world. */
export function turned(v: Direction, rows: Rows): Direction {
  return [
    v[0] * rows[0][0] + v[1] * rows[1][0] + v[2] * rows[2][0],
    v[0] * rows[0][1] + v[1] * rows[1][1] + v[2] * rows[2][1],
    v[0] * rows[0][2] + v[1] * rows[1][2] + v[2] * rows[2][2]
  ]
}

/**
 * The half turn about the vertical that `afSetObjPos` bakes into the model when
 * the object is built (0x482AFD, angle 0x800; `_d3d.dll` 0x1000D3AE). It turns
 * the VERTICES only: 0x10010D80 walks the model's vertex array and nothing else,
 * so the normals the light reads keep the file's own facing.
 */
export function halfTurned(v: Direction): Direction {
  return [-v[0], v[1], -v[2]]
}
