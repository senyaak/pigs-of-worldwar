// PHASE 002 (domain) — WHAT A TOUCH DOES TO A PICKUP UNDER ITS PARACHUTE: a drum is
// tossed and rings (#1851), and a blast's touch cuts the canopy, a gas's and a heal's too
// (#1631). Pure, no Electron, no installation: the whole headless battle on flat ground.
//
// `[exe]` `objects/vehicle-touch.md` § Under its parachute, `movement/walk-contacts.md`,
// `weapons/fire/phantom-sweep.md` (the disasm repo). lib/game/drumToss.ts,
// lib/game/sweptPickups.ts, lib/game/pickupDamage.ts. A crate met under its parachute is
// unit/cratesMet.spec.ts's, a drum on the ground unit/hullTouches.spec.ts's.

import { expect, test } from '@playwright/test'

import type { Bone } from '../src/lib/formats/hir'
import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { HOME_THROW_DAMAGE } from '../src/lib/game/battle/homeThrow'
import { tossDrum } from '../src/lib/game/drumToss'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Vec } from '../src/lib/game/orientedBox'
import { DropLift } from '../src/lib/game/parachute'
import { PickupModel } from '../src/lib/game/pickupModel'
import { SKILL } from '../src/lib/game/skills'
import { WORLD_LIMIT } from '../src/lib/game/terrain'
import type { Velocity } from '../src/lib/game/tumble'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain, terrainBlocks } from './fixture'
import { earsThat, noted } from './listening'
import type { Noted } from './listening'
import { record } from './looseField'

const TANK = 2
const MET = 40
/** A pickup's half-height (0x4643AF). */
const HALF = 96
/** One exe frame's steps of the engine's, and one over. */
const FRAME_STEPS = 4
const PLACED = 0x3f

const tank = record(TANK, 0, 96, 0, { name: 'TANK', flags: PLACED, box: { x: 640, y: 384, z: 384 } }, 255)
const pickup = (name: string, x = 0, z = 0): MapObject =>
  record(MET, x, HALF, z, {
    name,
    type: name === 'CRATE1' ? 67 : 393,
    contents: name === 'CRATE1' ? { weapon: 1, amount: 2 } : null,
    flags: PLACED,
    box: { x: 192, y: 192, z: 192 }
  })

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

interface Scene {
  engine: Engine
  acting: Pig
  other: Pig
  heard: BattleEvent[]
  step(count?: number): void
  until(done: () => boolean, what: string): void
}

const field = (objects: MapObject[], { seed = 7, drop }: { seed?: number; drop?: DropLift } = {}): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: -8000, z: -8000, heading: 0, body: NO_BODY, drop },
      { x: 8000, z: 8000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const flat = (): number => 0
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => void heard.push(event))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: drop !== undefined },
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
      if (k >= 1800) throw new Error(`never ${what}: ${heard.map(({ kind }) => kind).join(' ')}`)
      step()
    }
  }
  step()
  heard.length = 0
  return { engine, acting: game.players[0].pigs[0], other: game.players[1].pigs[0], heard, step, until }
}

/** Sent down as a handover sends one: off the collision world until it lands. */
const send = ({ engine }: Scene, lift: number): void => {
  engine.scenery.obstacles.remove(MET)
  engine.airDrops.send(MET, -HALF, lift)
}

const count = ({ heard }: Scene, kind: BattleEvent['kind']): number => heard.filter((event) => event.kind === kind).length

const PICKUP_KINDS: ReadonlySet<BattleEvent['kind']> = new Set(['crateCut', 'crateThud', 'drumTossed', 'drumLit', 'crateBurst', 'crateLanded', 'crateStopped'])
/** What has become of the pickup, in order. */
const told = ({ heard }: Scene): BattleEvent['kind'][] => heard.flatMap(({ kind }) => (PICKUP_KINDS.has(kind) ? [kind] : []))

/** The speed of the one pickup awake, units a frame. */
const speedOf = ({ engine }: Scene): Vec => {
  const [one, ...others] = engine.wokenCrates.live()
  expect(others).toEqual([])
  return one.body.velocity
}

/** exe: 0x466747..0x46676E — 0x80 a frame at a pitch of 0x200, 45 degrees up. */
const expectTossed = ({ x, y, z }: Vec): void => {
  expect(Math.hypot(x, z)).toBeCloseTo(128 * Math.SQRT1_2, 6)
  expect(y).toBeCloseTo(-128 * Math.SQRT1_2, 6)
}

const stand = (pig: Pig): void => void Object.assign(pig.position, { x: 0, y: 0, z: 0 })

test.describe('#1851 a drum touched under its parachute', () => {
  for (const name of ['DRUM', 'DRUM2']) {
    test(`R1, R2 WHEN a pig touches a ${name} THEN it is tossed and rings, and nothing more`, { tag: '@nodata' }, () => {
      const one = field([pickup(name)])
      stand(one.other)
      send(one, 900)
      one.until(() => count(one, 'crateThud') > 0, 'touched')
      // exe: 0x4665CA, 0x466649, 0x46677D — the canopy, the thud, the ring, in that order.
      expect(told(one)).toEqual(['crateCut', 'crateThud', 'drumTossed'])
      expectTossed(speedOf(one))
      one.until(() => one.engine.wokenCrates.awake() === 0, 'down')
      // exe: 0x466913 — a pig on the ground arm returns.
      expect(told(one)).toEqual(['crateCut', 'crateThud', 'drumTossed', 'crateStopped'])
      const at = one.engine.scenery.at(MET)
      expect(Math.hypot(at?.x ?? 0, at?.z ?? 0), 'a good way off').toBeGreaterThan(400)
      expect(one.engine.scenery.obstacles.live().map(({ id }) => id)).toContain(MET)
    })
  }

  test('R1 the way it goes is the battle\'s own roll', { tag: '@nodata' }, () => {
    const way = (seed: number): number => {
      const one = field([pickup('DRUM')], { seed })
      stand(one.other)
      send(one, 900)
      one.until(() => count(one, 'drumTossed') > 0, 'tossed')
      const { x, z } = speedOf(one)
      return Math.atan2(x, z)
    }
    // exe: 0x466749 — rand & 0xFFF.
    expect(way(7)).toBe(way(7))
    expect(new Set([7, 8, 9, 10].map((seed) => way(seed).toFixed(3))).size).toBe(4)
  })

  test('R1 its ring is I_METAL at 40/100, at the drum', { tag: '@nodata' }, () => {
    const played: Noted[] = []
    createBattleAudio(earsThat((ask) => void played.push(noted(ask)))).listen({ kind: 'drumTossed', id: MET, at: { x: 0, y: 0, z: 0 } })
    // exe: 0x46677D — sound 29.
    expect(played).toEqual([{ name: 'I_METAL', gain: 0.4, rate: 1 }])
  })

  test('R1 a pig under a canopy of its own tosses it too, and keeps its canopy', { tag: '@nodata' }, () => {
    const one = field([pickup('DRUM', -8000, -8000)], { drop: DropLift.Pass })
    one.engine.scenery.obstacles.remove(MET)
    one.engine.airDrops.send(MET, one.acting.position.y, 1200)
    one.until(() => count(one, 'drumTossed') > 0, 'tossed')
    // exe: 0x4776B4 — a pickup the landing gate refuses leaves the canopy as it was.
    expect(one.engine.dropIn.underCanopy(one.acting)).toBe(true)
    expectTossed(speedOf(one))
  })

  test('R1, R2 WHEN it comes down on a vehicle THEN it is tossed and rings, and goes up', { tag: '@nodata' }, () => {
    const one = field([tank, pickup('DRUM')])
    send(one, 1500)
    one.until(() => count(one, 'crateBurst') > 0, 'gone up')
    expect(told(one)).toEqual(['crateCut', 'crateThud', 'drumTossed', 'crateBurst'])
    // exe: 0x4667ED → 0x46691B — the TNT's row (0x4652D1), where the touch was: over the hull.
    const blast = one.heard.find((event) => event.kind === 'blasted')
    expect(blast).toMatchObject({ effect: 0x59 })
    if (blast?.kind === 'blasted') expect(blast.at.y).toBeLessThan(-2 * HALF)
  })

  test('UNCHANGED: on the ground, or touched before, a pig does nothing to it', { tag: '@nodata' }, () => {
    const lying = field([pickup('DRUM')])
    stand(lying.other)
    lying.step(30)
    expect(told(lying)).toEqual([])

    const one = field([pickup('DRUM')])
    stand(one.other)
    send(one, 900)
    one.engine.airDrops.touched(MET)
    one.until(() => one.engine.airDrops.falling() === 0, 'down')
    // exe: 0x4665D6 lowers the flag, so 0x4665B8 goes to the ground arm.
    expect(count(one, 'drumTossed')).toBe(0)
  })

  test('R3 WHEN the pig walks home THEN the drum loses a point first, and its own toss is the one it flies by', { tag: '@nodata' }, () => {
    const order: string[] = []
    const speeds: Velocity[] = []
    const body = { id: MET, at: { x: 0, y: -500, z: 0, turn: { x: 0, y: 0, z: 0, w: 1 } }, half: [96, 96, 96] as const }
    const toss = (home: boolean): boolean =>
      tossDrum(
        MET,
        home,
        {
          model: () => PickupModel.Drum,
          parachuting: () => true,
          touched: () => void order.push('touched'),
          hit: (_id, amount) => void order.push(`hit ${amount}`),
          wokenCrates: () => ({ wake: () => void order.push('woken'), launch: (_id, by) => void speeds.push(by) }),
          bodyOf: () => ({ ...body, half: [...body.half] }),
          rand: () => {
            order.push('rand')
            return 0x7400
          }
        },
        () => void order.push('rang')
      )
    expect(toss(true)).toBe(true)
    // exe: 0x47752F — TakeDamage(0x80), the pig's arm ahead of the drum's (0x4A8B4C).
    expect(HOME_THROW_DAMAGE).toBe(0x80)
    expect(order).toEqual(['hit 128', 'touched', 'woken', 'rand', 'rang'])
    // exe: 0x466747..0x46676E — bearing 0x7400 & 0xFFF = 0x400, a quarter turn.
    expect(speeds).toHaveLength(1)
    expectTossed({ x: speeds[0].vx, y: speeds[0].vy, z: speeds[0].vz })
    expect(speeds[0].vz).toBeCloseTo(0, 6)
    order.length = 0
    toss(false)
    expect(order).toEqual(['touched', 'woken', 'rand', 'rang'])
  })

  test('R3 …and one left under a point by it is lit, as by any hit', { tag: '@nodata' }, () => {
    for (const home of [true, false]) {
      const one = field([pickup('DRUM', WORLD_LIMIT + 700, 256)])
      const { engine, other } = one
      // Nineteen of its twenty points, by the rows' 0x200 and 0x180 in 128ths (0x4641F5).
      const at = { x: WORLD_LIMIT + 700, y: -HALF, z: 256 - 200 }
      for (const gun of [9, 9, 9, 9, 12]) expect(engine.shots.release(gun, at, 0, 0, undefined)).toBe(true)
      one.step(12)
      expect(count(one, 'drumLit')).toBe(0)
      other.position = { x: (home ? WORLD_LIMIT : 0) + 700, y: 0, z: 256 }
      if (home) one.until(() => engine.walkHome.walking(other), 'on its way home')
      const body = engine.scenery.bodyOf(MET)
      if (body === null) throw new Error('no drum')
      engine.scenery.place({ ...body, at: { ...body.at, x: other.position.x, z: other.position.z } })
      send(one, 330)
      one.until(() => count(one, 'drumTossed') > 0, 'tossed')
      expect(engine.walkHome.walking(other)).toBe(home)
      // exe: 0x47752F, 0x464845..0x464895.
      expect(count(one, 'drumLit')).toBe(home ? 1 : 0)
      expectTossed(speedOf(one))
    }
  })
})

test.describe('#1696 R7 what a first touch under the canopy leaves', () => {
  for (const [what, objects, met] of [
    ['the ground', [pickup('CRATE1')], false],
    ['a pig', [pickup('CRATE1')], true],
    ['a hull', [tank, pickup('CRATE1')], false]
  ] as const) {
    test(`WHEN a crate meets ${what} THEN effect 6 puffs there, once`, { tag: '@nodata' }, () => {
      const one = field([...objects])
      if (met) stand(one.other)
      send(one, 900)
      const puffs: { x: number; y: number; z: number }[] = []
      const known = new Set<object>()
      one.until(() => {
        for (const effect of one.engine.effects.all()) {
          if (effect.dark.length === 0 || known.has(effect)) continue
          known.add(effect)
          puffs.push({ ...effect.at })
        }
        return one.engine.airDrops.falling() === 0 && puffs.length > 0
      }, 'down')
      const thud = one.heard.find((event) => event.kind === 'crateThud')
      if (thud?.kind !== 'crateThud') throw new Error('no first touch')
      // exe: 0x4663A0 → 0x4663CD on the ground, 0x4665F5 → 0x46661E on any body, whatever
      // it is: effect 6 at the crate's own point.
      expect(puffs).toEqual([thud.at])
      expect(one.heard.filter((event) => event.kind === 'crateThud')).toHaveLength(1)
    })
  }
})

test.describe('#1631 a blast that reaches a pickup under its canopy', () => {
  interface Sweeper {
    what: string
    skill: number
    /** What the bus says as it goes off. */
    kind: 'blasted' | 'gasPuffed'
    /** How far from the spot the pickup hangs over. */
    beside: number
  }
  const SWEEPS: readonly Sweeper[] = [
    { what: 'a grenade', skill: SKILL.GRENADE, kind: 'blasted', beside: 480 },
    { what: 'a poison cloud', skill: SKILL.POISON_GAS, kind: 'gasPuffed', beside: 200 },
    { what: 'a freeze cloud', skill: 24, kind: 'gasPuffed', beside: 200 },
    { what: 'a madness cloud', skill: 25, kind: 'gasPuffed', beside: 200 },
    { what: 'a heal', skill: SKILL.MEDICINE_BALL, kind: 'blasted', beside: 200 }
  ]

  /** The pickup hanging some 500 up as the thing goes off. */
  const sweptBy = (name: string, { skill, kind, beside }: Sweeper): Scene => {
    const one = field([pickup(name)])
    one.until(() => one.engine.grenades.all().length === 0, 'quiet')
    expect(one.engine.grenades.drop(skill, { x: -beside, y: -40, z: 0 }, 0, 0, 0)).not.toBeNull()
    if (kind === 'blasted') {
      one.until(() => {
        const [lob] = one.engine.grenades.all()
        return lob !== undefined && Number.isFinite(lob.fuse) && lob.fuse < 0.2
      }, 'about to go off')
    }
    send(one, 500)
    one.until(() => count(one, kind) > 0, 'gone off')
    expect(one.engine.airDrops.live()).toMatchObject([{ id: MET, parachuting: true, drop: { chute: true } }])
    return one
  }

  for (const how of SWEEPS) {
    test(`R1 WHEN ${how.what} reaches a crate THEN its canopy goes with its puff and its sound, and it falls, not thrown`, { tag: '@nodata' }, () => {
      const one = sweptBy('CRATE1', how)
      const [{ drop }] = one.engine.airDrops.live()
      const before = drop.vy
      one.step(FRAME_STEPS)
      // exe: 0x40A296 ahead of the gates, 0x4665CA, 0x46661E, 0x466649 — on the next frame;
      // a gas's and a heal's too, ids 0x5D..0x60 (0x489AAA..0x489AB3).
      expect(told(one)).toEqual(['crateCut', 'crateThud'])
      const [fell] = one.engine.airDrops.live()
      expect(fell.parachuting).toBe(false)
      expect(one.engine.wokenCrates.awake()).toBe(0)
      one.step(FRAME_STEPS)
      // exe: 0x4665DD — plain gravity from the cut, over the 1 a frame under a canopy.
      expect(drop.vy).toBeGreaterThan(before + 200)
      one.until(() => one.engine.airDrops.falling() === 0, 'down')
      expect(told(one)).toEqual(['crateCut', 'crateThud', 'crateLanded'])
      expect(one.engine.scenery.at(MET)).toEqual({ x: 0, y: -HALF, z: 0 })
    })
  }

  test('…and a DRUM the same way, neither tossed nor ringing', { tag: '@nodata' }, () => {
    for (const how of SWEEPS) {
      const far = how.skill === SKILL.GRENADE ? { ...how, beside: 850 } : how
      const one = sweptBy('DRUM', far)
      one.until(() => one.engine.airDrops.falling() === 0 && one.engine.wokenCrates.awake() === 0, 'down')
      // exe: 0x46664E..0x466663 — an effect is neither a pig nor a vehicle: 0x4667A0.
      expect(told(one), how.what).toEqual(['crateCut', 'crateThud', 'crateStopped'])
      expect(one.engine.scenery.at(MET), how.what).toMatchObject({ x: 0, z: 0 })
    }
  })

  test('…and its hurt comes after it: a drum near enough is lit, and goes up where it has got to', { tag: '@nodata' }, () => {
    const one = sweptBy('DRUM', { ...SWEEPS[0], beside: 200 })
    one.until(() => count(one, 'crateBurst') > 0, 'gone up')
    // exe: 0x4667CB..0x4667D3, 0x464887 — the touch's arm, then the falloff's points.
    expect(told(one).filter((kind) => kind !== 'crateStopped')).toEqual(['crateCut', 'crateThud', 'drumLit', 'crateBurst'])
  })

  test('UNCHANGED: a gas and a heal do nothing to one on the ground, and a blast throws it', { tag: '@nodata' }, () => {
    for (const { skill, kind, beside, what } of SWEEPS) {
      const one = field([pickup('CRATE1')])
      expect(one.engine.grenades.drop(skill, { x: -beside, y: -40, z: 320 }, 0, 0, 0)).not.toBeNull()
      one.until(() => count(one, kind) > 0, 'gone off')
      one.step(FRAME_STEPS)
      // exe: 0x40A2FA..0x40A30E — `[ph+0x50]`, `[ph+0x51]`.
      expect(one.engine.wokenCrates.awake(), what).toBe(skill === SKILL.GRENADE ? 1 : 0)
      expect(count(one, 'crateCut') + count(one, 'crateThud') + count(one, 'crateBurst')).toBe(0)
    }
  })
})
