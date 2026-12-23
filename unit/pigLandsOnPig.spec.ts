// PHASE 002 (domain) — A PIG IN THE AIR COMES DOWN ON ANOTHER, or runs into its side.
//
// `[exe]` `movement/pig-lands-on-pig.md` and `movement/pig-contact.md` in the disasm
// repo, every number cited beside its assertion. lib/game/battle/pigMeeting.ts. The
// whole battle on flat ground, stepped by the engine itself, so the acting pig's own
// flight and everybody else's are the two the game takes. Pigs in the air are put
// where the meeting is: the boxes are 160 across and 320 tall.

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
import { ANIM } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import { terrain, terrainBlocks } from './fixture'

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
const flat = (): number => 0

/** The top of a pig standing at 0 (0x4AAC80: 320 tall). */
const HEAD = -320
/** One axis of 64 a frame at 45 degrees (0x477842: 0x40, 0x200). */
const LEG = fromExeSpeed(64) * Math.SQRT1_2
/** The way up that one frame of the air takes to nothing: level where it ends, which is
 * what a contact in it is answered with (0x4166A0): the pull is 10, and the drags leave
 * 123 of 128 (0x40A950, 0x410DF3). */
const LEVEL_IN_A_FRAME = -fromExeSpeed(10) / (123 / 128)
/** A slam on an object, the fall's own charge at 250: 635 of 128ths (0x477713). */
const SLAM = 635 / 128
/** The most the throw turns the pig round: `rand() & 0xFF` of a 4096 turn (0x477828). */
const MOST_TURN = (0xff / 4096) * 2 * Math.PI

type Flung = Extract<BattleEvent, { kind: 'flung' }>

interface Scene {
  engine: Engine
  game: Game
  acting: Pig
  mate: Pig
  one: Pig
  two: Pig
  heard: BattleEvent[]
  step: (count?: number) => void
  until: (done: () => boolean, what: string) => void
  /** The points `pig` has lost to a blow, one entry a blow. */
  blows: (pig: Pig) => number[]
  /** Every throw of `pig`, in order. */
  throws: (pig: Pig) => Flung[]
  flight: (pig: Pig) => LocomotionState
}

/** Two a side, `acting` moving, all of them far apart. */
const battle = (seed?: number): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'mate'] },
      { name: 'B', pigNames: ['one', 'two'] }
    ],
    spawns: [
      { x: 0, z: 0, heading: 0, body: NO_BODY },
      { x: 4000, z: -4000, heading: 0, body: NO_BODY },
      { x: -4000, z: 4000, heading: 0, body: NO_BODY },
      { x: 4000, z: 4000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [acting, mate] = game.players[0].pigs
  const [one, two] = game.players[1].pigs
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
  const blows = (pig: Pig): number[] =>
    heard.flatMap((event) => (event.kind === 'damaged' && event.pig === pig.id && event.blow === true ? [event.amount] : []))
  const throws = (pig: Pig): Flung[] => heard.filter((event): event is Flung => event.kind === 'flung' && event.pig === pig.id)
  const flight = (pig: Pig): LocomotionState => {
    const state = pig === game.currentPig ? engine.battle.view().loco : engine.tumbles.flight(pig)
    if (state === undefined) throw new Error(`${pig.name} is not in the air`)
    return state
  }
  return { engine, game, acting, mate, one, two, heard, step, until, blows, throws, flight }
}

/** `pig` in the air at `above` the head of `under`, going down at `down` a frame.
 * A jump or a plain fall when `falling`, else thrown. */
const over = (scene: Scene, pig: Pig, under: Pig, { above = 40, down = 0, falling = false, heading = 0 } = {}): LocomotionState => {
  const { engine, heard, flight } = scene
  pig.position = { x: under.position.x, y: under.position.y + HEAD - above, z: under.position.z }
  pig.heading = heading
  engine.battle.fling(pig, { vx: 0, vy: fromExeSpeed(down), vz: 0 }, false, false, { ...pig.position })
  const state = flight(pig)
  if (state.airborne === null) throw new Error('it is not in the air')
  if (falling) Object.assign(state.airborne, { hurled: false, bouncing: false })
  heard.length = 0
  return state
}

/** Every number of the throw off a head, for a pig that faced `facing`. */
const expectThrownOff = (scene: Scene, pig: Pig, facing: number): void => {
  const [flung] = scene.throws(pig)
  expect(flung, 'it was thrown off').toBeDefined()
  // exe: movement/pig-lands-on-pig.md, 0x477842 — 64 a frame, 45 degrees up, SET.
  expect(flung.vy).toBeCloseTo(-LEG, 6)
  expect(Math.hypot(flung.vx, flung.vz)).toBeCloseTo(LEG, 6)
  // exe: 0x477822..0x477836 — its own facing and `rand() & 0xFF` on, one way only.
  const turned = Math.atan2(flung.vx, flung.vz) - facing
  expect(turned).toBeGreaterThanOrEqual(-1e-9)
  expect(turned).toBeLessThanOrEqual(MOST_TURN + 1e-9)
  // exe: 0x47785F — turned to face the way it goes.
  expect(pig.heading).toBeCloseTo(facing + turned, 6)
}

/** The pig under is where it stood, on its feet, one point down. */
const expectUnmoved = (scene: Scene, pig: Pig, at: Pig['position']): void => {
  expect(pig.position).toEqual(at)
  expect(scene.throws(pig)).toEqual([])
  expect(scene.engine.battle.aloft(pig)).toBe(false)
  // exe: 0x477874 — `TakeDamage(0x80, 0)`: one point, and its number.
  expect(scene.blows(pig)).toEqual([1])
}

test.describe('R1 a jump or a plain fall that comes down on a head', () => {
  test('the acting pig jumps onto one, lands, and is thrown off it at once', { tag: '@nodata' }, () => {
    const scene = battle()
    const { engine, acting, one, heard, until } = scene
    engine.battle.jump()
    until(() => engine.battle.view().loco.airborne !== null, 'it jumped')
    // Off a ledge over the other's head, coming down.
    const { loco } = engine.battle.view()
    acting.position = { x: one.position.x, y: HEAD - 60, z: one.position.z }
    Object.assign(loco, { y: HEAD - 60 })
    if (loco.airborne === null) throw new Error('it is not in the air')
    Object.assign(loco.airborne, { vx: 0, vy: 0, vz: 0, pushIn: null })
    heard.length = 0
    const stood = { ...one.position }
    const { health } = one
    until(() => scene.throws(acting).length > 0, 'it was thrown off')
    expectThrownOff(scene, acting, 0)
    expectUnmoved(scene, one, stood)
    expect(one.health).toBe(health - 1)
    // exe: 0x4775A6 — `Pig::Land` first, with its puff and its thud (0x47096A..0x4709A4).
    const kinds = heard.map(({ kind }) => kind)
    expect(kinds.filter((kind) => kind === 'landed')).toHaveLength(1)
    expect(kinds.indexOf('landed')).toBeLessThan(kinds.indexOf('flung'))
    // …and off it, not through it: FLYING, in clip 38 (0x470C70).
    scene.step()
    expect(engine.anim.wornBy(acting).index).toBe(ANIM.EJECTED)
    expect(scene.game.currentPig, 'its turn goes on').toBe(acting)
  })

  test('a plain fall too, however fast', { tag: '@nodata' }, () => {
    const scene = battle()
    const { one, two } = scene
    const stood = { ...one.position }
    over(scene, two, one, { above: 1, down: 100, falling: true, heading: 1 })
    // The first touch, not a slower one after a bounce.
    scene.step()
    // exe: 0x4775B7 — the plain arm never asks whether it came to rest.
    expectThrownOff(scene, two, 1)
    expectUnmoved(scene, one, stood)
  })

  test('the bearing is a roll of the battle’s own', { tag: '@nodata' }, () => {
    const turned = (seed: number): number => {
      const scene = battle(seed)
      over(scene, scene.two, scene.one, { falling: true })
      scene.until(() => scene.throws(scene.two).length > 0, 'it was thrown off')
      return scene.two.heading
    }
    // exe: 0x477822 — one `rand()`.
    expect(turned(1)).toBe(turned(1))
    expect(new Set([1, 2, 3, 4].map(turned)).size).toBeGreaterThan(1)
  })
})

test.describe('R2 the pig under', () => {
  test('is the acting one: the point ends its turn', { tag: '@nodata' }, () => {
    const scene = battle()
    const { engine, game, acting, one, until } = scene
    const stood = { ...acting.position }
    over(scene, one, acting, { falling: true })
    until(() => scene.blows(acting).length > 0, 'it was landed on')
    expect(acting.position).toEqual(stood)
    expect(scene.throws(acting)).toEqual([])
    // exe: 0x467C56..0x467C6B — a cause 0 on the acting pig ends the turn.
    until(() => game.currentPig !== acting, 'the turn went')
    expect(game.currentPlayer).toBe(game.players[1])
    expect(engine.battle.aloft(acting)).toBe(false)
    expect(scene.blows(acting)).toEqual([1])
  })

  test('is walking home: the point ends its walk, and it throws nothing back', { tag: '@nodata' }, () => {
    const scene = battle()
    const { engine, one, two, until } = scene
    one.position = { x: WORLD_LIMIT + 900, y: 0, z: 256 }
    one.heading = -Math.PI / 2
    until(() => engine.walkHome.walking(one), 'it set off home')
    over(scene, two, one, { above: -1, down: 5, falling: true })
    until(() => scene.throws(two).length > 0, 'it was thrown off')
    expectThrownOff(scene, two, 0)
    // exe: 0x477874, 0x467C50 — before its own arm is asked (0x4A8B4C, 0x4A8B5D).
    expect(engine.walkHome.walking(one)).toBe(false)
    expect(scene.blows(one)).toEqual([1])
    expect(scene.blows(two)).toEqual([])
  })
})

test.describe('R3 a thrown pig that comes down on a head', () => {
  test('bounces on it, and is thrown off once it would come to rest', { tag: '@nodata' }, () => {
    const scene = battle()
    const { engine, one, two, until } = scene
    const stood = { ...one.position }
    const state = over(scene, two, one, { above: 1, down: 60 })
    until(() => (state.airborne?.vy ?? 0) < 0, 'it bounced')
    // exe: 0x4711D8, 0x471247 — 25 a frame or more: clip 39, and nothing for the other.
    scene.step()
    expect(engine.anim.wornBy(two).index).toBe(ANIM.BOUNCE)
    expect(scene.throws(two)).toEqual([])
    expect(scene.blows(one)).toEqual([])
    // exe: 0x4777F3 — under 25 it settles, and the settle throws it.
    until(() => scene.throws(two).length > 0, 'it was thrown off')
    expectThrownOff(scene, two, 0)
    expectUnmoved(scene, one, stood)
  })

  test('is thrown at the first touch, however fast, when it was launched getting up', { tag: '@nodata' }, () => {
    const scene = battle()
    const { engine, one, two, until } = scene
    engine.battle.fling(two, { vx: 0, vy: fromExeSpeed(5), vz: 0 })
    until(() => (engine.tumbles.flight(two)?.getUp ?? 0) > 0, 'it is getting up')
    over(scene, two, one, { above: 1, down: 60 })
    // The first touch, not a slower one after a bounce.
    scene.step()
    // exe: 0x4777F3 — `[pig+0x21D]`, still up from the settle before (0x471517).
    expectThrownOff(scene, two, 0)
    expect(scene.blows(one)).toEqual([1])
    // …and spent (0x477800).
    expect(scene.flight(two).airborne?.gettingUp).toBe(false)
  })
})

test.describe('R4 a side', () => {
  /** `pig` flying at `speed` a frame along +z into the back of `into`. */
  const into = (scene: Scene, pig: Pig, met: Pig, speed: number, up = 0): LocomotionState => {
    // Lower for one going up: a frame's first move is its whole speed (0x410DF3), and
    // it is the side that is to be met, not the top.
    pig.position = { x: met.position.x, y: up > 0 ? -40 : -120, z: met.position.z - 200 }
    scene.engine.battle.fling(pig, { vx: 0, vy: -fromExeSpeed(up), vz: fromExeSpeed(speed) }, false, false, { ...pig.position })
    scene.heard.length = 0
    return scene.flight(pig)
  }

  for (const name of ['two', 'acting'] as const) {
    test(`it bounces off, and the other stays (${name} flying)`, { tag: '@nodata' }, () => {
      const scene = battle()
      const { one } = scene
      const pig = scene[name]
      const stood = { ...one.position }
      const { health } = pig
      const state = into(scene, pig, one, 100)
      state.spin = 81
      scene.until(() => (state.airborne?.vz ?? 0) < 0, 'it came back off it')
      // exe: 0x411CC2..0x411D1F — the pig's own pair squared: 0.65 * 0.65 of it back,
      // less what a frame of the air has taken.
      const back = -(state.airborne?.vz ?? 0) / fromExeSpeed(100)
      expect(back).toBeGreaterThan(0.38)
      expect(back).toBeLessThanOrEqual(0.65 * 0.65)
      // exe: movement/flight-spin.md, 0x4776D2..0x4776DF.
      expect(state.spin).toBe(40)
      scene.step(5)
      expect(one.position).toEqual(stood)
      expect(scene.engine.battle.aloft(one)).toBe(false)
      expect(scene.throws(one)).toEqual([])
      expect([...scene.blows(one), ...scene.blows(pig)]).toEqual([])
      expect(pig.health).toBe(health)
    })
  }

  for (const [name, speed, up, cost] of [
    ['over 250 a frame it costs the thrown pig its points', 300, 0, SLAM],
    ['…not at 250 or less', 240, 0, 0],
    ['…nor on the way up, more along than up', 300, 100, 0]
  ] as const) {
    test(name, { tag: '@nodata' }, () => {
      const scene = battle()
      const { one, two } = scene
      const health = [one.health, two.health]
      const state = into(scene, two, one, speed, up)
      scene.until(() => (state.airborne?.vz ?? 0) < 0, 'it came back off it')
      // exe: 0x4776E5..0x477713 — the fall's own charge at 250 (635 of 128ths,
      // lib/game/falling.ts), the flying pig's alone, and never on a contact whose
      // class is grazing: the class is of the one met's velocity less the flyer's
      // (0x407976..0x40799B), so only a flyer level or going up can graze one at rest.
      expect(health[1] - two.health).toBeCloseTo(cost, 6)
      expect(one.health).toBe(health[0])
    })
  }

  test('…nor level', { tag: '@nodata' }, () => {
    const scene = battle()
    const { one, two } = scene
    const health = [one.health, two.health]
    const state = into(scene, two, one, 300)
    if (state.airborne === null) throw new Error('it is not in the air')
    state.airborne.vy = LEVEL_IN_A_FRAME
    scene.step()
    expect(state.airborne.vz, 'it came back off it').toBeLessThan(0)
    expect(Math.abs(state.airborne.vy), 'it was level').toBe(0)
    // exe: 0x4079D6 — rising is strictly over 0, so level is not it, and under
    // vx² + vz² it is grazing (0x407A2F..0x407A3A), which 0x4776EA lets off.
    expect([one.health, two.health]).toEqual(health)
  })
})

test.describe('R5 two in the air', () => {
  for (const [name, slower] of [
    ['the later built runs into the earlier', false],
    ['the earlier built runs into the later', true]
  ] as const) {
    test(`they are two bodies: ${name}`, { tag: '@nodata' }, () => {
      const scene = battle()
      const { engine } = scene
      const [runner, ahead] = slower ? [scene.one, scene.two] : [scene.two, scene.one]
      ahead.position = { x: 0, y: -1500, z: 2000 }
      runner.position = { x: 0, y: -1500, z: 2000 - 170 }
      engine.battle.fling(ahead, { vx: 0, vy: 0, vz: 0 })
      engine.battle.fling(runner, { vx: 0, vy: 0, vz: fromExeSpeed(60) })
      scene.heard.length = 0
      scene.until(() => engine.battle.motion(ahead).vz > 0, 'they met')
      const [own, other] = [engine.battle.motion(runner).vz, engine.battle.motion(ahead).vz]
      // exe: 0x411D24..0x41204B — equal masses, e = 0.65 * 0.65: the one run into takes
      // (1 + e) / 2 of the speed, the runner keeps (1 - e) / 2.
      const e = 0.65 * 0.65
      expect(other / (own + other)).toBeCloseTo((1 + e) / 2, 1)
      expect(own / (own + other)).toBeCloseTo((1 - e) / 2, 1)
    })
  }

  for (const [name, falling, down] of [
    ['a plain fall onto the other', true, 40],
    ['a thrown pig slow enough to settle', false, 5]
  ] as const) {
    test(`neither is thrown off the other, nor loses a point: ${name}`, { tag: '@nodata' }, () => {
      const scene = battle()
      const { engine, one, two } = scene
      one.position = { x: 0, y: -1500, z: 2000 }
      engine.battle.fling(one, { vx: 0, vy: 0, vz: 0 })
      over(scene, two, one, { above: 1, down, falling })
      scene.until(() => engine.battle.motion(one).vy > engine.battle.motion(two).vy, 'they met')
      scene.step(10)
      // exe: 0x479AD4 — the gate refuses a body awake.
      expect([...scene.throws(one), ...scene.throws(two)]).toEqual([])
      expect([...scene.blows(one), ...scene.blows(two)]).toEqual([])
    })
  }

  test('over 250 a frame between them, not grazing, both are hurt', { tag: '@nodata' }, () => {
    const scene = battle()
    const { engine, one, two } = scene
    const health = [one.health, two.health]
    one.position = { x: 0, y: -1500, z: 2000 }
    engine.battle.fling(one, { vx: 0, vy: 0, vz: 0 })
    over(scene, two, one, { above: 1, down: 300 })
    scene.until(() => engine.battle.motion(one).vy > engine.battle.motion(two).vy, 'they met')
    // exe: 0x4776E5..0x47777A — the one contact, of the two's relative speed and class
    // (0x407976..0x407A44), is handed to both (0x4A8B4C, 0x4A8B5D), and the arm asks
    // nothing about the pig met: each FLYING one is charged for itself.
    expect(health[0] - one.health).toBeCloseTo(SLAM, 6)
    expect(health[1] - two.health).toBeCloseTo(SLAM, 6)
  })
})

test.describe('R6 no pig comes to rest standing on another', () => {
  for (const falling of [true, false]) {
    test(falling ? 'after a fall' : 'after a throw', { tag: '@nodata' }, () => {
      const scene = battle()
      const { engine, one, two } = scene
      over(scene, two, one, { above: 100, falling })
      let rested = false
      scene.until(() => {
        // exe: 0x4775B7, 0x4777F3 — every rest on a head ends in the throw.
        rested ||= engine.tumbles.flight(two)?.airborne === null && two.position.y < -1
        return !engine.tumbles.has(two)
      }, 'it came down')
      expect(rested).toBe(false)
      expect(two.position.y).toBeCloseTo(0, 6)
      const apart = Math.max(Math.abs(two.position.x - one.position.x), Math.abs(two.position.z - one.position.z))
      expect(apart).toBeGreaterThanOrEqual(160 - 1)
    })
  }

  test('one contact a frame of 40 ms, not one a step', { tag: '@nodata' }, () => {
    const scene = battle()
    const { one, two, flight } = scene
    over(scene, two, one, { above: 1, down: 60 })
    const steps = 60
    for (let k = 0; k < steps; k++) {
      // Held against its side, neither rising nor falling.
      const state = flight(two)
      Object.assign(state, { x: one.position.x, y: -100, z: one.position.z - 150, spin: 0x40000000 })
      if (state.airborne === null) throw new Error('it came down')
      Object.assign(state.airborne, { vx: 0, vy: 0, vz: fromExeSpeed(10) })
      const before = state.spin
      scene.step()
      if (state.spin !== before) scene.heard.push({ kind: 'flung', pig: -1, at: one.position, vx: 0, vy: 0, vz: 0 })
    }
    const touches = scene.heard.filter((event) => event.kind === 'flung' && event.pig === -1).length
    // exe: 0x407880 — the sweep asks once a frame, 25 in the second.
    expect(Math.abs(touches - (steps * STEP_SECONDS) / FRAME_SECONDS)).toBeLessThanOrEqual(1)
  })
})

test.describe('R7 two that come down touching each other', () => {
  // NOBBY, dead, and MONTY, as machine-soak's TWIN seed 3 left them in its turn 43
  // (#1736), at the least and the most of the speeds they went round and round.
  const NOBBY = { x: -11776, z: 11776 }
  const MONTY = { x: -11878, z: 11794 }

  /** Both on the ground, the dead one first and the other `lag` steps later, each going
   * `down` a frame. */
  const fallen = (scene: Scene, monty: Pig, down: number, lag: number): Pig[] => {
    const { engine, one, step } = scene
    const drop = (pig: Pig, { x, z }: typeof NOBBY): void => {
      pig.position = { x, y: 0, z }
      engine.battle.fling(pig, { vx: 0, vy: fromExeSpeed(down), vz: 0 }, false, false, { ...pig.position })
    }
    one.health = 0
    drop(one, NOBBY)
    step(lag)
    drop(monty, MONTY)
    return [one, monty]
  }
  const up = ({ engine, game }: Scene, pig: Pig): boolean =>
    pig === game.currentPig ? engine.battle.view().loco.airborne !== null : engine.tumbles.aloft(pig)

  for (const name of ['two', 'acting'] as const) {
    for (const lag of [0, 1]) {
      test(`slow, both are down in one frame (${name}, ${lag} steps after the dead one)`, { tag: '@nodata' }, () => {
        const scene = battle()
        const pigs = fallen(scene, scene[name], 9.6, lag)
        scene.step(Math.ceil(FRAME_SECONDS / STEP_SECONDS))
        // exe: 0x416896, 0x4076E6 — the ground is asked every frame a pig is up, pig in
        // the way or not, with the frame's last speed, 19 here (0x40A950, 0x410DF3);
        // 0x4711D8 — under 25 on free ground is the settle, 0x471350.
        expect(pigs.map((pig) => up(scene, pig))).toEqual([false, false])
      })

      test(`fast, both bounce and land (${name}, ${lag} steps after the dead one)`, { tag: '@nodata' }, () => {
        const scene = battle()
        const pigs = fallen(scene, scene[name], 37.5, lag)
        // exe: 0x411E94..0x411EA3 — two that do not close leave each other's speed alone;
        // 0x477740..0x477761 — each touch only takes off what a pig bounces with. So the
        // bounces of 25 and over (0x4711D8) run down.
        scene.until(() => !pigs.some((pig) => up(scene, pig)), 'both are down')
        const [nobby, monty] = pigs
        expect(nobby.position.y).toBeCloseTo(0, 6)
        expect(monty.position.y).toBeCloseTo(0, 6)
        expect([nobby.position.x, monty.position.x]).toEqual([NOBBY.x, MONTY.x])
      })
    }
  }
})
