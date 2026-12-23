// PHASE 002 (domain) — a pig that comes down on a WALL tile settles. Pure.
//
// Play, with the tile's own address in hand: "нашёл ещё 1 баг tile 43,17 tex 157
// byte 0 type 0x85 — там соскользнул с подьема и попал в бесконечный цыкл, туда
// сюда скользит на 1м месте." 0x85 is a wall flag over terrain type 5.
//
// The cause was the landing rule reading the exe's stand-up gate as a refusal to
// LAND. Refused outright, a pig on a wall tile kept 99% of its slope-parallel
// speed off `WALL_MATERIAL` every frame and the wedge counter relaunched it every
// 25, for ever. A slide off a rise is a PLAIN fall, and it lands through
// `Pig::Land` (exe: movement/landing.md § A plain landing is another routine,
// 0x470910): dead, at any speed, on the wall tile too — and the wedge counter
// throws it out 25 frames later. Only a FLYING pig is thrown out on the landing
// frame (0x471045, under 50) or bounces.

import { test, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'
import path from 'node:path'

import { GAME_DIR } from '../launch'
import { parsePmg } from '../../src/lib/formats/pmg'
import { parsePog } from '../../src/lib/formats/pog'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { ObstacleField } from '../../src/lib/game/obstacles'
import { STEP_SECONDS } from '../../src/lib/game/engine'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { ANIM, createLocomotion, updateLocomotion } from '../../src/lib/game/locomotion'
import { WALK_REQUEST, walkSpeed } from '../../src/lib/game/movement'

const mapFile = (name: string): Buffer => readFileSync(path.join(GAME_DIR, 'Maps', name))

/** Where a tile of the map's own grid is, in world units — the middle of it. */
const tileAt = (query: TerrainQuery, col: number, row: number): { x: number; z: number } => {
  for (let x = -16384; x < 16384; x += 128) {
    for (let z = -16384; z < 16384; z += 128) {
      const at = query.tileAddress(x, z)
      if (at && at.col === col && at.row === row) return { x, z }
    }
  }
  throw new Error(`CAMP has no tile ${col},${row}`)
}

test('the tile play named is the one this is about', () => {
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const at = tileAt(query, 43, 17)
  const tile = query.tileAddress(at.x, at.z)
  // Their own reading, checked: a WALL flag (0x80) over terrain type 5.
  expect(tile?.type).toBe(0x85)
  expect(query.walkable(at.x, at.z), 'it is blocked ground').toBe(false)
})

test('coming down on a wall tile it SETTLES, and is then thrown out', () => {
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(parsePog(mapFile('CAMP.POG')))
  const at = tileAt(query, 43, 17)
  const state = createLocomotion(query, at.x, at.z, 0)
  // Slid off the rise onto it: in the air, with a walk's worth of speed, and long enough
  // for the ground to land it (exe: 0x4770DD, a count over 2).
  state.airborne = { vy: 0, vx: 120, vz: 120, bouncing: false, pushIn: null, counted: 3 }

  let settled = false
  let settledBy = 0
  let restedOnTheWall = false
  const seconds = 8
  const steps = Math.round(seconds / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS, field)
    if (state.airborne === null && !settled) {
      settled = true
      settledBy = i * STEP_SECONDS
      // exe: movement/landing.md § A plain landing is another routine — no
      // `IsBlocked` in `Pig::Land`: it rests where it came down, wall or not.
      restedOnTheWall = !query.walkable(state.x, state.z)
    }
  }

  // The bug, in one assertion: it never once stopped being a flying body.
  expect(settled, 'it came to rest at all').toBe(true)
  expect(settledBy, `it rested after ${settledBy.toFixed(2)}s`).toBeLessThan(3)
  expect(restedOnTheWall, 'it came to rest ON the wall tile, not thrown off it').toBe(true)
  // …and the wedge counter's whole job is that a pig does not stay in a wall:
  // eight seconds is four of its 25-frame throws.
  expect(query.walkable(state.x, state.z), 'and it is out of the wall').toBe(true)
})

test('coming down FAST on the same tile, it slides on and is still out in time', () => {
  // The case a wall's second test used to guard: over the eject's 50 a frame
  // (exe: movement/landing.md, 0x471045, the full arrival). A plain fall lands
  // dead however fast (0x47095c), so the loop play reported cannot come back
  // through this door: it rests, and the wedge counter throws it out.
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(parsePog(mapFile('CAMP.POG')))
  const at = tileAt(query, 43, 17)
  const state = createLocomotion(query, at.x, at.z, 0)
  // 1270 a second across is 85 exe units a frame.
  state.airborne = { vy: 0, vx: 900, vz: 900, bouncing: false, pushIn: null }

  let settledBy: number | null = null
  const steps = Math.round(8 / STEP_SECONDS)
  for (let i = 0; i < steps; i++) {
    updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP_SECONDS, field)
    if (state.airborne === null && settledBy === null) settledBy = i * STEP_SECONDS
  }

  expect(settledBy, 'it never came to rest').not.toBeNull()
  expect(query.walkable(state.x, state.z), 'and it is out of the wall').toBe(true)
})

test("R1 #685: CAMP's own cliff takes the step in, 4 a frame, and throws the pig back off", () => {
  // The foot of a cliff face on CAMP, tile 10,12: eight short of the wall, facing
  // +z up it. The ground a request ahead is over the 128 the remake once refused.
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(parsePog(mapFile('CAMP.POG')))
  const [x, z] = [-11136, -10249]
  expect(query.walkable(x, z), 'it starts on open ground').toBe(true)
  expect(query.tileAddress(x, z + WALK_REQUEST)).toMatchObject({ col: 10, row: 12, type: 0x85 })
  const state = createLocomotion(query, x, z, 0)
  const forward = { walk: 1, turn: 0, jump: false }

  // exe: movement/walls.md, 0x46B3E3..0x46B52C - no tile refuses a step: the
  // whole stride, onto the ground there.
  updateLocomotion(state, query, forward, FRAME_SECONDS, field)
  expect(state.x, 'nothing sideways').toBe(x)
  expect(state.z - z, 'the whole stride').toBeCloseTo(walkSpeed(state.walkGrant) * FRAME_SECONDS, 6)
  expect(query.walkable(state.x, state.z), 'in the wall').toBe(false)
  expect(state.y, 'on the face').toBeCloseTo(query.height(state.x, state.z), 6)

  // exe: movement/walls.md, 0x46ABFD..0x46ACF3 - 4 a frame in the slot, in the
  // Scramble; 0x46D8A9 - and out on the 26th frame in the wall.
  const entered = state.z
  for (let i = 0; i < 24; i++) updateLocomotion(state, query, forward, FRAME_SECONDS, field)
  expect(state.z - entered, '4 a frame').toBeCloseTo(4 * 24, 6)
  expect(state.clip).toBe(ANIM.SCRAMBLE)
  expect(state.airborne, 'still on its feet on the 25th').toBeNull()
  updateLocomotion(state, query, forward, FRAME_SECONDS, field)
  expect(state.airborne?.ejected, 'thrown out on the 26th').toBe(true)
  expect(state.airborne!.vz, 'back down the face').toBeLessThan(0)
})

test('the tile play stood ON: pushed clear, not hopped in place', () => {
  // Play, with the address again: "tile 18,12 tex 158 byte 0 type 0x85 — тут
  // прыгает по полу будто соскальзывает, но на месте, если встать туда." Another
  // wall over terrain type 5, and this one is 128 units BELOW the open ground
  // beside it, so a pig walking in drops into it rather than climbing.
  const query = new TerrainQuery(parsePmg(mapFile('CAMP.PMG')))
  const field = new ObstacleField(parsePog(mapFile('CAMP.POG')))
  const at = tileAt(query, 18, 12)
  expect(query.tileAddress(at.x, at.z)?.type).toBe(0x85)
  // Three of its corners are level and the far one is 704 up, so both halves of
  // it slope. The spot is the low corner, on the diagonal, where the exe takes the
  // half through (x0, z0 + 512) (0x40C25B..0x40C26A, `movement/ground-normal.md`):
  // its downhill, the way the pig is thrown, is −x.
  expect(query.ejectBearing(at.x, at.z), 'thrown down the half it is asked of').toBeCloseTo(-Math.PI / 2, 6)

  const state = createLocomotion(query, at.x, at.z, 0)
  const facing = state.heading
  let ejections = 0
  let wasAir = false
  for (let i = 0; i < Math.round(6 / STEP_SECONDS); i++) {
    updateLocomotion(state, query, { walk: 1, turn: 0, jump: false }, STEP_SECONDS, field)
    const air = state.airborne !== null
    if (air && !wasAir) ejections++
    wasAir = air
  }

  // **The pig is never turned.** `EjectFromWall` spends its bearing on an
  // impulse and writes no heading anywhere (0x46fbd0 → 0x470c70); turning him
  // meant W walked him straight back in, to be thrown again 25 frames later.
  expect(Math.abs(state.heading - facing), 'the eject turned him').toBeLessThan(1e-6)
  // …and it has a HORIZONTAL: two impulses of 0x20, one level along the
  // gradient and one at 83.5°, so he leaves the tile instead of hopping on it.
  expect(Math.hypot(state.x - at.x, state.z - at.z), 'he went nowhere').toBeGreaterThan(512)
  expect(state.x, 'pushed aside, down −x').toBeLessThan(at.x)
  expect(ejections, `thrown ${ejections} times in six seconds`).toBeLessThan(4)
})
