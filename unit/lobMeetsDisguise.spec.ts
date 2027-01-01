// PHASE 002 (domain) — a thrown lob bounces off a hidden pig's DISGUISE, and a contact
// round or a missile goes off on it (#1838). Pure.
//
// `[exe]` weapons/fire/walk-into-lob.md § The lob against a decoy: the pig's body is out of
// the physics (0x47D3B0..0x47D3B6), and its disguise is a prop at rest with the box of its
// own model (objects/breakable-box.md): a CRATE4 192 × 192 × 256, a TREEG 192 × 704 × 192,
// a CACTUS 128 × 320 × 128, where the pig is 160 × 320 × 160. Speeds are the exe's units a
// frame.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GUIDED_EFFECT_ID } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { bodyMet } from '../src/lib/game/bodyTouch'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Lobbed } from '../src/lib/game/grenade'
import type { Decoy } from '../src/lib/game/hide'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { UNTURNED, bodyOf } from '../src/lib/game/projectileBody'
import { SKILL } from '../src/lib/game/skills'
import { ALONG_X, ALONG_Z, AT, from, hiddenAs } from './disguiseScene'
import type { Scene } from './disguiseScene'
import { terrain, terrainBlocks } from './fixture'
import { NO_CRATES, block, fieldOf } from './roundWorld'

const GRENADE = 19
/** A contact round armed as it is let go, and one that arms in five frames (exe: the rows'
 * +0x14, 0x438462). */
const BAZOOKA = 29
const ARTILLERY = 39
/** The sphere's middle over a lob's place (lib/game/lobFlight.ts, `lobLift`), and its
 * radius (exe: 0x4322AE). */
const LIFT = 63
const RADIUS = 64
/** Halfway up a crate. */
const LOW = 96

interface Range extends Scene {
  lobs: Lobs
  shot: Lobbed
  /** What the disguise was hurt for. */
  taken: number[]
  frames(count: number): void
  bursts(): Point[]
  clunks(): number[]
}

/** A lob of `skill`, its middle at `at`, sent at `speed` a frame past a pig hidden as
 * `model`; with `instead`, past that and no pig. */
const sent = (
  skill: number,
  model: Decoy['model'],
  at: Point,
  speed: Point,
  { heading = ALONG_Z, instead }: { heading?: number; instead?: Obstruction } = {}
): Range => {
  const scene = hiddenAs(model, heading)
  const taken: number[] = []
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => (instead === undefined ? [scene.pig] : []),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: instead ?? NO_OBSTACLES,
      mines: { tread: () => false, laid: () => [], put: () => null } as never,
      pose: NO_POSE,
      random: () => 0,
      disguises: { box: scene.hides.box, absorb: (_pig, amount) => void taken.push(amount) }
    },
    (event) => events.push(event)
  )
  const shot = lobs.drop(skill, skill === GRENADE ? { ...at, y: at.y + LIFT } : at, 0, 0, 0)
  if (shot === null) throw new Error(`skill ${skill} is not a lob`)
  Object.assign(shot, { vx: speed.x / FRAME_SECONDS, vy: speed.y / FRAME_SECONDS, vz: speed.z / FRAME_SECONDS })
  return {
    ...scene,
    lobs,
    shot,
    taken,
    frames(count) {
      for (let frame = 0; frame < count; frame++) lobs.update(FRAME_SECONDS)
    },
    bursts: () => events.flatMap((one) => (one.kind === 'blasted' ? [one.at] : [])),
    clunks: () => events.flatMap((one) => (one.kind === 'lobBounced' ? [one.volume] : []))
  }
}

test.describe('R1 a lob on its fuse bounces off the disguise', () => {
  /** Whether a grenade sent along +x, a unit in the frame, `off` short of touching this
   * far out comes back. */
  const turned = (model: Decoy['model'], reach: number, off: number, heading = ALONG_Z): boolean => {
    const one = sent(GRENADE, model, from(-(reach + RADIUS + off + 1), LOW, 0), { x: 1, y: 0, z: 0 }, { heading })
    one.frames(1)
    return one.shot.vx < 0
  }

  test('at the sides of its own box, turned as the pig stood', { tag: '@nodata' }, () => {
    // exe: objects/breakable-box.md, arms 0x48D307, 0x48D3A4; 0x404200 — the face and the
    // sphere's 64. The pig's own side is 80 out.
    for (const [model, reach, heading] of [
      ['CRATE4', 96, ALONG_Z],
      ['CRATE4', 128, ALONG_X],
      ['CACTUS', 64, ALONG_Z]
    ] as const) {
      expect(turned(model, reach, -0.1, heading), `${model}, ${reach} out`).toBe(true)
      expect(turned(model, reach, 0.1, heading), `${model}, past ${reach}`).toBe(false)
    }
  })

  test('at its own height: over a crate, where the pig would be, it flies on, and a tree stops it', { tag: '@nodata' }, () => {
    // exe: 0x47D31B..0x47D3A6 — a CRATE4's top is 192 up, a TREEG's 704, a pig's 320.
    for (const [model, up, back] of [
      ['CRATE4', 192 + RADIUS + 30, false],
      ['TREEG', 600, true]
    ] as const) {
      const one = sent(GRENADE, model, from(-250, up, 0), { x: 100, y: 0, z: 0 })
      one.frames(2)
      expect(one.shot.vx < 0, model).toBe(back)
    }
  })

  test('as off a prop of that size, which neither moves nor loses anything, and the fuse runs on', { tag: '@nodata' }, () => {
    const at = from(-(96 + RADIUS + 10), LOW, 0)
    const speed = { x: 20, y: 0, z: 30 }
    const one = sent(GRENADE, 'CRATE4', at, speed)
    const prop = sent(GRENADE, 'CRATE4', at, speed, {
      instead: fieldOf(
        block(5, { x: [AT.x - 96, AT.x + 96], y: [AT.y - 192, AT.y], z: [AT.z - 128, AT.z + 128] })
      )
    })
    const stood = structuredClone(one.hides.decoys())
    const { fuse } = one.shot
    const health = one.pig.health
    one.frames(1)
    prop.frames(1)
    // exe: 0x413192..0x4131EF — the response to a prop at rest.
    expect(one.shot.vx).toBeLessThan(0)
    for (const axis of ['vx', 'vy', 'vz'] as const) expect(one.shot[axis], axis).toBeCloseTo(prop.shot[axis], 9)
    // exe: 0x4382EB..0x43832D — the lobs are not among the kinds that hurt it; 0x438462.
    expect(one.taken).toEqual([])
    expect(one.hides.decoys()).toEqual(stood)
    expect(one.pig.health).toBe(health)
    expect(one.pig.hidden).toBe(true)
    expect(one.bursts()).toEqual([])
    expect(one.shot.fuse).toBeCloseTo(fuse - FRAME_SECONDS, 9)
  })
})

test('R2 it clunks at a speed over 10, more than 3 frames after its last clunk', { tag: '@nodata' }, () => {
  const clunks = (speed: number, since: number): number[] => {
    const one = sent(GRENADE, 'CRATE4', from(-(96 + RADIUS + speed / 2), LOW, 0), { x: speed, y: 0, z: 0 })
    one.shot.sinceClick = since
    one.frames(1)
    expect(one.shot.vx, 'it touched').toBeLessThan(0)
    return one.clunks()
  }
  // exe: 0x43837B..0x4383DA — at a tenth of the speed.
  expect(clunks(31, 4)).toEqual([3])
  expect(clunks(11, 4)).toEqual([1])
  expect(clunks(10, 4)).toEqual([])
  expect(clunks(31, 3)).toEqual([])
})

test.describe('R3 a contact round', () => {
  /** Where the bazooka's rocket, flown along +z this far aside of the disguise's middle
   * and this high, went off, along z from that middle: null for not at all. */
  const flown = (model: Decoy['model'], aside: number, up: number): number | null => {
    const one = sent(BAZOOKA, model, from(aside, up, -900), { x: 0, y: 0, z: 100 })
    for (let frame = 0; frame < 16 && one.bursts().length === 0; frame++) {
      // Level: its drop is not what is asked here.
      one.shot.vy = 0
      one.frames(1)
    }
    return one.bursts().length === 0 ? null : one.bursts()[0].z - AT.z
  }

  test('goes off at the disguise\'s box and never at the pig\'s', { tag: '@nodata' }, () => {
    // exe: 0x438462..0x43847B, 0x47D3B6; the round's box is 64 × 128 × 64 along its flight
    // (0x4322A2): 32 to its side, 64 ahead.
    const at = flown('CRATE4', 126, LOW)
    if (at === null) throw new Error('it flew by the crate')
    expect(at).toBeGreaterThanOrEqual(-(128 + 64) - 1)
    expect(at).toBeLessThan(-(128 + 64) + 100)
    expect(flown('CRATE4', 130, LOW)).toBeNull()
    // The pig's side is 80 out and its head 320 up.
    expect(flown('CRATE4', 0, 260), 'over the crate, where the pig would be').toBeNull()
    expect(flown('CACTUS', 94, LOW)).not.toBeNull()
    expect(flown('CACTUS', 100, LOW), 'past the cactus, where the pig would be').toBeNull()
  })

  test('still arming passes on, and a charge that comes down on one is stilled there', { tag: '@nodata' }, () => {
    // exe: 0x438462 — state 2 alone.
    const young = sent(ARTILLERY, 'CRATE4', from(0, 250, 0), { x: 0, y: 0, z: 1 })
    young.frames(3)
    expect(young.bursts()).toEqual([])
    // exe: 0x4384DF — on top of what it touched, a CRATE4's 192.
    const charge = sent(SKILL.TNT, 'CRATE4', from(0, 400, 0), { x: 0, y: 0, z: 0 })
    for (let frame = 0; frame < 40 && !charge.shot.resting; frame++) charge.frames(1)
    expect(charge.shot.resting).toBe(true)
    expect(charge.shot.y).toBeLessThanOrEqual(-192)
    expect(charge.shot.y).toBeGreaterThan(-192 - 35)
    expect(charge.bursts()).toEqual([])
  })
})

test.describe('R4 a missile', () => {
  test('GUIDED and HOMING are met by the disguise\'s box, and not by the pig\'s', { tag: '@nodata' }, () => {
    const { pig, hides } = hiddenAs('CRATE4', ALONG_Z)
    const bodies = { obstacles: NO_OBSTACLES, crates: NO_CRATES, pigs: () => [pig], disguises: hides }
    // exe: 0x438481; both are boxes of 64 (0x43225C), so 32 past each face.
    for (const kind of [34, 35] as const) {
      for (const [at, met] of [
        [from(127.9, LOW, 0), true],
        [from(128.1, LOW, 0), false],
        [from(0, LOW, 159.9), true],
        [from(0, 192 + 31.9, 0), true],
        [from(0, 192 + 32.1, 0), false]
      ] as const) {
        expect(bodyMet(bodyOf(kind, at, UNTURNED), at, bodies), `kind ${kind} at ${JSON.stringify(at)}`).toBe(met)
      }
    }
  })

  /** A guided missile launched level at this height toward a pig hidden as a crate, in
   * the whole engine: how far along its way it went off, or null when it flew past. */
  const launched = (up: number, ahead: number): number | null => {
    const game = new Game({
      players: [
        { name: 'OURS', pigNames: ['FIRER'] },
        { name: 'THEIRS', pigNames: ['SPY'] }
      ],
      spawns: [
        { x: 0, z: 0, body: NO_BODY },
        { x: 8000, z: 8000, body: NO_BODY }
      ]
    })
    const [firer] = game.players[0].pigs
    const [spy] = game.players[1].pigs
    const bus = createBus()
    const bursts: Point[] = []
    bus.on((event) => {
      if (event.kind === 'blasted' && event.effect === GUIDED_EFFECT_ID) bursts.push(event.at)
    })
    const engine = createEngine({
      world: {
        game,
        blocks: terrainBlocks(() => 0),
        terrainArt: [],
        objects: [],
        clips: [],
        skeleton: [],
        map: 'SPEC',
        parachutes: false
      },
      bus,
      onChanged: () => {},
      query: terrain(() => 0),
      pose: { boneToWorld: () => ({ x: 0, y: -up, z: 0 }) }
    })
    expect(engine.guided.launch(firer, 0)).toBe(true)
    const born = engine.guided.state().missile
    if (born === null) throw new Error('no missile')
    const speed = Math.hypot(born.vx, born.vz)
    Object.assign(spy.position, { x: born.x + (born.vx / speed) * ahead, y: 0, z: born.z + (born.vz / speed) * ahead })
    expect(engine.hides.concealNow(spy)).toBe(true)
    // No prop on the map: the crate (exe: weapons/espionage.md).
    expect(engine.hides.decoys()[0].model).toBe('CRATE4')
    const past = (): boolean => {
      const one = engine.guided.state().missile
      return one === null || Math.hypot(one.x - born.x, one.z - born.z) > 2 * ahead
    }
    for (let step = 0; step < 400 && !past(); step++) engine.update(STEP_SECONDS)
    return bursts.length === 0 ? null : Math.hypot(bursts[0].x - born.x, bursts[0].z - born.z)
  }

  test('a guided one flown into it goes off there, and one over the crate flies on', { tag: '@nodata' }, () => {
    const at = launched(LOW, 1500)
    if (at === null) throw new Error('it flew through the crate')
    expect(at).toBeGreaterThan(1500 - 400)
    expect(at).toBeLessThan(1500)
    // exe: 0x47D3B6 — at 270 up it is clear of the crate's 192 and in the pig's 320.
    expect(launched(270, 1500)).toBeNull()
  })
})
