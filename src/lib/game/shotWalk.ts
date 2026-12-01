// THE COMPUTER'S WALK TO SHOOT — whether a pig that means to shoot walks
// first, where to, and the walk that takes it there (`ai/walk.md` § The
// shot's walk: 0x445820 and 0x447A50, § The choosers).
//
// A pig walks to shoot only from outside a building, once a plan, and never
// as a GUNNER, BOMBARDIER or PYROTECH on foot in a game of one player. Within
// 4096 of its target it fires from where it stands; farther, the advance
// 0x447DC0 picks a point about a third of the way along its path to the
// target, and the walk 0x444920 takes it there with radius 1. The pig then
// turns to face the target and fires — from wherever the walk ended, whether
// it arrived, stalled, or found no path at all.
//
// Which other point a pig might choose instead — the line of its last shot,
// the map script's spot, the high ground, the lob's spot — is not here
// (senyaak/pigs-of-worldwar#419).
//
// Pure: the brain's world in, an order or nothing out.

import type { AiWorld, Seen } from './ai'
import type { Order } from './orders'
import type { GridPoint, PathFound, PathObject } from './pathSearch'
import { Refused, toWorld } from './pathSearch'
import { GRID_OFFSET } from './searchGrid'

/** Within this of its target a shot that is not lobbed is fired from where
 * the pig stands (0x1000, the test 0x447C02..0x447C0B; the advance's own
 * 0x447E76). */
export const SHOT_RANGE = 0x1000

/** The walk's radius for a walk to shoot (0x447D0D..0x447D41). */
export const SHOT_RADIUS = 1

/** The advance's third: the float at 0x4BC6EC, 0x3EAAAAAB (0x447EF9). */
const THIRD = 0.3333333432674408

/** The ranks of the heavy-weapons family: GUNNER, BOMBARDIER, PYROTECH
 * (`[pig+0x19C]` 1..3, 0x44586F..0x4458A7). */
const HEAVY = new Set([1, 2, 3])

/**
 * **Whether this shot walks first** — 0x445B53..0x445B70 and the range test
 * 0x447C02..0x447C0B: not from inside a building, not by the heavy-weapons
 * family on foot in a game of one player (`[0x5206F0]` = 1: the campaign and
 * a one-player skirmish), and not at a target within 4096.
 */
export function walksToShoot(world: AiWorld, target: Seen): boolean {
  const me = world.acting
  if (me.inside !== null && me.inside.mount === 'building') return false
  if (HEAVY.has(me.rank) && me.inside === null && world.players === 1) return false
  return distanceTo(world, target) >= SHOT_RANGE
}

/**
 * 0x4A8800: the 3-D distance between the two bodies, whole units, held to
 * 16 bits (`ai/walk-choice.md`, its head). The remake's heights are half the
 * exe's (lib/game/terrain.ts, `fromExeY`), so the drop is doubled back.
 */
export const distanceTo = (world: AiWorld, target: Seen): number => {
  const me = world.acting
  const dx = Math.trunc(target.x) - Math.trunc(me.x)
  const dy = 2 * (Math.trunc(target.y) - Math.trunc(me.y))
  const dz = Math.trunc(target.z) - Math.trunc(me.z)
  return Math.trunc(Math.sqrt(dx * dx + dy * dy + dz * dz)) & 0xffff
}

const found = (answer: PathFound | Refused): PathFound | null =>
  answer === Refused.Unreached || answer === Refused.Bounds || !answer.found ? null : answer

/**
 * **The advance: 0x447DC0** (`ai/walk.md` § The choosers). A path to the
 * target itself, (4, 1) then (3, 0), the target never in its own way
 * (0x447EA0). One leg: the point a third of the way from the pig,
 * `target − (target − pig) × 2 × ⅓` (0x447EE8..0x447F35); more: the waypoint
 * ⌊2n/3⌋ counted from the target (0x447F4A..0x447F81); none: the nearest
 * point the search came (0x447F98..0x447FB4). It answers a point in all three.
 */
export function advancePoint(
  paths: PathObject,
  from: { x: number; z: number },
  target: Seen
): { x: number; z: number } {
  const keep = target.id ?? null
  const first = paths.find(target, 4, true, keep)
  const answer = found(first) !== null ? first : paths.find(target, 3, false, keep)
  const path = found(answer)
  if (path === null) {
    const near: GridPoint =
      answer === Refused.Unreached || answer === Refused.Bounds ? paths.start : answer.near
    return toWorld(near)
  }
  if (path.legs === 1) {
    const tx = Math.trunc(target.x)
    const tz = Math.trunc(target.z)
    const px = Math.trunc(from.x)
    const pz = Math.trunc(from.z)
    return {
      x: tx - Math.trunc(2 * (tx - px) * THIRD),
      z: tz - Math.trunc(2 * (tz - pz) * THIRD)
    }
  }
  // The exe's list runs goal first; this one runs start first.
  const fromGoal = Math.trunc((2 * path.legs) / 3)
  return toWorld(path.waypoints[path.legs - fromGoal])
}

/**
 * **The walk to shoot, as an order**: the advance's point, and the walk's own
 * search to it (0x444A00..0x444A14: `0x44A170(x, z, [ai+0x108], 4, 1)`).
 * Null when that search finds no path — the walk answers −2 and the shot is
 * fired from where the pig stands (0x447D48..0x447D81).
 */
export function shotWalk(world: AiWorld, target: Seen): Order | null {
  const paths = world.pathObject()
  const point = advancePoint(paths, world.acting, target)
  const path = found(paths.find(point, 4, true, target.id ?? null))
  if (path === null) return null
  return {
    kind: 'walkPath',
    points: path.waypoints.map((one) => ({ x: one.x - GRID_OFFSET, z: one.z - GRID_OFFSET })),
    radius: SHOT_RADIUS,
    step: world.acting.walkStep
  }
}
