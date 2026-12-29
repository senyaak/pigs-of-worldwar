// PHASE 002 (domain) — one step of ground movement: no Electron, no renderer,
// so it costs nothing to keep separate from the turn rules next door.
//
// The rules come from the original (movement/walk-off.md, movement/notes.md).
// The one that matters most is negative: NOTHING about the ground refuses a
// step or ends one. Neither height, nor a drop, nor a wall — the walk's probe
// passes the landscape at any slope and `UpdateMovement` puts the pig on the
// ground under the candidate (0x478B80, 0x46B511), and `TryMove` never asks
// whether a tile is a wall. Only the world edge refuses. Where the pig ends up
// standing is lib/game/locomotion.ts's (unit/locomotion.spec.ts).

import { test, expect } from '@playwright/test'

import { step } from '../src/lib/game/movement'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import { terrain } from './fixture'

const NORTH = 0 // heading 0 is +z; forward is (sin h, cos h)
const STRIDE = 200

test('the step just happens, the whole way, dead straight', { tag: '@nodata' }, () => {
  const move = step(0, 0, NORTH, STRIDE)
  expect(move.outcome).toBe('moved')
  expect(move.z).toBeCloseTo(STRIDE)
  expect(move.x).toBeCloseTo(0) // no sidestep, ever
})

test('backwards is a negative distance along the same heading', { tag: '@nodata' }, () => {
  const move = step(0, 0, NORTH, -STRIDE)
  expect(move.outcome).toBe('moved')
  expect(move.z).toBeCloseTo(-STRIDE)
})

test('a shaped wall is that surface over only its own half of the tile', { tag: '@nodata' }, () => {
  // Shape 3 is solid where tz > 0.5, and tz runs +z: the half of the tile
  // furthest along +z. That tile spans z = 512..1024.
  const shaped = terrain(
    () => 0,
    (_x, z) => (z >= 512 ? { type: 0x80, slip: 3 } : {})
  )
  // z = 600 is tz = 0.17 — the open half. z = 900 is tz = 0.76 — the solid.
  expect(shaped.walkable(0, 600)).toBe(true)
  expect(shaped.walkable(0, 900)).toBe(false)
  // Neither refuses the walk — `step` asks nothing of the ground; the
  // difference is the ground underfoot, which the scene reads.
  expect(step(0, 400, NORTH, STRIDE).outcome).toBe('moved')
  expect(step(0, 400, NORTH, 500).outcome).toBe('moved')
})

test('the world limit cuts the step to the line, and refuses it with nothing left', { tag: '@nodata' }, () => {
  const east = Math.PI / 2
  // exe: terrain/boundary.md, 0x478D40..0x478DC9 — x and z are cut each by itself.
  const slant = step(WORLD_LIMIT - 20, 0, Math.PI / 4, STRIDE)
  expect(slant.outcome).toBe('moved')
  expect(slant.x).toBe(WORLD_LIMIT)
  expect(slant.z).toBeCloseTo(STRIDE * Math.SQRT1_2)
  expect(step(WORLD_LIMIT, 0, east, STRIDE)).toEqual({ outcome: 'limit', x: WORLD_LIMIT, z: 0 })
})

test('a pig the line does not hold walks past it', { tag: '@nodata' }, () => {
  const east = Math.PI / 2
  // exe: terrain/boundary.md, 0x478D32 — the line's test is behind the acting
  // pig outside mode 13; nobody else is held.
  const move = step(WORLD_LIMIT, 0, east, STRIDE, false)
  expect(move.outcome).toBe('moved')
  expect(move.x).toBeCloseTo(WORLD_LIMIT + STRIDE)
})
