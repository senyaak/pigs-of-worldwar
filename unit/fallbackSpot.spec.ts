// The map script's fallback spot: what a marker gives its pig, what a turn's
// end counts, and the chooser 0x448440 (issue #419, R3). Pure, no Electron.
//
// Every number asserted is the exe's, read in `ai/walk-choice.md` § The map
// script's point: 0x448440 and `[pig+0x1F0..0x1F8]`, and cited beside it.

import { test, expect } from '@playwright/test'

import { NO_FALLBACK, fallbackOf, fallbackSpot, turnEnded } from '../src/lib/game/fallbackSpot'
import type { Fallback } from '../src/lib/game/fallbackSpot'
import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { Refused, createPathObject } from '../src/lib/game/pathSearch'
import type { PathObject } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'
import { mapSpawns } from '../src/lib/game/spawns'
import { Game } from '../src/lib/game/game'

/** A marker with the fields named, the rest 0. */
const marker = (fields: Partial<Record<13 | 14 | 15 | 25 | 27 | 28, number>>) => {
  const all = new Int16Array(FIELD_COUNT)
  for (const [at, value] of Object.entries(fields)) all[Number(at)] = value
  return objectFromFields('SP_ME', all)
}

/** An open field round a pig at the world's origin. */
const openField = (): PathObject => {
  const start = { x: GRID_OFFSET, z: GRID_OFFSET }
  const grid = buildGrid(() => 0, [], { ...start, y: 0, size: PIG_CORNER, rank: 9, inVehicle: false }, 1)
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  return createPathObject(grid, start, () => [], stillClock, passesBounds)
}

/** A spot at tile (36, 30), its corner (2048, −1024). */
const SPOT: Fallback = { tile: { tx: 36, tz: 30 }, when: -1, ended: 0 }
const CORNER = { x: 2048, z: -1024 }
/** What the line of the last shot left in `[ai+0x464]`. */
const LEFT = { x: 700, z: 900 }

test('the loader gives a marker’s pig its spot', { tag: '@nodata' }, () => {
  // exe: 0x4A61D2 (field 28 bit 4), 0x4A61E2..0x4A6208 ((field + 0x4000) >>
  // 9), 0x4A620E..0x4A621D (field 15's high byte when its low byte is set).
  expect(fallbackOf(marker({ 28: 0x10, 25: 1000, 27: -3000, 15: 0x1601 }))).toEqual({
    tile: { tx: 33, tz: 26 },
    when: 22,
    ended: 0
  })
  // Low byte clear: `Pig::Pig`'s −1 stays (0x466BFE).
  expect(fallbackOf(marker({ 28: 0x10, 15: 0x1600 })).when).toBe(-1)
  // A first-turn spot: low byte set, high byte 0.
  expect(fallbackOf(marker({ 28: 0x10, 15: 0x0001 })).when).toBe(0)
  // exe: 0x4A61B2..0x4A61D6 — no bit 4, or field 14 at 1 or 7..13: nothing.
  expect(fallbackOf(marker({ 28: 0x01 }))).toEqual(NO_FALLBACK)
  for (const opcode of [1, 7, 10, 13]) expect(fallbackOf(marker({ 28: 0x10, 14: opcode }))).toEqual(NO_FALLBACK)
  for (const opcode of [0, 2, 6, 14]) expect(fallbackOf(marker({ 28: 0x10, 14: opcode })).tile).not.toBeNull()
})

test('only in a game of one player', { tag: '@nodata' }, () => {
  // exe: 0x448474..0x448484 — `[0x5206F0]` above 1 answers false, writing
  // nothing.
  const first = { ...SPOT, when: 0 }
  expect(fallbackSpot(openField(), first, 50, 50, 2, 1, LEFT)).toEqual({ answer: false, point: LEFT, state: first })
})

test('a first-turn spot is taken on the first turn, and every turn after', { tag: '@nodata' }, () => {
  const first = { ...SPOT, when: 0 }
  // exe: 0x4484E1..0x4484F0 — `[pig+0x1F4]` 0 with `[pig+0x1F8]` 0; taken,
  // 0x1F4 = 0 and 0x1F8 = −1 (0x44851C..0x448525), and the path found.
  const taken = fallbackSpot(openField(), first, 50, 50, 1, 1, LEFT)
  expect(taken).toEqual({ answer: true, point: CORNER, state: { ...SPOT, when: 0, ended: -1 } })
  // The same turn again: 0 with −1 is none of the three.
  expect(fallbackSpot(openField(), taken.state, 50, 50, 1, 1, LEFT).answer).toBe(false)
  // exe: 0x48F726..0x48F72D — the turn's end counts the −1 up to 0, and the
  // next turn takes it again.
  expect(fallbackSpot(openField(), turnEnded(taken.state), 50, 50, 1, 2, LEFT).answer).toBe(true)
})

test('a first-turn spot missed on the first turn is never taken', { tag: '@nodata' }, () => {
  // ended 1, when 0: the first test needs `[pig+0x1F4]` non-zero
  // (0x4484CE), the second `[pig+0x1F8]` 0 (0x4484E6), the third it above 0.
  const missed = turnEnded({ ...SPOT, when: 0 })
  expect(fallbackSpot(openField(), missed, 5, 50, 1, 3, LEFT).answer).toBe(false)
})

test('under 30% health: taken; at 30% exactly, not', { tag: '@nodata' }, () => {
  // exe: 0x4484BD..0x4484D8 — health over its ceiling, compared below the
  // double 0.3 (0x4BC6F0): 30/100 is not below.
  expect(fallbackSpot(openField(), SPOT, 29, 100, 1, 1, LEFT).answer).toBe(true)
  expect(fallbackSpot(openField(), SPOT, 30, 100, 1, 1, LEFT).answer).toBe(false)
  // Whole points: 29.9 is 29 (`sar 7`, 0x448454).
  expect(fallbackSpot(openField(), SPOT, 29.9, 100, 1, 1, LEFT).answer).toBe(true)
})

test('a turn number: under 50% from that game turn on', { tag: '@nodata' }, () => {
  const sniper = { ...SPOT, when: 22 }
  // exe: 0x4484F2..0x448516 — `[game+0x40C]` at least it, the ratio below
  // the double 0.5 (0x4BC6D8).
  expect(fallbackSpot(openField(), sniper, 40, 100, 1, 21, LEFT).answer).toBe(false)
  expect(fallbackSpot(openField(), sniper, 40, 100, 1, 22, LEFT).answer).toBe(true)
  expect(fallbackSpot(openField(), sniper, 50, 100, 1, 30, LEFT).answer).toBe(false)
  // …and under 30% whatever the turn (0x4484CE: non-zero).
  expect(fallbackSpot(openField(), sniper, 29, 100, 1, 1, LEFT).answer).toBe(true)
})

test('a pig with a spot leaves the spot as the point, taken or not', { tag: '@nodata' }, () => {
  // exe: 0x448493..0x4484B6 — written before any test: the line of the last
  // shot's point is overwritten even when nothing is taken.
  expect(fallbackSpot(openField(), SPOT, 50, 50, 1, 1, LEFT)).toEqual({ answer: false, point: CORNER, state: SPOT })
})

test('a pig with no spot, under 30%: the line of its last shot’s point', { tag: '@nodata' }, () => {
  // exe: `[pig+0x1F0]` 0 skips the write (0x44848A), so the point is what
  // 0x448570 left; `Pig::Pig`'s −1 takes it under 30%.
  const taken = fallbackSpot(openField(), NO_FALLBACK, 10, 50, 1, 1, LEFT)
  expect(taken).toEqual({ answer: true, point: LEFT, state: { tile: null, when: 0, ended: -1 } })
})

test('taken with no path: the state is written all the same, the answer false', { tag: '@nodata' }, () => {
  const refused: PathObject = { start: { x: GRID_OFFSET, z: GRID_OFFSET }, find: () => Refused.Unreached }
  // exe: 0x44851C..0x448525 come before the search 0x448547, whose found byte
  // is the answer (0x44854C..0x448557).
  const taken = fallbackSpot(refused, { ...SPOT, when: 0 }, 50, 50, 1, 1, LEFT)
  expect(taken).toEqual({ answer: false, point: CORNER, state: { ...SPOT, when: 0, ended: -1 } })
})

test('a marker’s spot goes to the pig built on it, and its turns and the handovers are counted', { tag: '@nodata' }, () => {
  // Issue #437. exe: 0x4A61B2..0x4A6224 — `Map::Load` writes the spot into
  // the pig its marker builds (field 13 bit 8: side 0).
  const spotted = marker({ 13: 0x100, 28: 0x10, 25: 1000, 27: -3000, 15: 0x1601 })
  const plain = marker({ 13: 0x100 })
  const [first, second] = mapSpawns([spotted, plain])
  expect(first.fallback).toEqual({ tile: { tx: 33, tz: 26 }, when: 22, ended: 0 })
  expect(second.fallback).toEqual(NO_FALLBACK)
  const game = new Game({
    players: [{ name: 'A', pigNames: ['a', 'b'] }],
    spawns: [first, second]
  })
  const [a, b] = game.players[0].pigs
  expect(game.fallbackOf(a.id)).toEqual(first.fallback)
  expect(game.fallbackOf(b.id)).toEqual(NO_FALLBACK)
  // exe: the game record's constructor writes `[game+0x40C]` = 0 (0x48F133)
  // and `Game::NextPlayer` adds one at each handover (0x496609); `NextTurn`
  // adds one to `[pig+0x1F8]` of the pig whose turn is ending
  // (0x48F726..0x48F72D).
  expect(game.handovers).toBe(0)
  game.endTurn()
  expect(game.handovers).toBe(1)
  expect(game.fallbackOf(a.id).ended).toBe(1)
  expect(game.fallbackOf(b.id).ended).toBe(0)
  game.endTurn()
  expect(game.handovers).toBe(2)
  expect(game.fallbackOf(b.id)).toEqual({ ...NO_FALLBACK, ended: 1 })
})
