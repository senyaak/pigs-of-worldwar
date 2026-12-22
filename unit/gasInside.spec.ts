// A GAS CLOUD AND A PIG INSIDE (#809) — no cloud reaches a pig in a building or a
// vehicle, on its way in or on a jetpack's ride, and the mount takes nothing
// from one either. In a whole headless engine on fixture ground, the canisters
// the engine's own; what a cloud does to a pig outside is unit/gas.spec.ts.
//
// `[exe]`, the disasm repo: `weapons/gas-inside.md` — a cloud touches by one
// sweep (0x48A587), whose candidates leave out every body with bit 0 of
// `[body+0x44]` (0x406A3F), and the handlers of the two mounts return on a
// cloud's id (0x49C68A, 0x4406E0).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import type { BodyExtent } from '../src/lib/game/body'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { fromExeFrames } from '../src/lib/game/ballistics'
import { GAS_OPEN_FRAMES } from '../src/lib/game/gas'
import { createLocomotion } from '../src/lib/game/locomotion'
import type { Point } from '../src/lib/game/pose'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
/** Every clip 20 frames long but the doorway's clip 7, which is 54
 * (`anim/moment-sounds.md`), so a cloud can come in the middle of a climb. */
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, (_, index) => {
  const frameCount = index === INOUT_CLIP ? 54 : 20
  return { frameCount, rotations: new Float32Array(frameCount * BONE_FLOATS) }
})

/** A pig's body point is half its box's 320 over its feet (0x466F19). */
const BODY: BodyExtent = { footOffset: 160 }

const GRENADE = 19
/** Every skill that lets a cloud go: the three canisters, effects 0x5D, 0x5F and
 * 0x5E, and the BIG_GUN's shell, 0x5E again (`weapons/gas.md`). */
const GASES = [
  { what: '24 FREEZE', skill: 24 },
  { what: '25 MADNESS', skill: 25 },
  { what: '26 POISON', skill: 26 },
  { what: '41 GAS SHELL', skill: 41 }
] as const

const MOUNTS = ['TANK', 'CARRY', 'SHELTER', 'PILLBOX', 'BIG_GUN'] as const
type MountName = (typeof MOUNTS)[number]

/** A mount standing on the ground at (0, 0), whole: no health of its own in its
 * record's field 12 (0x4A6179, lib/game/targets.ts `ownHealth`). */
const mount = (name: MountName): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: 192,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields: Array.from({ length: 32 }, (_, at) => (at === 12 ? 0xff : 0))
  }) as unknown as MapObject

/** Where the gas is let go: on the ground beside the mount, 380 from the pig in
 * it and 320 from the friend, both within a cloud's 512
 * (`weapons/gas.md` § The touch). */
const BESIDE: Point = { x: 380, y: -40, z: 0 }
const FRIEND_X = 700

interface Scene {
  engine: Engine
  /** The acting pig, 600 off the mount and facing it. */
  pig: Pig
  /** On its feet past the gas. */
  friend: Pig
  heard: BattleEvent[]
  enter: () => void
  step: (count?: number) => void
  until: (what: string, done: () => boolean, limit?: number) => void
  gone: () => boolean
}

/** Enough to live through everything here. */
const HEALTH = 5000

const scene = (name: MountName = 'SHELTER'): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pig', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 600, z: 0, heading: -Math.PI / 2, body: BODY },
      { x: FRIEND_X, z: 0, heading: 0, body: BODY },
      { x: -9000, z: -9000, heading: 0, body: BODY }
    ]
  })
  game.cutTurnStart()
  const [pig, friend] = game.players[0].pigs
  pig.health = HEALTH
  friend.health = HEALTH
  const flat = (): number => 0
  const query = terrain(flat)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(2)
  return {
    engine,
    pig,
    friend,
    heard,
    enter: () => {
      const at = createLocomotion(query, pig.position.x, pig.position.z, pig.heading)
      engine.indoors.seat(pig, engine.indoors.all()[0], at)
    },
    step,
    until: (what, done, limit = 1000) => {
      for (let k = 0; k < limit && !done(); k++) step()
      expect(done(), what).toBe(true)
    },
    gone: () => heard.some((event) => event.kind === 'gasPopped')
  }
}

const release = ({ engine }: Scene, skill: number, at: Point = BESIDE): void =>
  expect(engine.grenades.drop(skill, at, 0, 0, 0)).not.toBeNull()

const puffs = ({ heard }: Scene): number => heard.filter((event) => event.kind === 'gasPuffed').length

/** What a cloud can leave on a pig. */
enum Taken {
  Points = 'points',
  Number = 'the number over it',
  Sneeze = 'the sneeze',
  Poison = 'the poison bit',
  Freeze = 'the freeze bit',
  Madness = 'the madness bit'
}

/** …and what `pig` has had of it. */
const taken = ({ engine, heard }: Scene, pig: Pig): Taken[] => {
  const had: Taken[] = []
  if (pig.health !== HEALTH) had.push(Taken.Points)
  if (heard.some((event) => event.kind === 'damaged' && event.pig === pig.id)) had.push(Taken.Number)
  if (heard.some((event) => event.kind === 'gassed' && event.pig === pig.id)) had.push(Taken.Sneeze)
  if (engine.poison.poisoned(pig)) had.push(Taken.Poison)
  if (engine.freeze.frozen(pig)) had.push(Taken.Freeze)
  if (engine.madness.mad(pig)) had.push(Taken.Madness)
  return had
}

test.describe('R1 no cloud reaches a pig that is out of the physics', () => {
  for (const { what, skill } of GASES) {
    for (const name of ['TANK', 'SHELTER'] as const) {
      test(`WHEN the clouds of ${what} cover a ${name} with a pig inside THEN the pig takes nothing, the one beside it does, and the mount stays put`, { tag: '@nodata' }, () => {
        const one = scene(name)
        const { engine, pig, friend, until } = one
        one.enter()
        const stood = { ...engine.indoors.all()[0].box }
        release(one, skill)
        until('the gas is spent', one.gone)
        // exe: weapons/gas-inside.md, 0x406A3F — a body with bit 0 of
        // `[body+0x44]` is no candidate of a sweep; the IN arms and the loader's
        // boarding raise it (0x46A0ED, 0x46A3F4, 0x47D717..0x47D723).
        expect(taken(one, pig)).toEqual([])
        expect(taken(one, friend), 'the same clouds, on its feet').not.toEqual([])
        // exe: weapons/gas-inside.md § A mad pig inside: no case — so nothing
        // drives its carrier once the canister is done (0x46AA4D, 0x46AA68).
        one.step(120)
        expect(engine.indoors.inside(pig), 'still inside').not.toBeNull()
        expect(engine.indoors.all()[0].box).toEqual(stood)
        expect(taken(one, pig)).toEqual([])
      })
    }
  }

  test('WHEN the clouds come over a pig climbing in THEN it takes nothing, and it goes in', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, pig, friend, until } = one
    engine.battle.action(ActionPress.DoorOrPutAway)
    one.step()
    expect(engine.battle.climbingIn(pig), 'climbing').toBe(true)
    release(one, 26)
    until('a cloud is out', () => puffs(one) > 0)
    // exe: objects/climb-hit.md § When the arm can run — the IN arm raises the bit
    // as its last write (0x46A3F4), and the sweep leaves the body out (0x406A3F).
    expect(engine.battle.climbingIn(pig), 'the cloud came in the climb').toBe(true)
    expect(taken(one, friend)).not.toEqual([])
    until('in', () => engine.indoors.inside(pig) !== null)
    until('the gas is spent', one.gone)
    expect(taken(one, pig)).toEqual([])
  })

  test('WHEN a cloud comes over a pig on a jetpack\'s ride THEN the rider takes nothing', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, pig, friend, until } = one
    release(one, 26)
    // To the step before the first cloud (0x4365BA).
    one.step(Math.floor(fromExeFrames(GAS_OPEN_FRAMES) / STEP_SECONDS) - 2)
    expect(puffs(one)).toBe(0)
    expect(engine.jetpack.begin(pig, Math.PI / 4)).toBe(true)
    until('a cloud is out', () => puffs(one) > 0)
    // It has hardly left the ground: the cloud has it within its 512.
    expect(Math.abs(pig.position.x - BESIDE.x)).toBeLessThan(500)
    expect(Math.abs(pig.position.y - BESIDE.y)).toBeLessThan(500)
    expect(engine.jetpack.rides(pig), 'on the pack').toBe(true)
    // exe: 0x47C877 — the take-off raises the bit for the whole ride.
    expect(taken(one, pig)).toEqual([])
    expect(taken(one, friend)).not.toEqual([])
  })

  test('WHEN a pig comes out into a canister still at work THEN its next cloud is the pig\'s first of the throw', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, pig, until } = one
    one.enter()
    release(one, 26)
    until('four clouds', () => puffs(one) >= 4)
    expect(taken(one, pig)).toEqual([])
    engine.indoors.leave(pig)
    pig.position = { x: BESIDE.x + 200, y: 0, z: 0 }
    const out = puffs(one)
    until('one more', () => puffs(one) > out)
    // exe: weapons/gas.md § The touch — the throw's mask `[pig+0x3B1]` is written
    // by the touch alone (0x477B5C), which a pig inside never had: the fifteen
    // (0x477B4D..0x477B59) are paid now, and once.
    expect(pig.health).toBe(HEALTH - 15)
    expect(engine.poison.poisoned(pig)).toBe(true)
    until('the gas is spent', one.gone)
    expect(pig.health).toBe(HEALTH - 15)
  })

  test('WHEN the last cloud is already hanging there THEN a pig that comes out into it takes nothing', { tag: '@nodata' }, () => {
    const one = scene()
    const { engine, pig, until } = one
    one.enter()
    release(one, 26)
    until('the gas is spent', one.gone)
    one.step()
    engine.indoors.leave(pig)
    pig.position = { x: BESIDE.x + 200, y: 0, z: 0 }
    // exe: 0x48A580..0x48A593 — a cloud sweeps once, at its first update, and what
    // is seen after that touches nobody. It is drawn for 30 pictures
    // (`effects/gas-cloud.md`), 72 steps.
    one.step(72)
    expect(taken(one, pig)).toEqual([])
  })
})

/** What a mount has taken: a number over it, a clang, or its end. */
const mountTook = ({ heard }: Scene): BattleEvent[] =>
  heard.filter(
    (event) => (event.kind === 'damaged' && event.pig === undefined) || event.kind === 'clanged' || event.kind === 'wrecked'
  )

test.describe('R2 a cloud does nothing to the vehicle or the building', () => {
  for (const name of MOUNTS) {
    test(`WHEN the clouds of every gas cover a ${name} THEN it takes no damage and does not clang`, { tag: '@nodata' }, () => {
      for (const { what, skill } of GASES) {
        const one = scene(name)
        one.enter()
        const whole = one.engine.snapshot().pigs.find((shot) => shot.id === one.pig.id)?.housing?.health
        expect(whole).toBeGreaterThan(0)
        release(one, skill)
        one.until('the gas is spent', one.gone)
        one.step(5)
        // exe: 0x49C68A..0x49C692 (`Vehicle::OnHit`), 0x4406E0..0x4406E8 (the
        // building's) — an effect of id 0x5C..0x61 returns before the falloff, the
        // damage and the clang; the clouds are 0x5D, 0x5E and 0x5F.
        expect(mountTook(one), what).toEqual([])
        expect(one.engine.snapshot().pigs.find((shot) => shot.id === one.pig.id)?.housing?.health, what).toBe(whole)
      }
    })

    test(`UNCHANGED: a grenade going off at the same spot hurts the ${name}`, { tag: '@nodata' }, () => {
      const one = scene(name)
      one.enter()
      release(one, GRENADE)
      one.until('it went off', () => one.heard.some((event) => event.kind === 'blasted'))
      expect(mountTook(one).some((event) => event.kind === 'damaged')).toBe(true)
    })
  }
})
