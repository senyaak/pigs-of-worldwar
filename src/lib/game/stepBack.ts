// THE COMPUTER'S STEP BACK — 0x44A9E0, read whole (`ai/executor-arms.md`
// § The arms, the step back, 0x44A9E0..0x44AC10).
//
// Asked once an exe frame by the arm that called it, it answers that frame's
// input word: BACK, or BACK with a turn, or a re-think instead.
//
// - With its second argument 0 (the heal's call, 0x446C2D) the pig's own tile
//   is tested first: water, a wall or a mine there, and the step back
//   re-thinks with kind 2, the blows, instead (0x44A9F5..0x44AACC).
// - Otherwise it looks 0x300 = 768 straight behind the pig, its yaw turned
//   round (0x44AADB..0x44AB16), and answers BACK when that tile is open, or
//   BACK with the turn bit `[ai+0x504]` when it is not (0x44ABFE..0x44AC04).
//
// `[ai+0x504]` is a coin, `rand % 2`, tossed by every reset of a think or a
// re-think: 8 on an odd roll, 4 on an even one (0x444481..0x4444A0).
//
// The re-think and the coin's keeping are the brain's (lib/game/grunt.ts);
// this is the arm's arithmetic. Pure: the map's cells and a place in, an
// answer out. Coordinates are the exe's own whole world units.

import type { MapCells } from './mapCells'
import { isOpen, tileOf } from './mapCells'
import { yawOfHeading } from './targeting'
import { along } from './targetView'

/** How far behind the pig the step back looks: 0x300 (0x44AB11). */
export const BEHIND = 0x300

/** The half turn that turns the yaw round: `+ 0xFFFFF800`, masked
 * (0x44AAFA..0x44AB0A). */
const HALF_TURN = 0x800

/** The input word's turn bits (`ai/executor-arms.md` § The arms: 4 and 8 the
 * turns): the handler turns LEFT on bit 4 and RIGHT on bit 8
 * (`ai/fire.md`, 0x492BEF..0x492C8D; lib/game/stick.ts, `PadBit`). */
export enum TurnBit {
  Left = 4,
  Right = 8
}

/**
 * **The coin `[ai+0x504]`**: `rand % 2` off a roll in [0, 1], 8 when it is
 * not 0 and 4 when it is (0x444481..0x4444A0). A roll of exactly 1 stays in
 * range.
 */
export const turnCoin = (roll: number): TurnBit =>
  Math.min(1, Math.floor(roll * 2)) !== 0 ? TurnBit.Right : TurnBit.Left

/** What the step back answers this frame. */
export type StepBackAnswer =
  /** The re-think with 2 (0x44AAC7..0x44AACC): the pig's own tile is water,
   * a wall or a mine. */
  | { kind: 'rethink' }
  /** BACK, 2, with the turn bit or with none (0x44AB80, 0x44AC04). */
  | { kind: 'back'; turn: TurnBit | null }

/** The pig as the step back reads it: its place and its facing. */
export interface Backer {
  x: number
  z: number
  /** The engine's heading, radians (lib/game/targeting.ts, `yawOfHeading`). */
  heading: number
}

/**
 * **0x44A9E0(record, `testsOwnTile` ? 0 : 1)**: one frame of the step back.
 * `coin` answers `[ai+0x504]` as the last reset left it; it is asked only
 * when the tile behind is shut.
 */
export function stepBack(cells: MapCells, pig: Backer, testsOwnTile: boolean, coin: () => TurnBit): StepBackAnswer {
  const x = Math.trunc(pig.x)
  const z = Math.trunc(pig.z)
  // The pig's own tile, its place made whole (0x44A9F5..0x44AABF).
  if (testsOwnTile && !isOpen(cells.flags(tileOf(x), tileOf(z)))) return { kind: 'rethink' }
  // 768 along the yaw turned round, each axis truncated (0x44E620 at 0x44AB16).
  const behind = along(BEHIND, (yawOfHeading(pig.heading) - HALF_TURN) & 0xfff)
  const open = isOpen(cells.flags(tileOf(x + behind.x), tileOf(z + behind.z)))
  return { kind: 'back', turn: open ? null : coin() }
}
