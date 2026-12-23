// PHASE 002 (domain) — a MULTI-PLAYER battle is a two-player game everywhere
// the exe asks its player count `[0x5206F0]`. Pure.
//
// The battle's count is `Game.playerCount` (lib/game/game.ts): 1 in the
// campaign and on the training ground, two off MULTI-PLAYER's DONE
// (ui/multiPlayer.ts, `playersFielded`). Each reader below is asked with one
// player and with two.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { SWIMMERS, createDrowning, drowns } from '../src/lib/game/drowning'
import { PLAYERS, fieldMap } from '../src/lib/game/muster'
import { DropLift } from '../src/lib/game/parachute'
import { ABORT_SKIRMISH, PAUSE_ROWS, newPause, rowLabel } from '../src/lib/game/pauseMenu'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { MapObject } from '../src/lib/formats/pog'
import type { Pig } from '../src/lib/game/game'
import type { Team } from '../src/lib/game/teams'
import { terrain } from './fixture'

/** The flags' low byte: 0x20 says the record is placed at all, and bit N-1 that
 * it is in a game of N players (`existsForPlayers`, 0x4a58cb). */
const PLACED = 0x20
const ONE_PLAYER = 0x01
const TWO_PLAYERS = 0x02
/** Field 28 bit 0, the player's marker (0x4A5D2A); bit 5, starts inside
 * (0x4A5D0F, `objects/getting-inside.md`). */
const PLAYER = 0x01
const INSIDE = 0x20

/** A GR_ME marker of side `side`, placed for the player counts in `counts`. */
const marker = (id: number, side: number, counts: number, player: boolean, inside = false): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = (player ? PLAYER : 0) | (inside ? INSIDE : 0)
  return {
    name: 'GR_ME',
    id,
    type: 0,
    x: id * 512,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: (1 << (8 + side)) | PLACED | counts,
    contents: null,
    fields
  } as unknown as MapObject
}

/** A prop placed for the player counts in `counts`. */
const prop = (id: number, counts: number): MapObject =>
  ({
    name: 'CRATE',
    id,
    type: 0,
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 64, y: 64, z: 64 },
    flags: PLACED | counts,
    contents: null,
    fields: new Int16Array(31)
  }) as unknown as MapObject

const TEAMS: Team[] = [
  { name: 'A', pigNames: ['A1', 'A2', 'A3'] },
  { name: 'B', pigNames: ['B1', 'B2', 'B3'] }
]

test('R1 the map fields the records that exist for the battle\'s own player count', { tag: '@nodata' }, () => {
  // BOOM's shape (lib/game/muster.ts): records for one player and records for
  // two on the same map. exe: 0x4a58cb — the loader builds a record only when
  // bit N-1 of its flags' low byte is set, N the game's `[0x5206F0]`.
  const objects = [
    marker(1, 0, ONE_PLAYER | TWO_PLAYERS, true),
    marker(2, 1, ONE_PLAYER, false),
    marker(3, 1, TWO_PLAYERS, false),
    prop(4, ONE_PLAYER),
    prop(5, TWO_PLAYERS)
  ]
  const one = fieldMap(objects, TEAMS, [], undefined, PLAYERS)
  expect(PLAYERS).toBe(1)
  expect(one.objects.map((object) => object.id)).toEqual([1, 2, 4])
  expect(one.squads.map((squad) => squad.spawns.map((at) => at.record))).toEqual([[1], [2]])
  const two = fieldMap(objects, TEAMS, [], undefined, 2)
  expect(two.objects.map((object) => object.id)).toEqual([1, 3, 5])
  expect(two.squads.map((squad) => squad.spawns.map((at) => at.record))).toEqual([[1], [3]])
})

test('R1 a player\'s marker that starts inside: seated with one player, standing and dropping in with two', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, the table under "The marker's bit" — with
  // one player the pass hands field 28's bit 5 to the pig (0x4A6768); with two
  // or more the start-inside argument is pushed as 0 (0x4A644C) and the drop
  // as 1 (0x4A6462, parachute/drop-heights.md § Who passes the gate).
  const objects = [marker(1, 0, ONE_PLAYER | TWO_PLAYERS, true, true), marker(2, 1, ONE_PLAYER | TWO_PLAYERS, false)]
  const [oneOwn] = fieldMap(objects, TEAMS, [], undefined, 1).squads
  expect(oneOwn.spawns[0]).toMatchObject({ startsInside: true, drop: undefined })
  const [twoOwn, twoOther] = fieldMap(objects, TEAMS, [], undefined, 2).squads
  expect(twoOwn.spawns[0]).toMatchObject({ startsInside: false, drop: DropLift.Built })
  // …and a computer marker without the parachute bit stands at any count
  // (0x4A60C0 reads its own bit).
  expect(twoOther.spawns[0]).toMatchObject({ startsInside: false, drop: undefined })
})

const pigAt = (pigClass: Pig['pigClass'], health: number): Pig =>
  ({
    id: 1,
    name: 'COMMANDO',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass,
    record: pigClass,
    gone: false,
    drop: null
  }) as unknown as Pig

/** One frame of open water (type 4 under the water bit) on `pig`, in a game
 * of `players`. */
const soak = (pig: Pig, players: number): void => {
  const query = terrain(
    () => 0,
    () => ({ type: TILE_WATER | 4 })
  )
  const drowning = createDrowning({ pigs: () => [pig], query, training: false, poison: { afflict: () => {} }, players }, () => {})
  drowning.update(FRAME_SECONDS, { acting: null, walkAway: false, aloft: () => false, attacking: () => false, riding: () => false })
}

test('R1 a COMMANDO in the water is spared with one player and drowns like anyone with two', { tag: '@nodata' }, () => {
  // exe: water/notes.md, 0x47008d — class 4, or 0x0E..0x10, AND `[0x5206F0]`
  // at most 1 takes the exemption arm; any other count falls through to the
  // bite at 0x4700e5, the frame count in 128ths of a point.
  const COMMANDO = 4
  for (const pigClass of [COMMANDO, 14, 15, 16]) {
    expect(SWIMMERS.has(pigClass)).toBe(true)
    expect(drowns(pigClass, 1)).toBe(false)
    expect(drowns(pigClass, 2)).toBe(true)
  }
  // A grunt drowns at any count (0x47008d does not take class 0).
  expect(drowns(0, 1)).toBe(true)
  expect(drowns(0, 2)).toBe(true)

  const spared = pigAt(COMMANDO, 75)
  soak(spared, 1)
  expect(spared.health).toBe(75)
  const drowned = pigAt(COMMANDO, 75)
  soak(drowned, 2)
  // exe: 0x4700e5 — the first frame in the water bites one 128th of a point.
  expect(drowned.health).toBeCloseTo(75 - 1 / 128)
})

test('R1 the pause menu\'s last row reads ABORT MISSION with one player and ABORT SKIRMISH with two', { tag: '@nodata' }, () => {
  // exe: frontend/escape-and-pause.md, 0x45B061 — `cmp [0x5206F0],1`: 179 at
  // one player, 180 (0x45B084) at any other count.
  const abort = PAUSE_ROWS[PAUSE_ROWS.length - 1]
  expect(abort.kind).toBe('abort')
  expect(rowLabel(abort, newPause(1).players)).toBe(179)
  expect(ABORT_SKIRMISH).toBe(180)
  expect(rowLabel(abort, newPause(2).players)).toBe(180)
  // …and every other row reads its own label at any count.
  for (const row of PAUSE_ROWS.slice(0, -1)) expect(rowLabel(row, 2)).toBe(row.label)
})
