// What the shot's walk remembers from one think, turn and battle to the next
// (issue #437, R1): the re-think count, the fallback spot's take laid over the
// engine's count, and the pig each pig last dealt with. Pure, no Electron.
//
// Every number asserted is the exe's, read in `ai/walk-state.md` and
// `ai/walk-choice.md` § The map script's point, and cited beside it.

import { test, expect } from '@playwright/test'

import { RECOUNT_RANGE, createWalkMemory, dealtBy, fallbackNow, thought } from '../src/lib/game/walkMemory'
import { fallbackSpot, turnEnded } from '../src/lib/game/fallbackSpot'
import type { Fallback } from '../src/lib/game/fallbackSpot'
import { GRID_OFFSET, buildGrid } from '../src/lib/game/searchGrid'
import { createPathObject } from '../src/lib/game/pathSearch'
import { passesBounds } from '../src/lib/game/walkPatch'
import { stillClock } from '../src/lib/game/searchClock'
import { PIG_CORNER } from '../src/lib/game/searchMarks'

const HERE = { x: 0, y: 0, z: 0 }

test('the re-think count: 0 at the turn’s first think, one more each re-think', { tag: '@nodata' }, () => {
  // exe: ai/walk-state.md § `[ai+0x4FC]` — the fresh think's reset writes 0
  // (0x444576) and stores the pig's place (0x4444E5..0x444539); every
  // re-think adds one (0x444746).
  const first = thought(null, HERE)
  expect(first).toEqual({ count: 0, from: HERE })
  const second = thought(first, { x: 100, y: 0, z: 0 })
  expect(second).toEqual({ count: 1, from: HERE })
  expect(thought(second, HERE).count).toBe(2)
})

test('a re-think 5120 or more from where the count started starts it again', { tag: '@nodata' }, () => {
  // exe: 0x44461A..0x444624 — 0x44E850 against 0x1400, `jl` keeps the count;
  // 0x4446BC writes 0 and the place again (0x44465D..0x4446AE).
  expect(RECOUNT_RANGE).toBe(5120)
  const started = thought(thought(null, HERE), HERE)
  expect(thought(started, { x: 5119, y: 0, z: 0 })).toEqual({ count: 2, from: HERE })
  const far = { x: 5120, y: 0, z: 0 }
  expect(thought(started, far)).toEqual({ count: 0, from: far })
  // Height counts too, in the exe's doubled units (0x44E850 is 3-D).
  const below = { x: 0, y: 2560, z: 0 }
  expect(thought(started, below)).toEqual({ count: 0, from: below })
})

test('the fallback spot’s take, laid over the engine’s count of turns ended', { tag: '@nodata' }, () => {
  // exe: ai/walk-choice.md § The map script's point — a take writes
  // `[pig+0x1F4]` = 0 and `[pig+0x1F8]` = −1 (0x44851C, 0x448525), and every
  // turn the pig ends adds one (0x48F726..0x48F72D). The engine counts the
  // ends; the brain keeps the take.
  const start: Fallback = { tile: { tx: 36, tz: 30 }, when: -1, ended: 3 }
  expect(fallbackNow(start, undefined)).toEqual(start)
  // Taken with three turns ended: −1 this turn, 0 after the next end — and
  // 0 with 0 is a take again (0x4484E1..0x4484F0): every turn after.
  expect(fallbackNow(start, 3)).toEqual({ tile: start.tile, when: 0, ended: -1 })
  expect(fallbackNow(turnEnded(start), 3)).toEqual({ tile: start.tile, when: 0, ended: 0 })
  // The same as the exe's own field written turn by turn.
  const grid = buildGrid(() => 0, [], { x: GRID_OFFSET, z: GRID_OFFSET, y: 0, size: PIG_CORNER, rank: 0, inVehicle: false }, 1)
  // The walk's patch on (lib/game/walkPatch.ts): the search runs.
  const paths = createPathObject(grid, { x: GRID_OFFSET, z: GRID_OFFSET }, () => [], stillClock, passesBounds)
  const exe = turnEnded(fallbackSpot(paths, start, 10, 100, 1, 1, { x: 0, z: 0 }).state)
  expect(fallbackNow(turnEnded(start), 3)).toEqual(exe)
})

test('the pig last dealt with: no one until written', { tag: '@nodata' }, () => {
  // exe-fix: ai/walk-state.md § What the two early reads expect, 0x447C3C —
  // the field the exe never wrote reads as its own "no one".
  const memory = createWalkMemory()
  expect(dealtBy(memory, 4)).toBeNull()
  memory.dealt.set(4, 0)
  expect(dealtBy(memory, 4)).toBe(0)
})
