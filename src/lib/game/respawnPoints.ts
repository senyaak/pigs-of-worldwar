// WHERE A DEATH MATCH'S PIG COMES BACK: each side's store of respawn points
// and the picker that hands one out (`damage/respawn.md` § The spawn picker,
// `objects/multi-player-fielding.md` § The list, in the disasm repo).
//
// - `Map::Load` keeps every player's marker on its side's team as it reads the
//   map: its x, y and z words and its yaw word, in file order, folded onto
//   sides 0 and 1 in a game of two (0x4A5F4F..0x4A604D). A generated level has
//   no markers: its sides keep their pigs' drop spots
//   (lib/game/generated/fielding.ts).
// - The picker 0x4995F0 draws a point of the pig's own side, prefers one no
//   other pig is standing on, and marks it taken until the pig drops in
//   (0x467820 frees it, 0x46784B).
//
// Pure: the records in, a point out. The exe's `rand()` is handed in
// (lib/game/random.ts, `exeRand`) and whether a pig stands on a point is the
// caller's (lib/game/respawn.ts).

import type { MapObject } from '../formats/pog'
import type { Game } from './game'
import { listedSide } from './multiPlayerFielding'
import type { Rand } from './random'
import { isPlayerSpawn, isSpawnMarker } from './spawns'
import { along } from './targetView'

/** A point as the team keeps it: a marker's own words, exe units —
 * `[team+0x1A+i*8]` x, `+0x1C` y (the model's origin, up-positive),
 * `+0x1E` z, `+0x20` the yaw in 4096ths (0x4A5F53, 0x4A5FDE..0x4A6021). */
export interface RespawnPoint {
  x: number
  y: number
  z: number
  yaw: number
}

/** One side's store: its points, and which are taken (`[team+0xBA+i]`). */
export interface RespawnStore {
  points: RespawnPoint[]
  taken: boolean[]
}

/** The record words the points are: x, y, z (record +0x20, +0x22, +0x24)
 * and the yaw (+0x2A). */
const X_FIELD = 0
const Y_FIELD = 1
const Z_FIELD = 2
const YAW_FIELD = 5

/**
 * Every side's store. Each player's marker (field 28 bit 0) among `objects`,
 * the records built for this many players (lib/game/muster.ts, `fielded`),
 * goes to the side it is listed under (`listedSide`, 0x4A5F85..0x4A5F95). In a
 * game of two, side 2 and 3 fold onto 0 and 1 (0x4A5F9D); a listed side with
 * no team in the game is the exe's "DEATHMATCH RANDOM START POINT STORE" error
 * and the marker is kept by nobody (0x4A5FC5, 0x4A603C).
 */
export function respawnStores(objects: readonly MapObject[], sides: Game['playerCount']): RespawnStore[] {
  const stores: RespawnStore[] = Array.from({ length: sides }, () => ({ points: [], taken: [] }))
  for (const object of objects) {
    if (!isSpawnMarker(object) || !isPlayerSpawn(object)) continue
    const listed = listedSide(object)
    const side = sides === 2 && listed >= 2 ? listed - 2 : listed
    const store = stores[side]
    if (store === undefined) {
      console.warn(`marker ${object.id} is listed for side ${side}, and a game of ${sides} has none to keep it`)
      continue
    }
    const { fields } = object
    store.points.push({ x: fields[X_FIELD], y: fields[Y_FIELD], z: fields[Z_FIELD], yaw: fields[YAW_FIELD] })
    store.taken.push(false)
  }
  return stores
}

/** What the picker hands out: the point's index, the x and z the pig is put
 * at and the yaw it faces. Its y goes nowhere: the respawn reads only x and z
 * (0x467664..0x467668). */
export interface PickedPoint {
  index: number
  x: number
  z: number
  yaw: number
}

/** The draws for a free point: ten (0x499663, 0x499669). */
export const PICK_TRIES = 10
/** How far off another point a pig is put when the drawn one will not do:
 * 0x180 along a random bearing (0x4997DB, 0x44E620). */
export const NUDGE = 0x180
/** The bearing's mask, `rand() & 0xFFF` (0x4997D5). */
const BEARING_MASK = 0xfff

/**
 * **THE SPAWN PICKER**, 0x4995F0 read whole:
 *
 * 1. Up to `PICK_TRIES` draws of `rand() % count`, stopping on a point not
 *    taken; the last draw stands either way (0x49964A..0x49966C).
 * 2. A point not taken and with no other pig on it (`occupied`, the sweep at
 *    0x4996E5) is handed out with its yaw, and taken (0x49972D..0x49975E).
 * 3. Otherwise the first point not taken other than the drawn one, or point 0
 *    when there is none (0x499769..0x499795), moved `NUDGE` along
 *    `rand() & 0xFFF` (0x4997CA..0x4997F2), with its yaw; it is taken. The
 *    second `rand()` that raises the y (0x4997F6) is drawn and goes nowhere.
 *
 * Null for a side with no points, where the exe's `rand() % 0` divides by
 * zero (0x499650); no listed level is such a map.
 */
export function pickRespawn(
  store: RespawnStore,
  occupied: (point: RespawnPoint) => boolean,
  rand: Rand
): PickedPoint | null {
  const count = store.points.length
  if (count === 0) return null
  let drawn = 0
  for (let tries = 0; tries < PICK_TRIES; tries++) {
    drawn = rand() % count
    if (!store.taken[drawn]) break
  }
  const point = store.points[drawn]
  if (!store.taken[drawn] && !occupied(point)) {
    store.taken[drawn] = true
    return { index: drawn, x: point.x, z: point.z, yaw: point.yaw }
  }
  const other = store.taken.findIndex((taken, index) => !taken && index !== drawn)
  const index = other < 0 ? 0 : other
  const off = store.points[index]
  const nudge = along(NUDGE, rand() & BEARING_MASK)
  rand()
  store.taken[index] = true
  return { index, x: off.x + nudge.x, z: off.z + nudge.z, yaw: off.yaw }
}

/** The pig is down: its point is free again (0x46784B). */
export function releaseRespawn(store: RespawnStore, index: PickedPoint['index']): void {
  store.taken[index] = false
}
