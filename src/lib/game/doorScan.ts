// THE DOOR SCAN — which building or vehicle a pig standing where it stands may get
// into.
//
// `[exe]` `objects/door-scan.md`: the pig's own update runs it every frame, once
// over the buildings (0x46C8F0) and once over the vehicles (0x46C680), and the two
// are the same routine but for which list they walk. A mount is a candidate when
//
// - it is nearer than 1024, centre to centre, height included (0x46C90B, 0x46CA3A);
// - it is not full (0x46CA50);
// - nobody is in it, or the first pig in it is of the scanning pig's own side
//   (0x43F910 against `[pig+0x194]`, 0x46CA6B);
// - the two centres are less than 256 apart on BOTH flat axes (0x46CA7F, 0x46CAA8),
//   or else the pig faces it within 45° (0x46CB09).
//
// Of the candidates the nearest wins (0x46CB10). The 256 is not slack round a
// footprint: both numbers it differences are positions, the mount's own and the
// pig's, and the scan never reads a box.
//
// Pure, game space (Y-down) like the rest of lib/game.

import { turnBetween } from './melee'
import type { Point } from './pose'

/** Nothing further than this is taken: the scan's nearest-so-far starts here
 * (0x46C90B). */
export const SCAN_RANGE = 0x400

/** …and nothing nearer than this on both flat axes needs facing (0x46CA90,
 * 0x46CAA8). */
export const NEAR_SQUARE = 0x100

/** How far off the pig's facing a mount outside that square may stand: |diff| <
 * 0x200 of 4096 (0x46CB09), 45° either way. */
export const DOOR_ARC = (0x200 / 4096) * 2 * Math.PI

/**
 * How far apart two points are, the way the scan measures it: each coordinate
 * truncated to a whole unit first (0x4AE390 into a word, 0x46C936..0x46C985), then
 * the straight line through all three, truncated (0x44E850).
 */
export function scanDistance(from: Point, to: Point): number {
  const dx = Math.trunc(to.x) - Math.trunc(from.x)
  const dy = Math.trunc(to.y) - Math.trunc(from.y)
  const dz = Math.trunc(to.z) - Math.trunc(from.z)
  return Math.trunc(Math.sqrt(dx * dx + dy * dy + dz * dz))
}

/**
 * Whether a pig at `from`, facing `heading`, has a mount whose centre is `to`
 * within its reach: inside the 256 square, or within 45° of where it faces.
 *
 * The bearing is the exe's `atan2(dz, dx)` from the pig to the mount (0x44E8E0),
 * read in this engine's convention, where forward is `(sin h, cos h)` — the same
 * cone the healing hands use (lib/game/healing.ts).
 */
export function inReach(from: Point, heading: number, to: Point): boolean {
  const dx = Math.trunc(to.x) - Math.trunc(from.x)
  const dz = Math.trunc(to.z) - Math.trunc(from.z)
  if (Math.abs(dx) < NEAR_SQUARE && Math.abs(dz) < NEAR_SQUARE) return true
  return Math.abs(turnBetween(Math.atan2(dx, dz), heading)) < DOOR_ARC
}
