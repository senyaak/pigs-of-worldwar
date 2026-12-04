// THE COMPUTER'S WALK TO SHOOT — whether a pig that means to shoot walks
// first, where to, and the walk that takes it there (`ai/walk.md` § The
// shot's walk: 0x445820 and 0x447A50, § The choosers).
//
// A pig walks to shoot only from outside a building, once a plan, and never
// as a GUNNER, BOMBARDIER or PYROTECH on foot in a game of one player. Within
// 4096 of its target a lobbed shot takes the lob's spot 0x447FD0
// (lib/game/lobSpot.ts) and any other is fired from where the pig stands;
// farther, the advance 0x447DC0 picks a point about a third of the way along
// its path to the target. The walk 0x444920 takes it there with radius 1. The
// pig then turns to face the target and fires — from wherever the walk ended,
// whether it arrived, stalled, or found no path at all.
//
// The order the exe tries its choosers in — the line of its last shot first,
// the map script's spot (lib/game/fallbackSpot.ts), and beyond 4096 the high
// ground (lib/game/highGround.ts) on the class table's turn — is not here
// (senyaak/pigs-of-worldwar#437).
//
// Pure: the brain's world in, an order or nothing out.

import type { AiWorld, Seen } from './ai'
import type { Order } from './orders'
import type { PathObject } from './pathSearch'
import { GRID_OFFSET } from './searchGrid'
import { exeDistance } from './targetPick'
import { found, thirdOfTheWay } from './thirdOfTheWay'
import { isLobbed, lobSpot } from './lobSpot'

/** Within this of its target a shot that is not lobbed is fired from where
 * the pig stands, and a lobbed one takes the lob's spot (0x1000, the test
 * 0x447C02..0x447C0B; the advance's own 0x447E76). */
export const SHOT_RANGE = 0x1000

/** The walk's radius for a walk to shoot (0x447D0D..0x447D41). */
export const SHOT_RADIUS = 1

/** The ranks of the heavy-weapons family: GUNNER, BOMBARDIER, PYROTECH
 * (`[pig+0x19C]` 1..3, 0x44586F..0x4458A7). */
const HEAVY = new Set([1, 2, 3])

/**
 * **Whether this shot may walk first** — 0x445B53..0x445B70: not from inside
 * a building, and not by the heavy-weapons family on foot in a game of one
 * player (`[0x5206F0]` = 1: the campaign and a one-player skirmish).
 */
export function walksToShoot(world: AiWorld): boolean {
  const me = world.acting
  if (me.inside !== null && me.inside.mount === 'building') return false
  return !(HEAVY.has(me.rank) && me.inside === null && world.players === 1)
}

/** 0x4A8800 from the acting pig to its target (lib/game/targetPick.ts,
 * `exeDistance`). */
export const distanceTo = (world: AiWorld, target: Seen): number => exeDistance(world.acting, target)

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
  const goal = { x: Math.trunc(target.x), z: Math.trunc(target.z) }
  const pig = { x: Math.trunc(from.x), z: Math.trunc(from.z) }
  return thirdOfTheWay(paths, pig, goal, target.id ?? null)
}

/**
 * **Where the walk to shoot ends**, of the choosers built: within 4096 of the
 * target (0x447C02..0x447C0B) a lobbed skill's spot, 0x447FD0 (0x447C0D..
 * 0x447C22), and any other skill nothing (0x447CFF); farther, the advance.
 */
export function shotPoint(world: AiWorld, target: Seen, skill: number): { x: number; z: number } | null {
  if (distanceTo(world, target) >= SHOT_RANGE) return advancePoint(world.pathObject(), world.acting, target)
  if (!isLobbed(skill)) return null
  const me = world.acting
  const inVehicle = me.inside !== null && me.inside.mount === 'vehicle'
  return lobSpot(world.pathObject(), world.cells(), me, target, skill, inVehicle, world.roll)
}

/**
 * **The walk to shoot, as an order**: the chosen point, and the walk's own
 * search to it (0x444A00..0x444A14: `0x44A170(x, z, [ai+0x108], 4, 1)`).
 * Null when nothing is chosen (0x447D07: "arrived") or that search finds no
 * path — the walk answers −2 — and the shot is fired from where the pig
 * stands (0x447D48..0x447D81).
 */
export function shotWalk(world: AiWorld, target: Seen, skill: number): Order | null {
  const point = shotPoint(world, target, skill)
  if (point === null) return null
  const path = found(world.pathObject().find(point, 4, true, target.id ?? null))
  if (path === null) return null
  return {
    kind: 'walkPath',
    points: path.waypoints.map((one) => ({ x: one.x - GRID_OFFSET, z: one.z - GRID_OFFSET })),
    radius: SHOT_RADIUS,
    step: world.acting.walkStep
  }
}
