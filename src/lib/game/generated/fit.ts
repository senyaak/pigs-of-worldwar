// A tile's piece and turn fitted to its four neighbours.
//
// `[exe]` `terrain/gen-codes.md` § The pieces' edges (0x450E70, read whole to
// 0x451025) and § Fitting a tile (0x451030, read whole to 0x451255). A code c
// names a terrain t and a piece p; each piece says, for each side and each half
// of it, whether the terrain there is t's own or the one t is joined to; the
// fitting tries the pieces of one terrain under every turn and keeps the one
// whose sides disagree least with its neighbours'.
//
// Pure: the work buffer and the stream in, a code and a turn out.

import type { CrtRand } from './crtRand'
import { Code } from './work'
import type { GenWork } from './work'

/**
 * Each piece's sides 0..3, halves 0 and 1: 1 the own terrain, 0 the joined one
 * (the table 0x450EC2..0x450FCF). Piece 6 is all joined; 7..9 are never made.
 */
const PIECES: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 0], [0, 0], [0, 0], [0, 0]],
  [[1, 1], [1, 1], [1, 1], [1, 1]],
  [[1, 1], [1, 1], [0, 0], [0, 0]],
  [[0, 0], [1, 1], [1, 0], [0, 0]],
  [[0, 1], [1, 1], [1, 0], [0, 0]],
  [[0, 1], [1, 1], [1, 1], [0, 0]],
  [[0, 0], [0, 0], [0, 0], [0, 0]]
]

/** The sides as the fitting numbers its neighbours (0x45103A..0x451061): row − 1, column + 1, row + 1, column − 1. */
const SIDES: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0]
]

/**
 * 0x450E70: the terrain along one half of one side of a tile. Below 10 the
 * terrain is 1 joined to 0; from 10 it is `c / 10 + 1` joined to `JOINS` of it
 * (0x450E82..0x450EBE). The turn moves the side back by `(turn >> 1) & 3`; an
 * odd turn then mirrors it and swaps the half on sides 0 and 2
 * (0x450FD1..0x45100B).
 */
export function edgeTerrain(joins: readonly number[], code: number, turn: number, side: number, half: number): number {
  const own = code < 10 ? 1 : Math.trunc(code / 10) + 1
  const joined = code < 10 ? 0 : joins[own]
  const piece = code < 10 ? code : code % 10
  let s = (side - ((turn >> 1) & 3)) & 3
  let h = half
  if (turn & 1) {
    s = -s & 3
    if (s === 0 || s === 2) h = 1 - half
  }
  return PIECES[piece][s][h] ? own : joined
}

/** Whether a cell holds a code a fitting looks at: not empty and not waiting to be fitted. */
function holds(code: number): boolean {
  return code !== Code.Empty && code !== Code.ToFit
}

/**
 * 0x451030(col, row, base): the codes base..base + 5, each under the turns
 * 0..7 but base and base + 1 under turn 7 only (0x451120..0x45114E), scored
 * by the half-sides that disagree with the neighbours holding a code. The
 * first try is kept; a later one with fewer errors is kept, and one with as
 * many when `rand % 3` is not 0 (0x4511DC..0x4511FB). Writes the code and the
 * turn (0x451236, 0x451247) and answers the errors.
 */
export function fitTile(work: GenWork, rand: CrtRand, joins: readonly number[], col: number, row: number, base: number): number {
  // The neighbours' halves facing back, side (k − 2) & 3; a mark of 100 or
  // more is read less 100 (0x4510AD..0x4510E1).
  const facing: ([number, number] | null)[] = SIDES.map(([dc, dr], k) => {
    const raw = work.code(col + dc, row + dr)
    if (!holds(raw)) return null
    const code = raw >= 100 ? raw - 100 : raw
    const turn = work.turn(col + dc, row + dr)
    const back = (k - 2) & 3
    return [edgeTerrain(joins, code, turn, back, 1), edgeTerrain(joins, code, turn, back, 0)]
  })
  let best = 100
  let bestCode = 0
  let bestTurn = 0
  for (let code = base; code < base + 6; code++) {
    for (let turn = code === base || code === base + 1 ? 7 : 0; turn < 8; turn++) {
      let errors = 0
      for (let k = 0; k < 4; k++) {
        const theirs = facing[k]
        if (theirs === null) continue
        if (edgeTerrain(joins, code, turn, k, 0) !== theirs[0]) errors++
        if (edgeTerrain(joins, code, turn, k, 1) !== theirs[1]) errors++
      }
      if (errors < best || (errors === best && rand.below(3) !== 0)) {
        best = errors
        bestCode = code
        bestTurn = turn
      }
    }
  }
  work.setCode(col, row, bestCode)
  work.setTurn(col, row, bestTurn)
  return best
}
