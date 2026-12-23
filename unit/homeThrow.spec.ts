// PHASE 002 (domain) — A PIG WALKING HOME THROWS THE PIG IT MEETS, and stays up.
//
// `[exe]` the arm of a pig in state 2, `movement/walk-contacts.md` and
// `movement/pig-onhit.md` in the disasm repo (0x4773AD..0x477539), every number
// cited beside its assertion. lib/game/battle/homeThrow.ts. The whole battle on flat
// ground, stepped by the engine itself, so each way the two can meet is the one the
// game takes. On a shipped map it is e2e/002/home-throw.spec.ts.

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { Cause, hurtPig } from '../src/lib/game/health'
import { ANIM } from '../src/lib/game/locomotion'
import { DEFAULT_SEED } from '../src/lib/game/random'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import { terrain, terrainBlocks } from './fixture'

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
const flat = (): number => 0
const EAST = Math.PI / 2
const WEST = -EAST

/** One axis of 64 a frame at 45 degrees (0x47751F: 0x40, 0x200). */
const LEG = fromExeSpeed(64) * Math.SQRT1_2

interface Scene {
  engine: Engine
  game: Game
  acting: Pig
  walker: Pig
  other: Pig
  heard: BattleEvent[]
  step: (count?: number) => void
  until: (done: () => boolean, what: string) => void
  /** The points `pig` has lost to a blow, one entry a blow. */
  blows: (pig: Pig) => number[]
}

/**
 * The acting pig far off, and the other side's two: `walker` `out` past the east
 * line and on its way home already, `other` parked in a corner. `walkerFirst` is
 * which of the two the map's markers name first; `seed` is what the battle rolls from.
 */
const battle = ({ out = 400, walkerFirst = true, seed = DEFAULT_SEED } = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['one', 'two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: -9000, z: 9000, heading: 0, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [acting] = game.players[0].pigs
  const pair = game.players[1].pigs
  const [walker, other] = walkerFirst ? pair : [pair[1], pair[0]]
  const heard: BattleEvent[] = []
  const bus = createBus()
  bus.on((event) => void heard.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false,
    seed
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (done: () => boolean, what: string): void => {
    for (let k = 0; !done(); k++) {
      if (k >= 3600) throw new Error(`not in a minute: ${what}`)
      step()
    }
  }
  walker.position = { x: WORLD_LIMIT + out, y: 0, z: 256 }
  walker.heading = WEST
  until(() => engine.walkHome.walking(walker), 'it set off home')
  heard.length = 0
  const blows = (pig: Pig): number[] =>
    heard.flatMap((event) => (event.kind === 'damaged' && event.pig === pig.id && event.blow === true ? [event.amount] : []))
  return { engine, game, acting, walker, other, heard, step, until, blows }
}

/** Put a pig `gap` ahead of the walking one, on the side it is walking to. */
const ahead = ({ walker }: Scene, pig: Pig, gap: number): void => {
  pig.position = { x: walker.position.x - gap, y: 0, z: walker.position.z }
}

/** The velocity the first throw of this pig was made at. */
const thrown = ({ heard }: Scene, pig: Pig): { vx: number; vy: number; vz: number } => {
  const flung = heard.find((event) => event.kind === 'flung' && event.pig === pig.id)
  if (flung === undefined || flung.kind !== 'flung') throw new Error(`${pig.name} was never thrown`)
  return { vx: flung.vx, vy: flung.vy, vz: flung.vz }
}

/** Step `pig` toward the walking one from the side, held abreast of it so that its own
 * step is the only one that can meet it, until it is off its feet. */
const runsAtTheSide = ({ engine, walker, until }: Scene, pig: Pig): void =>
  until(() => {
    if (engine.battle.aloft(pig)) return true
    pig.position.x = walker.position.x
    return false
  }, 'it was thrown')

/**
 * It meets the walking one so and is thrown, on the bearing from the walking pig to
 * it, 64 a frame at 45 degrees (0x47750A, 0x47751F).
 */
const meetsFromTheSide = (one: Scene, pig: Pig): void => {
  const { engine, walker } = one
  runsAtTheSide(one, pig)
  const { vx, vy, vz } = thrown(one, pig)
  const bearing = Math.atan2(pig.position.x - walker.position.x, pig.position.z - walker.position.z)
  expect(vz, 'thrown back the way it came').toBeLessThan(-0.9 * LEG)
  expect(vx).toBeCloseTo(LEG * Math.sin(bearing), 6)
  expect(vz).toBeCloseTo(LEG * Math.cos(bearing), 6)
  expect(vy).toBeCloseTo(-LEG, 6)
  expect(one.blows(pig)).toEqual([1])
  expect(one.blows(walker)).toEqual([])
  expect(engine.battle.aloft(walker)).toBe(false)
}

test.describe('R1 the pig met is thrown off its feet and loses a point', () => {
  test('a pig walking home steps into one that stands there', { tag: '@nodata' }, () => {
    const one = battle()
    const { engine, walker, other } = one
    const health = [walker.health, other.health]
    ahead(one, other, 250)
    one.until(() => engine.battle.aloft(other), 'the other was thrown')
    // exe: 0x47751F — 64 a frame, 45 degrees up, on the bearing from the walker.
    const { vx, vy, vz } = thrown(one, other)
    expect(vx).toBeCloseTo(-LEG, 6)
    expect(vy).toBeCloseTo(-LEG, 6)
    expect(vz).toBeCloseTo(0, 6)
    // exe: 0x47752F — 0x80 of cause 0, one point and its number.
    expect(one.blows(other)).toEqual([1])
    expect(other.health).toBe(health[1] - 1)
    // exe: 0x46D1A2..0x46D1EE — woken, its own update makes it FLYING in clip 38.
    one.step()
    expect(engine.anim.wornBy(other).index).toBe(ANIM.EJECTED)
    // …and the walker is neither thrown nor hurt (0x477539: the arm returns), and
    // gets home.
    one.until(() => walker.position.x <= WORLD_LIMIT, 'it got home')
    expect(one.heard.some((event) => event.kind === 'flung' && event.pig === walker.id)).toBe(false)
    expect(walker.health).toBe(health[0])
    // exe: 0x467C56 — the turn is the acting pig's, and it was not the one hit.
    expect(engine.battle.view().aftermath).toBeNull()
    expect(one.game.currentPig).toBe(one.acting)
  })

  test('a mad pig running about steps into one walking home', { tag: '@nodata' }, () => {
    const loosed = (seed: number): Scene => {
      const one = battle({ out: 1500, seed })
      const { engine, walker, other } = one
      other.position = { x: walker.position.x, y: 0, z: walker.position.z - 300 }
      other.heading = 0
      engine.madness.afflict(other)
      engine.madness.release([other])
      return one
    }
    // A mad pig farts one frame in sixteen and hops with it (0x46D486), and one that
    // does on the way is in the air by itself: a battle where this one keeps its feet.
    const seed = Array.from({ length: 20 }, (_, n) => n).find((n) => {
      const one = loosed(n)
      runsAtTheSide(one, one.other)
      return !one.heard.some((event) => event.kind === 'madFart')
    })
    if (seed === undefined) throw new Error('it hopped in all twenty battles')
    const one = loosed(seed)
    const { other } = one
    // exe: 0x4A8B4C, 0x4A8B5D — the mover's own call does nothing, then the walking
    // pig's arm throws the mover.
    meetsFromTheSide(one, other)
  })

  test('a corpse a lost turn left lying is thrown, and loses nothing', { tag: '@nodata' }, () => {
    const one = battle()
    const { engine, other } = one
    // The poison's kind of death: at once, and no pass to mark it.
    other.health = 1
    hurtPig(other, 5, false, (event) => one.heard.push(event), Cause.Poison)
    engine.battle.announce({ kind: 'killed', pig: other.id })
    one.step()
    one.heard.length = 0
    const { health } = other
    ahead(one, other, 250)
    one.until(() => engine.battle.aloft(other), 'the corpse was thrown')
    expect(thrown(one, other).vx).toBeCloseTo(-LEG, 6)
    // exe: 0x467AC9..0x467AE4 — `TakeDamage` refuses states 6, 7 and 8.
    one.step(20)
    expect(one.blows(other)).toEqual([])
    expect(other.health).toBe(health)
  })

  test('of two walking home, the one stepped into is thrown and the other walks on', { tag: '@nodata' }, () => {
    const one = battle({ out: 1500 })
    const { engine, walker, other } = one
    // Ahead of it, still turning to face home when it is run into.
    ahead(one, other, 300)
    other.heading = EAST
    engine.walkHome.makeForShore(other)
    expect(engine.walkHome.walking(other)).toBe(true)
    one.until(() => engine.battle.aloft(other), 'one of them was thrown')
    // exe: 0x467C50 — the blow drops its walk before its own arm runs (0x4A8B4C,
    // 0x4A8B5D), so it throws nothing back.
    expect(engine.walkHome.walking(other)).toBe(false)
    expect(one.blows(other)).toEqual([1])
    expect(one.blows(walker)).toEqual([])
    expect(engine.battle.aloft(walker)).toBe(false)
  })
})

test.describe('R1 a pig in the air', () => {
  /** `other` thrown at the walking pig's side, low, from `gap` ahead of it. */
  const thrownAt = (one: Scene): void => {
    ahead(one, one.other, 300)
    one.engine.battle.fling(one.other, { vx: fromExeSpeed(100), vy: -fromExeSpeed(30), vz: 0 })
  }

  test('it flies into one walking home, and is thrown back; the walker stays up', { tag: '@nodata' }, () => {
    const one = battle({ out: 1500 })
    const { engine, walker, other } = one
    thrownAt(one)
    one.until(() => engine.battle.motion(other).vx < 0, 'it was turned back')
    // exe: 0x47751F — the velocity is SET, whatever it had.
    expect(engine.battle.motion(other).vx).toBeCloseTo(-LEG, 0)
    expect(one.blows(other)).toEqual([1])
    one.step(5)
    expect(engine.battle.aloft(walker), 'the walker was bowled over').toBe(false)
    expect(one.blows(walker)).toEqual([])
  })

  test('its spin is halved by the meeting', { tag: '@nodata' }, () => {
    const one = battle({ out: 1500 })
    thrownAt(one)
    one.engine.battle.spin(one.other, 81)
    one.until(() => one.blows(one.other).length > 0, 'it met the walker')
    // exe: movement/flight-spin.md, 0x4776D2..0x4776DF.
    expect(one.engine.tumbles.flight(one.other)?.spin).toBe(40)
  })

  test('every exe frame they touch is another throw and another point', { tag: '@nodata' }, () => {
    const one = battle({ out: 1500 })
    const { engine, walker, other } = one
    ahead(one, other, 100)
    engine.battle.fling(other, { vx: 0, vy: 0, vz: 0 })
    // Held against it: the arm keeps no count (0x47751F, 0x47752F).
    const steps = 60
    for (let k = 0; k < steps; k++) {
      ahead(one, other, 100)
      const flight = engine.tumbles.flight(other)
      if (flight === undefined) throw new Error('it came down')
      flight.x = other.position.x
      flight.y = other.position.y
      flight.z = other.position.z
      one.step()
    }
    // One a frame of 40 ms, 25 in the second, though no whole number of the engine's
    // steps makes a frame: give or take the one at the end.
    const frames = (steps * STEP_SECONDS) / FRAME_SECONDS
    expect(Math.abs(one.blows(other).length - frames)).toBeLessThanOrEqual(1)
    expect(one.blows(walker)).toEqual([])
  })
})

test.describe('R1 a pig in the air, by which of the two is asked', () => {
  for (const [name, walkerFirst, points] of [
    ['built after the pig in the air, the walking one meets it in its own step', false, [1]],
    ['built before it, its step passes over, and the flight is left to meet it', true, []]
  ] as const) {
    test(name, { tag: '@nodata' }, () => {
      const one = battle({ out: 1500, walkerFirst })
      // Clear of its box, and inside its next step.
      ahead(one, one.other, 170)
      one.engine.battle.fling(one.other, { vx: 0, vy: 0, vz: 0 })
      one.step()
      // exe: 0x40736B, 0x407387..0x407395 — a step's sweep skips an awake body whose
      // shape is the younger; the pigs are built in the markers' order.
      expect(one.blows(one.other)).toEqual(points)
    })
  }

  for (const [name, hurled, down, points] of [
    ['a plain fall that lands on its top throws itself off, and is not thrown by it', false, 30, []],
    ['a thrown pig that comes to rest on its top does too', true, 5, []],
    ['a thrown pig too fast to settle there is thrown by it', true, 60, [1]]
  ] as const) {
    test(name, { tag: '@nodata' }, () => {
      const one = battle({ out: 1500 })
      const { engine, walker, other } = one
      other.position = { x: walker.position.x, y: -321, z: walker.position.z }
      const { heading } = other
      engine.battle.fling(other, { vx: 0, vy: fromExeSpeed(down), vz: 0 })
      const flight = engine.tumbles.flight(other)
      if (flight === undefined || flight.airborne === null) throw new Error('it is not in the air')
      flight.airborne.hurled = hurled
      one.step()
      // exe: movement/pig-lands-on-pig.md, 0x4711D8, 0x477874 — a landing there costs
      // the walking pig its walk before its own arm is asked. A bounce does not.
      expect(one.blows(other)).toEqual(points)
      const itself = points.length === 0
      expect(one.blows(walker)).toEqual(itself ? [1] : [])
      expect(engine.walkHome.walking(walker)).toBe(!itself)
      // Off a head it goes the way it faced, and up to 255/4096 of a turn on (0x477836).
      if (itself) expect(other.heading - heading).toBeGreaterThanOrEqual(0)
    })
  }
})

test.describe('R2 the acting pig met loses its turn', () => {
  test('a pig walking home steps into it', { tag: '@nodata' }, () => {
    const one = battle()
    const { engine, game, acting, walker } = one
    engine.battle.warp(walker.position.x - 250, walker.position.z, EAST)
    one.until(() => engine.battle.aloft(acting), 'the acting pig was thrown')
    expect(thrown(one, acting).vx).toBeCloseTo(-LEG, 6)
    expect(one.blows(acting)).toEqual([1])
    // exe: 0x467C56..0x467C6B — a cause 0 on the acting pig ends the turn.
    one.until(() => game.currentPig !== acting, 'the turn went')
    expect(game.currentPlayer).toBe(game.players[1])
    expect(one.blows(walker)).toEqual([])
  })

  for (const [name, walk, heading] of [
    ['forwards', 1, 0],
    ['backwards', -1, Math.PI]
  ] as const) {
    test(`it walks ${name} into one walking home`, { tag: '@nodata' }, () => {
      const one = battle({ out: 1500 })
      const { engine, game, acting, walker } = one
      engine.battle.warp(walker.position.x, walker.position.z - 300, heading)
      // Past the line it is held at, so the line lets it walk along (0x478D32).
      engine.battle.view().loco.heldAtLimit = false
      engine.battle.setIntent(walk, 0, true)
      meetsFromTheSide(one, acting)
      engine.battle.setIntent(0, 0, false)
      // exe: 0x467C56..0x467C6B.
      one.until(() => game.currentPig !== acting, 'the turn went')
    })
  }
})

test.describe('UNCHANGED', () => {
  test('two pigs neither walking home do nothing to each other', { tag: '@nodata' }, () => {
    const one = battle()
    const { engine, acting, other } = one
    other.position = { x: 0, y: 0, z: 400 }
    engine.battle.warp(0, 0, 0)
    engine.battle.setIntent(1, 0, true)
    one.step(120)
    // exe: 0x4778A1 — a pig's type is above the switch's last arm, on both sides.
    // It walked up to the other, and round it, for two seconds.
    expect(acting.position.z).toBeGreaterThan(400 - 160 - 60)
    expect(one.heard.filter((event) => event.kind === 'flung')).toEqual([])
    expect([...one.blows(acting), ...one.blows(other)]).toEqual([])
    expect(other.position).toEqual({ x: 0, y: 0, z: 400 })
  })
})
