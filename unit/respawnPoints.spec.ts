// PHASE 002 (domain) — WHERE A DEATH MATCH'S PIG COMES BACK: the sides' stores
// of respawn points and the spawn picker (#542).
//
// `objects/multi-player-fielding.md` § The list (0x4A5F4F..0x4A604D) and
// `damage/respawn.md` § The spawn picker (0x4995F0) in the disasm repo. The
// exe's `rand()` is scripted, so each assertion says which draw it is.
// lib/game/respawnPoints.ts.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import type { Rand } from '../src/lib/game/random'
import { NUDGE, PICK_TRIES, pickRespawn, releaseRespawn, respawnStores } from '../src/lib/game/respawnPoints'
import type { RespawnStore } from '../src/lib/game/respawnPoints'
import { along } from '../src/lib/game/targetView'

/** A spawn marker, its side mask's lowest bit `side`, at x, y, z with `yaw`;
 * the player's marker unless `player` is false (field 28 bit 0). */
const marker = (id: number, side: number, x: number, y: number, z: number, yaw: number, player = true): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[1] = y
  fields[2] = z
  fields[5] = yaw
  fields[28] = player ? 1 : 0
  return { name: 'GR_ME', id, flags: 1 << (8 + side), fields } as unknown as MapObject
}

/** `rand()` answering `draws` in turn, and failing the spec past the end. */
const scripted = (...draws: number[]): Rand => {
  let at = 0
  return () => {
    if (at >= draws.length) throw new Error(`rand() asked a ${at + 1}th time`)
    return draws[at++]
  }
}

const store = (count: number, taken: number[] = []): RespawnStore => ({
  points: Array.from({ length: count }, (_, i) => ({ x: 1000 * i, y: 64, z: -1000 * i, yaw: 100 + i })),
  taken: Array.from({ length: count }, (_, i) => taken.includes(i))
})
const nobody = (): boolean => false

test('each side keeps its player markers\' words in file order; two players fold sides 2 and 3 onto 0 and 1', { tag: '@nodata' }, () => {
  const objects = [
    marker(1, 0, 10, 20, 30, 40),
    marker(2, 2, 11, 21, 31, 41),
    marker(3, 1, 12, 22, 32, 42),
    // exe: 0x4A5D2A — a marker without field 28 bit 0 is not the player's
    // and is never listed.
    marker(4, 0, 13, 23, 33, 43, false),
    marker(5, 3, 14, 24, 34, 44)
  ]
  // exe: 0x4A5F53 — x, y, z and yaw (+0x20, +0x22, +0x24, +0x2A); 0x4A5F85..
  // 0x4A5F95 the side mask shifted down once; 0x4A5F9D in a game of two,
  // side 2 or 3 less 2; 0x4A5FDE..0x4A6021 appended to the team's store.
  const two = respawnStores(objects, 2)
  expect(two.map((one) => one.points)).toEqual([
    [
      { x: 10, y: 20, z: 30, yaw: 40 },
      { x: 11, y: 21, z: 31, yaw: 41 }
    ],
    [
      { x: 12, y: 22, z: 32, yaw: 42 },
      { x: 14, y: 24, z: 34, yaw: 44 }
    ]
  ])
  expect(two.every((one) => one.taken.every((taken) => !taken))).toBe(true)
  // …with four, no fold: each side its own.
  const four = respawnStores(objects, 4)
  expect(four.map((one) => one.points.map((point) => point.x))).toEqual([[10], [12], [11], [14]])
})

test('the picker draws up to ten times for a point not taken, and hands it out with its yaw if no pig stands there', { tag: '@nodata' }, () => {
  const points = store(4, [0, 1])
  // exe: 0x49964A..0x49966C — `rand() % count` until a point not taken; 9 % 4
  // is 1 (taken), 13 % 4 is 1 again, 6 % 4 is 2: free.
  const picked = pickRespawn(points, nobody, scripted(9, 13, 6))
  // exe: 0x49972D..0x49975E — its words and its yaw, the byte set.
  expect(picked).toEqual({ index: 2, x: 2000, z: -2000, yaw: 102 })
  expect(points.taken).toEqual([true, true, true, false])
  // exe: 0x46784B — the drop-in frees it.
  releaseRespawn(points, 2)
  expect(points.taken).toEqual([true, true, false, false])
  // exe: 0x499663..0x499669 — ten draws and no more.
  expect(PICK_TRIES).toBe(10)
})

test('a point with a pig on it sends the pig a short way off the first other free point', { tag: '@nodata' }, () => {
  const points = store(4, [1])
  const occupied = (point: { x: number }): boolean => point.x === 0
  // exe: draw 0 lands on point 0, free but occupied (0x4996FC..0x499716);
  // 0x499769..0x499795 then take the FIRST point not taken other than it,
  // point 2 (point 1 is taken); 0x4997CA..0x4997F2 move it 0x180 along
  // `rand() & 0xFFF` (0x1400 & 0xFFF = 0x400); 0x4997F6's raise is drawn and
  // goes nowhere.
  const picked = pickRespawn(points, occupied, scripted(0, 0x1400, 0x7f))
  const nudge = along(0x180, 0x400)
  expect(NUDGE).toBe(0x180)
  expect(picked).toEqual({ index: 2, x: 2000 + nudge.x, z: -2000 + nudge.z, yaw: 102 })
  expect(points.taken).toEqual([false, true, true, false])
})

test('with every point taken the last draw stands, and the pig goes off point 0', { tag: '@nodata' }, () => {
  const points = store(2, [0, 1])
  // exe: ten draws all taken (0x49964A..0x49966C); no other point free, so
  // 0x499790..0x499795 fall back on point 0, nudged.
  const draws = [...Array.from({ length: PICK_TRIES }, (_, i) => i), 0, 0]
  const picked = pickRespawn(points, nobody, scripted(...draws))
  const nudge = along(NUDGE, 0)
  expect(picked).toEqual({ index: 0, x: nudge.x, z: nudge.z, yaw: 100 })
})

test('a side with no point has none to give', { tag: '@nodata' }, () => {
  // exe: 0x499650 — `rand() % 0` divides by zero; the remake answers null.
  expect(pickRespawn(store(0), nobody, scripted())).toBeNull()
})
