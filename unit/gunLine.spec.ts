// PHASE 002 (domain) — the computer's gun shot: aimed straight at full charge,
// and taken only when the aim solver's two test flights pass
// (lib/game/gunLine.ts; `ai/aim-solver.md` in the disasm repo). Pure.
//
// Every scene puts the shooter's soles at the origin and the target's straight
// up +z on level ground, so each body point is 160 over its feet in the exe's
// units and the shot flies level: at a full charge a speed-300 gun moves
// 300 · 0xFFF >> 12 = 299 a frame (0x432159..0x432173), so frame end k is at
// z = 299k.

import { test, expect } from '@playwright/test'

import {
  FULL_CHARGE,
  gunAim,
  gunLineClear,
  takesGunShot
} from '../src/lib/game/gunLine'
import type { ExePoint, LineAsk, LineWorld } from '../src/lib/game/gunLine'
import type { AiWorld, FieldPig } from '../src/lib/game/ai'
import type { Obstacle } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'

/** A body point over feet at height 0: `Pig::GetGroundY` puts a standing
 * pig's body 160 over the ground, its box's half-height (0x479878;
 * `movement/collision-box.md` § Where the box stands). */
const BODY = 160

const at = (z: number): ExePoint => ({ x: 0, y: BODY, z })

/** Level ground at 0, or a crest of `crest` over z 1100..1300 — under frame
 * end 4 (z 1196) and no other. */
const ground = (crest = 0): LineWorld => ({
  ground: (_x, z) => (z >= 1100 && z <= 1300 ? crest : 0),
  struck: () => false
})

/** A pig on the pig list, standing on the line at `z`. */
const pig = (id: number, z: number, over: Partial<FieldPig> = {}): FieldPig => ({
  id,
  x: 0,
  y: 0,
  z,
  side: 1,
  rank: 0,
  health: 50,
  maxHealth: 50,
  inside: null,
  hidden: false,
  poisoned: false,
  frozen: false,
  mad: false,
  feetDown: true,
  swimming: false,
  kills: 0,
  dealt: 0,
  ...over
})

/** A box standing across the line at `z`, 100 deep each side and 50 along
 * it, from the ground up 200 of our units — which holds the shot's height,
 * 160 of the exe's, 80 of ours. */
const box = (z: number): Obstacle => ({
  id: 1,
  x: 0,
  z,
  top: -200,
  bottom: 0,
  halfX: 100,
  halfZ: 50,
  turn: 0,
  sloped: false,
  surface: null
})

/** The brain's world for the line: flat cells, these boxes, these pigs, and
 * the acting pig (id 0) at the origin. */
type Ask = LineAsk & { acting: Pick<AiWorld['acting'], 'id'> }

const ask = (solids: Obstacle[], field: FieldPig[] = []): Ask => ({
  cells: () => ({ flags: () => 0, height: () => 0 }),
  solids: () => solids,
  field: [pig(0, 0, { side: 0 }), ...field],
  acting: { id: 0 }
})

const shoots = (world: Ask, d: number): boolean | null =>
  gunLineClear(world, SKILL.RIFLE, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: d })

test('R1: a gun is aimed straight at the target’s body at full charge', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The straight branch — the bearing 1024 − atan2(dx,
  // dz)·4096/2π (0x41571D..0x415767), the pitch atan2(Δy, √(dx² + dz²)) in
  // 4096ths (0x4157BA..0x4157F3), the charge 0xFFF (0x4157F7). From (0, 160, 0)
  // to (3000, 460, 4000): atan2(3000, 4000) is 0.6435 rad, 419.5 of 4096, so
  // the bearing is 604; atan2(300, 5000) is 0.0599 rad, 39.08, so the pitch
  // is 39.
  expect(gunAim({ x: 0, y: BODY, z: 0 }, { x: 3000, y: BODY + 300, z: 4000 })).toEqual({
    bearing: 604,
    pitch: 39,
    charge: 0xfff
  })
  expect(FULL_CHARGE).toBe(0xfff)
  // A target straight up +z on the level: the bearing 1024, the pitch 0.
  expect(gunAim(at(0), at(3000))).toEqual({ bearing: 1024, pitch: 0, charge: 0xfff })
})

test('R2: a crest under the line within 37 of it declines the shot', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The flight 0x415E30 — a frame end under the
  // ground + the collider's radius + 32 stops it (0x4161B5..0x4161D3): the
  // null collider's 5 (0x4A902E) and 32, 37 for the rifle. Flight 1 must
  // then reach the target's distance (0x41587D). The shot is at 160 over the
  // crest's frame end, so a crest of 124 (124 + 37 = 161) stops it there and
  // one of 123 (160, not under) does not.
  expect(takesGunShot(SKILL.RIFLE, at(0), at(3000), ground(124))).toBe(false)
  expect(takesGunShot(SKILL.RIFLE, at(0), at(3000), ground(123))).toBe(true)
})

test('R2: past the gun’s straight range the shot is declined', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § For an unaimed weapon — gravity once the frames
  // pass the life (0x415FE1..0x415FFE; row +0x14 is 0 on a gun), the speed
  // turned down the frame after, under the target's height the frame after
  // that (0x416034): the level RIFLE (life 30) stops at frame 33, 33 × 299 =
  // 9867 out. Flight 1 must stop no nearer than the target (0x41587D).
  expect(takesGunShot(SKILL.RIFLE, at(0), at(9867), ground())).toBe(true)
  expect(takesGunShot(SKILL.RIFLE, at(0), at(9868), ground())).toBe(false)
})

test('R2: something on the line from the 6th frame end on, in the shooter’s 3 × 3 cells, declines it', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The flight 0x415E30 — from the 6th frame end
  // (0x415F85) the sweep tests the objects filed in the 3 × 3 cells of 2048
  // round the shot's cell, the shooter's (0x415FC4, 0x406830, 0x4323EE); the
  // second flight must stop no nearer than √(d² − 256²) (0x41588F..0x4158C6).
  // A box at frame end 7 (z 2093), the target at 3000: 2093 is short of 2989.
  expect(shoots(ask([box(2093)]), 3000)).toBe(false)
  // …and so is a pig standing there, in its box round its body.
  expect(shoots(ask([], [pig(5, 2093)]), 3000)).toBe(false)
  // Nothing in the way: taken.
  expect(shoots(ask([]), 3000)).toBe(true)
})

test('R2: what the test cannot see is shot through', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § For an unaimed weapon — nothing nearer than the
  // 6th frame end is ever tested: a box at frame end 3 (z 897) is passed.
  expect(shoots(ask([box(897)]), 3000)).toBe(true)
  // The shooter at the origin is in grid cell row 8 (z 0..2047), so the
  // block is z −2048..4095 (0x4A75B0, 0x40686D..0x4068C2). A box filed at
  // z 3887 (row 9, frame end 13) stops a shot at 5000; the same box filed at
  // 4186 (row 10, frame end 14) is not a candidate and the shot goes on.
  expect(shoots(ask([box(3887)]), 5000)).toBe(false)
  expect(shoots(ask([box(4186)]), 5000)).toBe(true)
  // A pig out of the physics is never found (0x406A3F; lib/game/gunSweep.ts):
  // one in a building, one hidden.
  expect(shoots(ask([], [pig(5, 2093, { inside: { mount: 'building', kind: 0 } })]), 3000)).toBe(true)
  expect(shoots(ask([], [pig(5, 2093, { hidden: true })]), 3000)).toBe(true)
})

test('R2: the target itself stops the line, and on its near side that is short', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § For an unaimed weapon — the target is found when a
  // frame end lands in its box; more than about 65536 / 2d short of its
  // point that stop is short of √(d² − 256²). Frame end 10 is at 2990.
  // At 3000 it is 10 short: 2990² + 65536 = 9 005 636 ≥ 3000² — taken.
  expect(shoots(ask([], [pig(5, 3000)]), 3000)).toBe(true)
  // At 3060 it is 70 short, inside the box's 80: 9 005 636 < 3060² — declined.
  expect(shoots(ask([], [pig(5, 3060)]), 3060)).toBe(false)
  // At 3071 it is 81 short, outside the box, and frame end 11 (3289) is past
  // it — taken.
  expect(shoots(ask([], [pig(5, 3071)]), 3071)).toBe(true)
})

test('R2: a pig on the line is its 160 × 320 × 160 box, square across', { tag: '@nodata' }, () => {
  // exe: movement/collision-box.md § A pig's box — `Pig::Pig` resizes the
  // box at once to half-extents 80, 160, 80 (0x466F19, 0x405650), never
  // turned (§ A pig's box is not turned), its centre the body's, 160 over the
  // feet (0x479878). Frame end 7 of a level shot is at (0, 160, 2093).
  // 75 aside and 70 along: inside the square, though 102 from its centre —
  // declined.
  expect(shoots(ask([], [pig(5, 2163, { x: 75 })]), 5000)).toBe(false)
  // 81 aside: outside it, and frame end 8 (2392) is 229 past it — taken.
  expect(shoots(ask([], [pig(5, 2163, { x: 81 })]), 5000)).toBe(true)
  // Feet 79 of ours (158 of the exe's) below the line's: its body is 2 over
  // the shooter's soles, 158 under the shot — inside the box's 160, declined.
  expect(shoots(ask([], [pig(5, 2093, { y: 79 })]), 5000)).toBe(false)
  // Feet 81 of ours below: 162 under the shot, over the box's top — taken.
  expect(shoots(ask([], [pig(5, 2093, { y: 81 })]), 5000)).toBe(true)
})

test('a gun whose collider radius is not read is not flown', { tag: '@nodata' }, () => {
  // ai/aim-solver.md § What is still open — the sphere and box guns 14, 15,
  // 16 and 46 have no ground margin yet (senyaak/pigs-disasm#278): 14 FLAME
  // THROWER and 46, the pillbox's.
  expect(takesGunShot(14, at(0), at(3000), ground())).toBeNull()
  expect(takesGunShot(46, at(0), at(3000), ground())).toBeNull()
})
