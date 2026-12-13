// THE COMPUTER'S WALK, AS AN ORDER — the walk 0x444920's own search to the
// point its record names, and the order the hands carry the walk out by
// (`ai/walk.md` § The walk: 0x444920, step 3).
//
// Every arm that walks hands the walk a point and a radius: the shot's walk
// (lib/game/shotWalk.ts), a blow (lib/game/blowWalk.ts), a crate
// (lib/game/crateWalk.ts), a building or a vehicle (lib/game/boardArm.ts), whose
// walk also watches for the mount's door. The walk searches once, `0x44A170(x, z,
// [ai+0x108], 4, 1)`, and with no path answers −2; with one it steps the pig
// along it (lib/game/computerWalk.ts, carried by lib/game/actuator.ts).
//
// Pure: the brain's world in, an order or nothing out.

import type { AiWorld } from './ai'
import type { DoorWatch, WalkPathOrder } from './orders'
import type { WalkPoint } from './computerWalk'
import type { SearchKeep } from './pathSearch'
import { GRID_OFFSET } from './searchGrid'
import { found } from './thirdOfTheWay'

/**
 * **The walk to `point`, as an order** — the search of 0x444A00..0x444A14,
 * four nodes and the nearest point allowed, `keep` the pig or the mount the
 * search leaves unringed (`[ai+0x108]`, `ai/path-search.md` § The other pigs). Null
 * when it finds no path: the walk answers −2 (0x444A24..0x444A3A).
 */
export function walkOrder(
  world: AiWorld,
  point: WalkPoint,
  radius: number,
  keep: SearchKeep,
  door: DoorWatch | null
): WalkPathOrder | null {
  const path = found(world.pathObject().find(point, 4, true, keep))
  if (path === null) return null
  return {
    kind: 'walkPath',
    points: path.waypoints.map((one) => ({ x: one.x - GRID_OFFSET, z: one.z - GRID_OFFSET })),
    radius,
    step: world.acting.walkStep,
    door,
    frames: null
  }
}
