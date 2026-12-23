// PHASE 002 (domain) — WHAT KNOCKS A LOOSENED PIECE OF SCENERY LOOSE besides what
// stands under it (a blast, a hull, a pig walking home), and what a loose piece does to
// a pig or a vehicle it meets. Pure.
//
// `[exe]` in the disasm repo: `objects/breakable-wake.md` (`[obj+0x89]`),
// `weapons/fire/blast-push-projectile.md` (the push), `objects/vehicle-touch.md` (the
// hull), `movement/pig-onhit.md` (the pig walking home), `movement/prop-meets-pig.md`
// (0x40FA10). lib/game/blast.ts, lib/game/battle/pieceBump.ts, lib/game/propBody.ts,
// lib/game/battle/loosePigs.ts.

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { sweepBurst } from '../src/lib/game/blast'
import type { BlastWorld, Charge } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { blastRadius } from '../src/lib/game/grenade'
import { createLocomotion } from '../src/lib/game/locomotion'
import { pigBoxOn } from '../src/lib/game/pigBox'
import { stepProp, wakeProp } from '../src/lib/game/propBody'
import type { AwakeBody, NearBody, PropBody } from '../src/lib/game/propBody'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'
import { looseField, record } from './looseField'

const flat = (): number => 0

test.describe('R4: a blast\'s push', () => {
  const HARD: Charge = { damage: 128, reach: 1024, force: 1600 }
  const blastWorld = (one: ReturnType<typeof looseField>): BlastWorld => ({
    pigs: () => [],
    targets: one.targets,
    present: () => true,
    training: false,
    loosen: one.woken.wake
  })
  const AT = { x: -300, y: -64, z: 0 }

  test('wakes a piece a hard hit has loosened, and pushes it as it pushes a pig', { tag: '@nodata' }, () => {
    const one = looseField([record(1, 0, 64, 0)])
    one.target(1)!.atRest = false
    sweepBurst(AT, HARD, blastWorld(one), () => {})
    expect(one.woken.awake()).toBe(1)
    const { velocity } = one.wake(1)
    // exe: 0x40A500 — force · (1 − 3d/4R) over its mass of 30 (0x48D2BF) along the
    // bearing, and twice that up.
    const push = (1600 * (1 - (3 * 300) / (4 * blastRadius(1024)))) / 30
    expect(velocity.x).toBeCloseTo(push, 6)
    expect(velocity.y).toBeCloseTo(-2 * push, 6)
    expect(velocity.z).toBeCloseTo(0, 9)
  })

  test('one as the map built it is hurt and stays where it is, even by the hit that loosens it', { tag: '@nodata' }, () => {
    // exe: 0x40A2C8 — `[obj+0x89]` must be 0 before the pump hands it the damage.
    const one = looseField([record(1, 0, 64, 0)])
    sweepBurst(AT, { ...HARD, damage: 30 * 128 }, blastWorld(one), () => {})
    expect(one.target(1)!.atRest).toBe(false)
    expect(one.target(1)!.health).toBeLessThan(60)
    expect(one.woken.awake()).toBe(0)
  })

  test('a gas pushes nothing', { tag: '@nodata' }, () => {
    // exe: 0x40A2FA — the wake flag of the gases' phantoms is 0.
    const one = looseField([record(1, 0, 64, 0)])
    one.target(1)!.atRest = false
    sweepBurst(AT, { ...HARD, force: 0 }, blastWorld(one), () => {})
    expect(one.woken.awake()).toBe(0)
  })

  test('with ten bodies awake it breaks', { tag: '@nodata' }, () => {
    // exe: 0x4A978E..0x4A9796.
    const one = looseField([record(1, 0, 64, 0), record(2, 0, 64, 300)], { awakeBodies: () => 10 })
    one.target(1)!.atRest = false
    sweepBurst(AT, HARD, blastWorld(one), () => {})
    expect(one.targets.map(({ id }) => id)).toEqual([2])
    // …and the rest of the sweep goes on.
    expect(one.target(2)!.health).toBeLessThan(60)
  })
})

test.describe('R5: a piece against a pig, by the numbers', () => {
  const ground = { height: () => 10000, normal: () => ({ x: 0, y: -1, z: 0 }), tileType: () => 0 }
  /** The speed that is `after` once a step has taken its drag and gravity (0x410DE0). */
  const before = (after: number): number => ((after - 10) * 128) / 127
  const UPRIGHT = { x: 0, y: 0, z: 0, w: 1 }

  const drop = (half: PropBody['half'], x: number, near: NearBody): PropBody => {
    // Its middle over the pig's head by its half and 40, and 60 a frame down.
    const body = wakeProp({ x, y: -320 - half[1] - 40, z: 0, turn: UPRIGHT }, half)
    body.velocity = { x: 0, y: before(60), z: 0 }
    expect(stepProp(body, [near], ground).bodies).toEqual([near])
    return body
  }

  test('onto a pig on its feet it alone bounces, with its own pair squared', { tag: '@nodata' }, () => {
    const pig: NearBody = { box: pigBoxOn({ x: 0, y: 0, z: 0 }), building: false }
    // exe: movement/prop-meets-pig.md § The numbers — a floor 1024 by 512 or so, e 0.16.
    expect(drop([512, 32, 512], 0, pig).velocity.y).toBeCloseTo(-9.6, 6)
    // …and half way to its edge it goes on down, turning.
    const aside = drop([512, 32, 512], 256, pig)
    expect(aside.velocity.y).toBeCloseTo(20.2, 1)
    expect(Math.abs(aside.spin.z)).toBeCloseTo(0.023, 3)
  })

  test('against a pig in the air both take the push', { tag: '@nodata' }, () => {
    for (const [friction, restitution, piece, pig] of [
      // exe: § The numbers — its first touch, e 0.26; from its eighth, e 0.02.
      [0.25, 0.65, 22.2, 37.8],
      [0.85, 0.05, 29.4, 30.6]
    ]) {
      const took: Parameters<AwakeBody['struck']>[] = []
      const awake: AwakeBody = {
        velocity: () => ({ x: 0, y: 0, z: 0 }),
        material: () => ({ friction, restitution }),
        struck: (...record) => void took.push(record)
      }
      const body = drop([64, 64, 64], 0, { box: pigBoxOn({ x: 0, y: 0, z: 0 }), building: false, awake })
      expect(body.velocity.y).toBeCloseTo(piece, 6)
      expect(took).toHaveLength(1)
      const [velocity, speed] = took[0]
      expect(velocity.y).toBeCloseTo(pig, 6)
      // exe: weapons/fire/contact-speed-and-class.md, 0x407A6C — the closing speed.
      expect(speed).toBeCloseTo(60, 6)
    }
  })
})

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))
/** Placed, and in games of one to four players. */
const PLACED = 0x3f

interface Scene {
  engine: Engine
  acting: Pig
  other: Pig
  heard: BattleEvent[]
  step: (count?: number) => void
}

/** The acting pig and one of the other side far off, among these records. */
/** The two pigs' own markers in the map's file. */
const ACTING = 50
const OTHER = 51

const battle = (...objects: MapObject[]): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: -8000, z: -8000, heading: 0, body: NO_BODY, record: ACTING },
      { x: 8000, z: 8000, heading: 0, body: NO_BODY, record: OTHER }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(30)
  heard.length = 0
  return { engine, acting: game.players[0].pigs[0], other: game.players[1].pigs[0], heard, step }
}

const target = ({ engine }: Scene, id: number) => engine.targets.find((one) => one.id === id)

/** Wake it in this battle, up in the air over the middle of the map. */
const hang = ({ engine }: Scene, id: number, up: number): PropBody => {
  const body = engine.woken.wake(id)
  if (body === null) throw new Error(`the piece ${id} did not wake`)
  body.x = 0
  body.y = -up
  body.z = 0
  body.from = { x: 0, y: -up, z: 0, turn: body.turn }
  return body
}

/** Step until the piece is on its way up, and answer how fast it came down. */
const untilItBounces = (one: Scene, body: PropBody): void => {
  for (let k = 0; body.velocity.y >= 0; k++) {
    if (k > 600) throw new Error('it never bounced')
    one.step()
  }
}

test.describe('R5: in a battle', () => {
  test('a pig on its feet under a falling piece is neither hurt nor moved', { tag: '@nodata' }, () => {
    const one = battle(record(1, 4000, 64, 0, { flags: PLACED }))
    const { other, engine } = one
    other.position = { x: 0, y: 0, z: 0 }
    const health = other.health
    const body = hang(one, 1, 1000)
    untilItBounces(one, body)
    // exe: 0x40FA2D..0x40FA9F — off its top, 320 up, and not off the ground.
    expect(-body.y - 64).toBeGreaterThan(280)
    one.step(30)
    expect(other.position).toEqual({ x: 0, y: 0, z: 0 })
    expect(other.health).toBe(health)
    expect(engine.battle.aloft(other)).toBe(false)
    expect(one.heard.some((event) => event.kind === 'flung')).toBe(false)
  })

  test('so is a parked vehicle, and the piece comes off its roof', { tag: '@nodata' }, () => {
    const tank = record(2, 0, 96, 0, { name: 'TANK', flags: PLACED, box: { x: 640, y: 384, z: 384 } }, 255)
    const one = battle(record(1, 4000, 64, 0, { flags: PLACED }), tank)
    const [hull] = one.engine.indoors.all()
    const was = { ...hull.box }
    const body = hang(one, 1, 1000)
    untilItBounces(one, body)
    expect(-body.y - 64).toBeGreaterThan(100)
    expect(hull.box).toEqual(was)
    expect(one.heard.some((event) => event.kind === 'damaged')).toBe(false)
  })

  test('a pig in the air is knocked away', { tag: '@nodata' }, () => {
    const one = battle(record(1, 4000, 64, 0, { flags: PLACED }))
    const { other, engine } = one
    other.position = { x: 0, y: -1500, z: 0 }
    engine.battle.fling(other, { vx: 0, vy: 0, vz: 0 })
    const flight = engine.tumbles.flight(other)!
    const spin = (flight.spin = 0.4)
    const body = hang(one, 1, 1600)
    body.x = -150
    body.velocity = { x: 60, y: 0, z: 0 }
    one.step(6)
    // exe: 0x40FFFF..0x410009 — `v − P/mB`; the spin halved (0x4776D2..0x4776DF) and,
    // FLYING, its pair stepped once a touch (0x477718..0x47777A).
    expect(flight.airborne!.vx * FRAME_SECONDS).toBeGreaterThan(20)
    expect(flight.spin).toBeLessThan(spin)
    expect(flight.bounciness.restitution).toBeLessThan(0.65)
    expect(body.velocity.x).toBeLessThan(40)
  })
})

/** The frame after its wake's on which the piece just woken in this battle is first heard
 * on the ground, held down on it far from everything. */
const firstThud = (one: Scene, id: number): number => {
  const body = one.engine.woken.wake(id)
  if (body === null) throw new Error(`the piece ${id} is not awake`)
  // The step of the wake was the first of the piece's clock.
  for (let steps = 2; steps < 60; steps++) {
    Object.assign(body, { x: 4000, y: -64 - 1, z: 4000, velocity: { x: 0, y: 100, z: 0 }, spin: { x: 0, y: 0, z: 0 } })
    one.step()
    if (one.heard.some(({ kind }) => kind === 'pieceThudded')) return Math.floor((steps * STEP_SECONDS) / FRAME_SECONDS + 1e-6)
  }
  throw new Error('it was never heard')
}

test.describe('R4: a bump', () => {
  const TANK = record(2, 0, 96, 0, { name: 'TANK', flags: PLACED, box: { x: 640, y: 384, z: 384 } }, 255)

  /** The acting pig at the keys of a TANK, and a piece ahead of its nose. */
  const drive = (loosened: boolean): Scene => {
    // Its record's yaw points it down the x axis (lib/game/recordTurn.ts).
    const one = battle(TANK, record(1, -700, 64, 0, { flags: PLACED }))
    const { acting, engine } = one
    const [hull] = engine.indoors.all()
    engine.indoors.seat(acting, hull, createLocomotion(engine.query, 0, 0, 0))
    target(one, 1)!.atRest = !loosened
    engine.battle.setIntent(1, 0, true)
    one.step(60)
    return one
  }

  test('a hull driven into a loosened piece shoves it 64 a frame, turning', { tag: '@nodata' }, () => {
    const one = drive(true)
    expect(one.engine.woken.awake()).toBe(1)
    const [piece] = one.engine.woken.drawn()
    // exe: 0x48EE0D — away from the hull's middle.
    expect(piece.x).toBeLessThan(-700 - 64)
    expect(Math.hypot(piece.turn.x, piece.turn.y, piece.turn.z)).toBeGreaterThan(0)
  })

  test('#813 R1: the piece is first heard by which of the two the map has first', { tag: '@nodata' }, () => {
    // exe: 0x4A8982 - the walk of the updates is in the map's order, and the drive wakes the
    // piece from the vehicle's (0x49E913): a piece behind it still has its own that frame.
    for (const [id, frame] of [[1, 5], [3, 4]]) {
      const one = battle(TANK, record(id, -700, 64, 0, { flags: PLACED }))
      const [hull] = one.engine.indoors.all()
      one.engine.indoors.seat(one.acting, hull, createLocomotion(one.engine.query, 0, 0, 0))
      target(one, id)!.atRest = false
      one.engine.battle.setIntent(1, 0, true)
      for (let k = 0; one.engine.woken.awake() === 0; k++) {
        if (k > 600) throw new Error('the hull never reached it')
        one.step()
      }
      expect(firstThud(one, id), `record ${id}`).toBe(frame)
    }
  })

  test('#813 R1: the hull that woke it is heard on it from the fourth frame, on either side', { tag: '@nodata' }, () => {
    for (const id of [1, 3]) {
      const one = battle(TANK, record(id, -700, 64, 0, { flags: PLACED }))
      const [hull] = one.engine.indoors.all()
      one.engine.indoors.seat(one.acting, hull, createLocomotion(one.engine.query, 0, 0, 0))
      target(one, id)!.atRest = false
      one.engine.battle.setIntent(1, 0, true)
      for (let k = 0; one.engine.woken.awake() === 0; k++) {
        if (k > 600) throw new Error('the hull never reached it')
        one.step()
      }
      const body = one.engine.woken.wake(id)!
      const heard = (): number => one.heard.filter(({ kind }) => kind === 'pieceThudded').length
      let steps = 0
      for (; heard() === 0; steps++) {
        if (steps > 60) throw new Error('it was never heard')
        // Held in the air across the hull's nose, its own way up and down.
        Object.assign(body, { x: hull.box.x - 320, y: -200, z: 0, velocity: { x: 0, y: -50, z: 0 }, spin: { x: 0, y: 0, z: 0 } })
        one.step()
      }
      // exe: 0x49E913, 0x48EE58 - the drive's own contact, over 3 updates of the piece.
      // The two clocks are a step apart, so the nearest frame.
      expect(Math.round((steps * STEP_SECONDS) / FRAME_SECONDS), `record ${id}`).toBe(4)
    }
  })

  test('one as it was built only stops the hull', { tag: '@nodata' }, () => {
    // exe: 0x48EBC6..0x48EBCE.
    const one = drive(false)
    expect(one.engine.woken.awake()).toBe(0)
    const [hull] = one.engine.indoors.all()
    expect(-hull.box.x).toBeLessThan(700 - 64 - 300)
    expect(-hull.box.x).toBeGreaterThan(100)
    expect(target(one, 1)!.health).toBe(60)
  })

  test('a pig walking home throws a piece whatever state it is in, for a point a frame', { tag: '@nodata' }, () => {
    // 256 high: one of 128 the pig steps up onto (`movement/step.md`, 0x4BD33C).
    const one = battle(record(1, WORLD_LIMIT + 150, 128, 256, { flags: PLACED, box: { x: 128, y: 256, z: 128 } }))
    const { engine, other } = one
    other.position = { x: WORLD_LIMIT + 400, y: 0, z: 256 }
    other.heading = -Math.PI / 2
    for (let k = 0; engine.woken.awake() === 0; k++) {
      if (k > 3600) throw new Error('the pig never reached it')
      one.step()
    }
    // exe: 0x4773BA..0x47740A, 0x47751F, 0x47752F — 64 a frame at 45 degrees along the
    // bearing from the pig, and a point.
    const { velocity } = engine.woken.wake(1)!
    expect(velocity.x).toBeCloseTo(-64 * Math.SQRT1_2, 1)
    expect(velocity.y).toBeCloseTo(-64 * Math.SQRT1_2, 1)
    expect(target(one, 1)!.health).toBe(59)
    expect(engine.walkHome.walking(other)).toBe(true)
  })

  test('#813 R1: a piece it throws is first heard by which of the two the map has first', { tag: '@nodata' }, () => {
    // exe: 0x46B753 - the walk hands its contacts out inside the pig's own update.
    for (const [id, frame] of [[1, 5], [OTHER + 1, 4]]) {
      const one = battle(record(id, WORLD_LIMIT + 150, 128, 256, { flags: PLACED, box: { x: 128, y: 256, z: 128 } }))
      one.other.position = { x: WORLD_LIMIT + 400, y: 0, z: 256 }
      one.other.heading = -Math.PI / 2
      for (let k = 0; one.engine.woken.awake() === 0; k++) {
        if (k > 3600) throw new Error('the pig never reached it')
        one.step()
      }
      expect(firstThud(one, id), `record ${id}`).toBe(frame)
    }
  })
})
