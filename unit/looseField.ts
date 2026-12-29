// A few breakable records on flat ground and the module that knocks them loose
// (lib/game/wokenPieces.ts), for the specs of it.

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleEvent } from '../src/lib/game/events'
import { setDownGround } from '../src/lib/game/hullSetDown'
import { cellsOf } from '../src/lib/game/mapCells'
import { ObstacleField } from '../src/lib/game/obstacles'
import { pickupModelOf } from '../src/lib/game/pickupModel'
import type { PropBody } from '../src/lib/game/propBody'
import { targetsOf } from '../src/lib/game/targets'
import { createWokenPieces } from '../src/lib/game/wokenPieces'
import type { WokenWorld } from '../src/lib/game/wokenPieces'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain } from './fixture'

/** A wall piece of a building set: it has the heal-back, so it lives past its first
 * update (`objects/breakable-wake.md` § The heal-back). */
export const WALL = 'STW04PPP'

/** A record `up` over flat ground at 0 — its middle, as the map stores it. Field 12 is
 * a pickup's handover and anything else's health (0x4A6179, 0x4A5BA0). */
export const record = (
  id: number,
  x: number,
  up: number,
  z: number,
  more: Partial<MapObject> = {},
  field12 = pickupModelOf(more.name ?? WALL) === null ? 60 : 0
): MapObject => {
  const fields = new Int16Array(31)
  fields[12] = field12
  return {
    id,
    name: WALL,
    type: 0,
    x,
    y: up,
    z,
    // Turned by nothing: a record's yaw is a quarter ahead (lib/game/recordTurn.ts).
    yaw: Math.PI / 2,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 128, y: 128, z: 128 },
    flags: 0,
    contents: null,
    fields,
    ...more
  }
}

/** What the module asks of a battle in which nothing else is going on. */
export const looseWorld = (objects: MapObject[], more: Partial<WokenWorld> = {}): WokenWorld => {
  const query = terrain(() => 0)
  return {
    targets: targetsOf(objects),
    objects,
    obstacles: new ObstacleField(objects),
    ground: {
      height: setDownGround(cellsOf(query)),
      normal: (x: number, z: number) => query.normal(x, z),
      tileType: (x: number, z: number) => query.tileType(x, z)
    },
    present: () => true,
    turned: () => null,
    crates: () => [],
    passing: () => new Set(),
    buildings: () => new Set(),
    pigs: () => [],
    nudgePickups: () => {},
    dropPig: () => {},
    awakeBodies: () => 0,
    rand: () => 0,
    ...more
  }
}

export const looseField = (objects: MapObject[], more: Partial<WokenWorld> = {}) => {
  const heard: BattleEvent[] = []
  const world = looseWorld(objects, more)
  const { targets, obstacles, ground } = world
  const woken = createWokenPieces(world, (event) => void heard.push(event))
  /** `n` whole frames of the exe's. */
  const frames = (n: number): void => {
    for (let i = 0; i < n; i++) woken.update(FRAME_SECONDS)
  }
  const wake = (id: number): PropBody => {
    const body = woken.wake(id)
    if (body === null) throw new Error(`the piece ${id} did not wake`)
    return body
  }
  const target = (id: number) => targets.find((one) => one.id === id)
  /** A blow breaks it where it stands. */
  const breakAt = (id: number): void => {
    targets.splice(targets.findIndex((one) => one.id === id), 1)
    woken.broke(id)
  }
  return { woken, heard, targets, obstacles, ground, frames, wake, target, breakAt }
}
