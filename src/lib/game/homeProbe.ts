// The way home's test of a tile: the probe `Pig::MakeForShore` runs on each tile a
// ray offers it (0x473007), 0x478B80 (`terrain/boundary.md`, `water/notes.md`,
// `movement/walk-off.md`).
//
// For the test the pig's box is made 256 across, 256 deep and twice its own
// half-height tall (0x472FA6..0x472FFA: 256.0 on x and z, the half-height added to
// itself, handed to 0x405650, which halves each side, 0x4BC08C), and put back after
// (0x473078). The probe puts that box at the tile's centre on the ground there,
// `GetGroundY`, the landscape under the centre plus the half-height, so its bottom
// face lies on that ground (0x478BE0, 0x479860; `movement/collision-box.md` § Where
// the box stands), and sweeps it once where it stands. The spot is accepted when the
// sweep met nothing, or one thing and that the landscape (0x478C4C..0x478C61): a
// prop's box or another pig's box it shares a point with refuses it.
//
// What the sweep can meet is what the map's grid of 2048 has filed in the PIG's own
// cell and the eight around it (`movement/sweep.md` § The candidates, 0x406830,
// 0x40686D..0x4068C2), not the spot's: the probe moves the body, not its filing. A
// prop on a tile further from the pig than that is never met, and the tile is
// accepted under it (`water/notes.md` § Where no ray finds a shore;
// docs/facts/exe-fixes.md).
//
// Pure: boxes in, a verdict out. Game space, Y-down.

import { filedIn, filedRound } from './filingGrid'
import { PIG_HEIGHT, orientedOf } from './obstacles'
import type { Obstacle, PigBody } from './obstacles'
import { overlap } from './orientedBox'
import type { Oriented } from './orientedBox'
import { pigBoxOn } from './pigBox'

/** The probe's box across and deep: 256.0 on both (`0x43800000`, 0x472FA6 and
 * 0x472FDB). */
export const PROBE_ACROSS = 256

/** The probe's box at a spot whose landscape is at `ground`: never turned, as a pig's
 * box is not (`movement/collision-box.md` § A pig's box is not turned), its bottom
 * face on the ground and the pig's own height tall. */
export const probeBox = (x: number, ground: number, z: number): Oriented => ({
  centre: { x, y: ground - PIG_HEIGHT / 2, z },
  axes: [
    { x: 1, y: 0, z: 0 },
    { x: 0, y: 1, z: 0 },
    { x: 0, y: 0, z: 1 }
  ],
  half: [PROBE_ACROSS / 2, PIG_HEIGHT / 2, PROBE_ACROSS / 2]
})

/**
 * Whether the probe accepts a pig at `spot`, whose landscape is at `ground`.
 *
 * `filed` is where the searching pig is filed on the map's grid, `boxes` the map's
 * live objects and `pigs` every other pig's feet. The landscape never refuses.
 */
export function probeAccepts(
  spot: { x: number; z: number },
  ground: number,
  filed: { x: number; z: number },
  boxes: readonly Obstacle[],
  pigs: readonly PigBody[]
): boolean {
  const home = filedIn(filed.x, filed.z)
  // Off the grid the sweep finds nothing at all (0x406B01), and the spot is taken.
  if (home === null) return true
  const probe = probeBox(spot.x, ground, spot.z)
  for (const box of boxes) {
    if (filedRound(home, box.x, box.z) && overlap(probe, orientedOf(box))) return false
  }
  for (const pig of pigs) {
    if (filedRound(home, pig.x, pig.z) && overlap(probe, pigBoxOn(pig))) return false
  }
  return true
}
