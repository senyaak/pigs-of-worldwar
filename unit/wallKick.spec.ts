// PHASE 002 (domain) — THE KICK OFF A WALL TILE LEANS (senyaak/pigs-of-worldwar#937).
//
// A flung pig's contact with a blocked tile adds its bounce on a bearing of its own, up
// to 15/4096 of a turn off the vertical (0x471247..0x471305, `movement/landing.md`
// § The bounce in the disasm repo), by two draws off the battle's stream. The same
// contact is asked twice here, once with the draws it names and once with none, so
// what is measured is the kick alone.

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import { FIXED, FRAME_SECONDS, FRICTION_FREE, fromExeSpeed } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { LANDS_AT, downTo } from './airFixture'
import { terrain, terrainBlocks } from './fixture'

const STILL = { walk: 0, turn: 0, jump: false }
const flat = (): number => 0
const wall = () => ({ type: 0x80, slip: 0 })
const FREE_GROUND = terrain(flat)
const WALL_GROUND = terrain(flat, wall)

/** What a pig carries on open ground, in 4096ths (movement/walls.md, 0x1ee). */
const OPEN = 0xa66

const TOP = -200
const ROOF: Obstruction = {
  ...NO_OBSTACLES,
  standOn: (_x, _z, footY) => (footY <= TOP ? TOP : null),
  roof: (_x, _z, footY) => (footY <= TOP ? { top: TOP, normal: { x: 0, y: -1, z: 0 }, building: false } : null)
}

/** A stream that answers with these draws of the exe's `rand`, counting them; past the
 * last it answers 0. */
const drawing = (...rolls: number[]): { random: Random; drawn: () => number } => {
  let at = 0
  return { random: () => (rolls[at++] ?? 0) / 0x8000, drawn: () => at }
}

/** One contact, head on at `down` exe units a frame, thrown unless said otherwise. */
const landing = (
  down: number,
  random: Random,
  { ground = WALL_GROUND, restitution = OPEN, hurled = true, on = NO_OBSTACLES } = {}
): LocomotionState => {
  const state = createLocomotion(ground, 0, 0, 0)
  if (on !== NO_OBSTACLES) state.y = TOP
  state.bounciness = { friction: FRICTION_FREE, restitution: restitution / FIXED }
  state.airborne = { vx: 0, vy: fromExeSpeed(downTo(down)), vz: 0, bouncing: hurled, pushIn: null, hurled, counted: LANDS_AT }
  updateLocomotion(state, ground, STILL, FRAME_SECONDS, on, random)
  expect(state.impact, 'the fixture made a contact').not.toBeNull()
  return state
}

/** What the draws change of the speed it leaves with, exe units a frame. The kick with
 * no lean stands straight up, so `up` is that kick's less the leaning one's. */
const lean = (down: number, random: Random): { x: number; z: number; up: number } => {
  const [leant, straight] = [landing(down, random).airborne!, landing(down, () => 0).airborne!]
  return {
    x: (leant.vx - straight.vx) * FRAME_SECONDS,
    z: (leant.vz - straight.vz) * FRAME_SECONDS,
    up: (straight.vy - leant.vy) * FRAME_SECONDS
  }
}

/** A 4096th of a turn. */
const UNIT = (2 * Math.PI) / 4096
/** The whole of the kick at an arrival of 100: ((100 >> 3) * 0xA66) >> 12 (0x4712CA). */
const KICK_AT_100 = 7

test('R1 #937: off a wall tile the kick leans 15/4096 of a turn at the most, on the bearing drawn', { tag: '@nodata' }, () => {
  // exe: movement/landing.md § The bounce, 0x4712B4 — the first draw & 0xFFF is the
  // yaw; 0x4712BF — the second & 0xF comes off the pitch of 0x400, straight up.
  // exe: 0x4A9260 — yaw 0 is along +x and 0x400 along +z.
  const across = KICK_AT_100 * Math.sin(15 * UNIT)
  const east = lean(100, drawing(0, 15).random)
  expect(east.x).toBeCloseTo(across, 9)
  expect(east.z).toBeCloseTo(0, 9)
  expect(east.up, 'the lean comes off the lift').toBeCloseTo(KICK_AT_100 * (Math.cos(15 * UNIT) - 1), 9)
  const north = lean(100, drawing(0x400, 15).random)
  expect(north.x).toBeCloseTo(0, 9)
  expect(north.z).toBeCloseTo(across, 9)
  // The draws are masked: 0x1000 over the yaw and 0x10 over the lean change nothing.
  expect(lean(100, drawing(0x1400, 0x1f).random).z).toBeCloseTo(across, 9)
})

test('R1 #937: the landing eject’s kick leans the same', { tag: '@nodata' }, () => {
  // exe: movement/landing.md § Blocked ground never settles, 0x47104D — the eject under
  // 50 goes on into the bounce arm. ((40 >> 3) * 0xA66) >> 12 = 3.
  expect(landing(40, () => 0).airborne?.ejected).toBe(true)
  const { x, z } = lean(40, drawing(0x400, 15).random)
  expect(x).toBeCloseTo(0, 9)
  expect(z).toBeCloseTo(3 * Math.sin(15 * UNIT), 9)
})

test('R1 #937: whatever is drawn stays inside the lean, and goes every way round', { tag: '@nodata' }, () => {
  const random = seeded(937)
  const quarters = new Set<string>()
  for (let i = 0; i < 200; i++) {
    const { x, z } = lean(100, random)
    // exe: 0x4712BF — & 0xF.
    expect(Math.hypot(x, z)).toBeLessThanOrEqual(KICK_AT_100 * Math.sin(15 * UNIT) + 1e-9)
    if (Math.hypot(x, z) > 1e-9) quarters.add(`${Math.sign(x)} ${Math.sign(z)}`)
  }
  expect([...quarters].filter((one) => !one.includes('0'))).toHaveLength(4)
})

test('R1, R2 #937: off a free tile the kick is straight up, and nothing is drawn', { tag: '@nodata' }, () => {
  // exe: movement/landing.md § The bounce, 0x4712A9 — not blocked, pitch 0x400 and yaw 0.
  const { random, drawn } = drawing(0x400, 15)
  const { airborne } = landing(100, random, { ground: FREE_GROUND })
  expect(airborne, 'it bounced').not.toBeNull()
  expect(airborne!.vx).toBeCloseTo(0, 9)
  expect(airborne!.vz).toBeCloseTo(0, 9)
  expect(drawn()).toBe(0)
})

test('R2 #937: a wall tile takes two draws a contact, a kick that comes to nothing its own two', { tag: '@nodata' }, () => {
  const drawnAt = (down: number, more: Parameters<typeof landing>[2] = {}): number => {
    const { random, drawn } = drawing()
    landing(down, random, more)
    return drawn()
  }
  // exe: movement/landing.md § The bounce, 0x4712B4, 0x4712BF.
  expect(drawnAt(100), 'the bounce').toBe(2)
  expect(drawnAt(40), 'the landing eject').toBe(2)
  // exe: 0x4712CA — the speed is worked out after the draws, and 12 >> 3 at the least
  // pair over the bar is nothing.
  expect(drawnAt(12, { restitution: 0xcd }), 'a kick of nothing').toBe(2)
  // exe: 0x471247 — at 0xCC or under the arm skips the kick, draws and all.
  expect(drawnAt(100, { restitution: 0xcc }), 'at 0xCC').toBe(0)
  // exe: 0x471256 — off an object there is no kick, whatever the tile under it is.
  expect(drawnAt(100, { on: ROOF }), 'an object over the wall').toBe(0)
  // exe: 0x470910 — a plain fall is `Pig::Land`'s, which has no bounce arm.
  expect(drawnAt(100, { hurled: false }), 'a plain fall').toBe(0)
})

// ——— in a battle ———

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: 20, rotations: new Float32Array(20 * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** A battle rolled from `seed` on level ground, `ground` its tiles: rock from edge to edge. */
const onRock = (seed: number, ground: Parameters<typeof terrain>[1] = wall) => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 5000, z: 5000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat, ground), terrainArt: [], objects: [], clips: CLIPS, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat, ground),
    computer: () => false,
    seed
  })
  const [acting, other] = game.players.map((player) => player.pigs[0])
  return { engine, acting, other }
}

for (const which of ['acting', 'other'] as const) {
  test(`R2 #937: in a battle the ${which} pig's kick leans by the battle's own seed`, { tag: '@nodata' }, () => {
    // Thrown straight up over level rock: only the lean moves it to a side.
    const landedAt = (seed: number): { x: number; z: number } => {
      const one = onRock(seed)
      const pig = one[which]
      one.engine.battle.fling(pig, { vx: 0, vy: -fromExeSpeed(100), vz: 0 })
      const from = { ...pig.position }
      for (let t = 0; t < 3; t += STEP_SECONDS) one.engine.update(STEP_SECONDS)
      return { x: pig.position.x - from.x, z: pig.position.z - from.z }
    }
    const first = landedAt(1)
    // exe: movement/landing.md § The bounce, 0x4712B4 — a bearing of its own.
    expect(Math.hypot(first.x, first.z), 'it went to a side').toBeGreaterThan(0)
    expect(landedAt(1), 'the same battle again').toEqual(first)
    expect(landedAt(2), 'another battle').not.toEqual(first)
  })
}

test('R2 #937: a fall that has turned into FLYING leans by the battle’s stream too', { tag: '@nodata' }, () => {
  // The acting pig's own fall, in play, is stepped by the drive and not as a throw is.
  // High enough to turn (0x46E95D), and too low to be hurt (0x4AA02C), which would end
  // the driving. Rock all round but where it waits for its turn to begin.
  const OVER_ROCK = 4000
  const landedAt = (seed: number): { x: number; z: number } => {
    const { engine, acting } = onRock(seed, (x) => (Math.abs(x) < 1500 ? {} : wall()))
    for (let t = 0; t < 4; t += STEP_SECONDS) engine.update(STEP_SECONDS)
    const { health } = acting
    acting.position = { x: OVER_ROCK, y: -4000, z: 0 }
    const { loco } = engine.battle.view()
    Object.assign(loco, acting.position)
    loco.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
    let first = 0
    for (let k = 0; k < 400 && first === 0; k++) {
      engine.update(STEP_SECONDS)
      first = loco.impact?.speed ?? 0
    }
    expect(first, 'it came down').toBeGreaterThan(0)
    for (let t = 0; t < 0.4; t += STEP_SECONDS) engine.update(STEP_SECONDS)
    expect(acting.health, 'unhurt').toBe(health)
    return { x: acting.position.x - OVER_ROCK, z: acting.position.z }
  }
  // Not seed 1, whose draw is a lean of nothing.
  const first = landedAt(2)
  expect(Math.hypot(first.x, first.z), 'it went to a side').toBeGreaterThan(0)
  expect(landedAt(3)).not.toEqual(first)
})
