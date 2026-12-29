// PHASE 002 (domain) — A ROUND HURTS A BUILDING, AND A BLADE NEVER DOES (#800).
// Pure, no Electron, no installation.
//
// `[exe]` `objects/building-hits.md` in the disasm repo: a round that ends on a
// building takes its row's damage whole off it from its own side
// (`Projectile::OnHit` 0x4381F0, the call 0x43832D into the building's TakeDamage
// 0x43F6C0), with the number and I_BUILD and no clang; enough of them break it as a
// blast does (`objects/buildings.md` § The update's dead arm). A blade's strike
// (0x475A00) walks the pigs and the training dummies and nothing else.
// lib/game/bullets.ts, lib/game/droplet.ts, lib/game/wreck.ts and
// lib/game/buildingWreck.ts. The blast's half is unit/wreck.spec.ts.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { settling } from '../src/lib/game/battle/waits'
import type { BlastWorld } from '../src/lib/game/blast'
import { NO_BODY } from '../src/lib/game/body'
import { wreckBuildings } from '../src/lib/game/buildingWreck'
import { createBullets } from '../src/lib/game/bullets'
import type { Bullets } from '../src/lib/game/bullets'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DROPLET } from '../src/lib/game/grenade'
import { createHulls } from '../src/lib/game/hullDamage'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building, Indoors } from '../src/lib/game/indoors'
import { createLobs } from '../src/lib/game/lobs'
import { ObstacleField, boxOf } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point } from '../src/lib/game/pose'
import { seeded } from '../src/lib/game/random'
import { SKILL } from '../src/lib/game/skills'
import { createStrikes } from '../src/lib/game/strikes'
import { targetsOf } from '../src/lib/game/targets'
import { createWrecks } from '../src/lib/game/wreck'
import type { Wrecks } from '../src/lib/game/wreck'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain, terrainBlocks } from './fixture'
import { heldRig } from './launchHoldFixture'
import type { HeldRig } from './launchHoldFixture'
import { earsThat, noted } from './listening'
import { record } from './looseField'
import { stillCore } from './stillCore'

/** 15 ROCKET LAUNCHER, kind 0x2E. */
const ROCKET = 15
const ID = 9
/** Where it stands: its middle 300 over flat ground, its box 512 a side. */
const AT: Point = { x: 3000, y: -300, z: 0 }
const buildingOf = (name: string): MapObject =>
  // Field 12 at 255: the row's own health (`objects/name-table.md` § A record may
  // carry its own health).
  record(ID, AT.x, -AT.y, AT.z, { name, box: { x: 512, y: 512, z: 512 } }, 255)

interface Field {
  held: HeldRig
  bullets: Bullets
  wrecks: Wrecks
  world: BlastWorld & { buildings: Wrecks }
  indoors: Indoors
  mount: Building
  box: Obstacle
  inside: Pig
  events: BattleEvent[]
  emit: (event: BattleEvent) => void
  /** What the building has left, in points; none once it is off the map. */
  left: () => number[]
}

/** One building with a pig sitting in it, and the bullets that meet it. */
const field = (name: string): Field => {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const objects = [buildingOf(name)]
  const obstacles = new ObstacleField(objects)
  const held = heldRig(obstacles)
  const [inside] = new Game({
    players: [{ name: 'A', pigNames: ['in'] }],
    spawns: [{ x: AT.x, z: AT.z, heading: 0 }]
  }).players[0].pigs
  inside.health = 100
  const pigs = (): Pig[] => [inside]
  const indoors = createIndoors(objects, emit, () => 0)
  const [mount] = indoors.all()
  // The footing it walked in on is not read by a wreck.
  indoors.seat(inside, mount, { x: AT.x, y: 0, z: AT.z, heading: 0 } as never)
  const hulls = createHulls({ objects, mounts: () => indoors.all() }, emit)
  const wrecks = createWrecks(
    {
      objects,
      pigs,
      random: seeded(7),
      inside: (pig) => indoors.inside(pig) !== null,
      firing: (id) => held.holds.missesMount(id),
      mounts: () => indoors.all(),
      evict: (id) => indoors.remove(id),
      setDown: (pig, origin) => {
        pig.position = { x: origin.x, y: origin.y + pig.body.footOffset, z: origin.z }
      },
      hulls,
      ambient: { standing: () => [], blasted: () => {} },
      revive: () => {},
      patches: SHIPPED_PATCHES
    },
    emit
  )
  const world = { pigs, targets: [], present: () => true, training: false, fling: () => {}, buildings: wrecks }
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles,
      mines: { tread: () => false },
      holds: held.holds,
      // Level with the building's middle and well short of it.
      pose: { boneToWorld: () => ({ x: AT.x, y: AT.y, z: -1000 }) },
      random: () => 0.5,
      hulls,
      buildings: wrecks
    },
    emit
  )
  const box = boxOf(objects[0])
  return { held, bullets, wrecks, world, indoors, mount, box, inside, events, emit, left: () => wrecks.standing.map((one) => one.health) }
}

const of = <K extends BattleEvent['kind']>(events: BattleEvent[], kind: K): Extract<BattleEvent, { kind: K }>[] =>
  events.filter((one): one is Extract<BattleEvent, { kind: K }> => one.kind === kind)

const shooterWith = (skill: number): Pig => {
  const [pig] = new Game({ players: [{ name: 'B', pigNames: ['gun'] }], spawns: [{ x: AT.x, z: -1000, heading: 0 }] })
    .players[0].pigs
  pig.holding = skill
  return pig
}

/** One press of `skill` at the building, and every round of it to its end. */
const fireAt = (one: Field, skill: number): void => {
  expect(one.bullets.fire(shooterWith(skill), 0)).toBe(true)
  for (let step = 0; step < 1200 && one.bullets.busy(); step++) one.bullets.update(STEP_SECONDS)
  expect(one.bullets.busy()).toBe(false)
}

/** One round of `skill` let go at the building from 150 short of its side, level with
 * its middle, and flown to its end. From outside, a flame being a ball, which meets no
 * side of a box it is born deep in (0x404200). */
const letGo = (one: Field, skill: number): void => {
  const from = { x: AT.x, y: AT.y, z: -one.box.halfZ - 150 }
  expect(one.bullets.release(skill, from, 0, 0, undefined)).toBe(true)
  for (let step = 0; step < 60 && one.bullets.live().length > 0; step++) one.bullets.update(STEP_SECONDS)
}

/** What each round takes, in points. exe: `objects/building-hits.md` § A round: the
 * projectile's own side, the row +0x0C at [kind·40 + 0x4C203C]. */
const ROUNDS: readonly [name: string, skill: number, points: number][] = [
  ['6 PISTOL', 6, 20], // 0x4C221C
  ['7 RIFLE', 7, 20], // 0x4C2244
  ['8 RIFLE BURST', 8, 15], // 0x4C226C
  ['11 SNIPER RIFLE', 11, 40], // 0x4C2294
  ['9 MACHINE GUN', 9, 4], // 0x4C22BC
  ['10 HEAVY M-GUN', 10, 8], // 0x4C22E4
  ['12 SHOTGUN, a pellet', 12, 3], // 0x4C230C
  ['13 SUPER SHOTGUN, a pellet', 13, 3], // 0x4C2334
  ['14 FLAME THROWER', 14, 6], // 0x4C23D4
  ['18 TRANQUILLISER DART', 18, 20], // 0x4C28AC
  ['45 HEAVY M-GUN, a pillbox\'s', 45, 8], // 0x4C271C
  ['46 FLAME THROWER, a pillbox\'s', 46, 4] // 0x4C2744
]

test('R1: each round takes its row\'s damage whole off a building, its number over it', { tag: '@nodata' }, () => {
  for (const [name, skill, points] of ROUNDS) {
    const one = field('BIG_GUN')
    letGo(one, skill)
    // exe: 0x43832D → 0x43F6CC — off the BIG_GUN's 200 (0x4C2E08).
    expect(one.left(), name).toEqual([200 - points])
    // exe: 0x43F6D1 — the number over a point or more; `metal` is the clang, which is
    // the blast's handler's alone (0x44070A..0x4407BA).
    expect(of(one.events, 'damaged'), name).toEqual([{ kind: 'damaged', at: AT, amount: points, structure: true }])
    // exe: 0x43847B — the round ends there.
    expect(of(one.events, 'shotLanded'), name).toMatchObject([{ hit: 'hard' }])
    expect(one.bullets.live(), name).toEqual([])
  }
})

test('R1: a medic dart takes nothing and shows nothing; a rocket\'s touch takes nothing', { tag: '@nodata' }, () => {
  // exe: 0x4C25DC — the dart's row is 0; 0x4382EB — the rocket's kind is not in the
  // list, and its blast is what reaches a building.
  for (const skill of [SKILL.MEDIC_DART, ROCKET]) {
    const one = field('BIG_GUN')
    letGo(one, skill)
    expect(one.left(), `skill ${skill}`).toEqual([200])
    expect(of(one.events, 'damaged'), `skill ${skill}`).toEqual([])
    expect(of(one.events, 'shotLanded'), `skill ${skill}`).toMatchObject([{ hit: 'hard' }])
  }
})

test('R1: a machine gun\'s eleven rounds are 4 each, with no five-fold first', { tag: '@nodata' }, () => {
  const one = field('BIG_GUN')
  fireAt(one, 9)
  // exe: `objects/building-hits.md` — the ×5 is Pig::HitByProjectile's, a pig's only
  // (0x478828). Eleven rounds a press: weapons/fire/burst.md.
  expect(of(one.events, 'damaged').map((hit) => hit.amount)).toEqual(Array(11).fill(4))
  expect(one.left()).toEqual([200 - 44])
})

test('R1: a shotgun\'s ten pellets are 3 each, those past its last point too', { tag: '@nodata' }, () => {
  const one = field('TENT_S')
  fireAt(one, 12)
  // exe: 0x43F6C0 has no gate: a building already dead is hurt and shows its number
  // until its own update (0x43FE48). TENT_S has 25 (0x4C2E08), gone with the ninth.
  expect(of(one.events, 'damaged').map((hit) => hit.amount)).toEqual(Array(10).fill(3))
  expect(one.left()).toEqual([0])
  expect(of(one.events, 'wrecked')).toEqual([])
  wreckBuildings(one.world, one.emit)
  expect(of(one.events, 'wrecked')).toHaveLength(1)
})

test('R1: rounds break it as a blast does: its pig put out alive, then its own blast, once', { tag: '@nodata' }, () => {
  const one = field('TENT_S')
  fireAt(one, SKILL.RIFLE)
  wreckBuildings(one.world, one.emit)
  // Five points left: it stands, and the pig in it is untouched.
  expect(one.left()).toEqual([5])
  expect(one.indoors.inside(one.inside)).not.toBeNull()
  expect(one.inside.health).toBe(100)
  fireAt(one, SKILL.RIFLE)
  const from = one.events.length
  wreckBuildings(one.world, one.emit)
  const after = one.events.slice(from)
  // exe: objects/buildings.md § The update's dead arm — the bang (0x43FEE5), TENT_S's
  // blast 0x42 over 512 at 400 (0x43FFCC), one streamer (0x440039), at its position.
  expect(after.slice(0, 3)).toEqual([
    { kind: 'wrecked', building: ID, at: AT },
    { kind: 'blasted', at: AT, effect: 0x42, radius: 0x200, force: 0x190, quiet: true },
    { kind: 'streamerThrown', at: AT }
  ])
  // exe: 0x43F68F → 0x46A5B0 — put out 64..127 off, and THEN the twenty points of the
  // blast (0xA00).
  expect(one.indoors.inside(one.inside)).toBeNull()
  const step = Math.hypot(one.inside.position.x - AT.x, one.inside.position.z - AT.z)
  expect(step).toBeGreaterThanOrEqual(64)
  expect(step).toBeLessThanOrEqual(127)
  expect(one.inside.health).toBe(80)
  // Off every list, and it goes once.
  expect(one.left()).toEqual([])
  expect(one.indoors.all()).toEqual([])
  const done = one.events.length
  wreckBuildings(one.world, one.emit)
  expect(one.events).toHaveLength(done)
})

test('R1: in the battle a shot building is gone at the end of its step, and its box with it', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting'] },
      { name: 'B', pigNames: ['other'] }
    ],
    spawns: [
      { x: -8000, z: -8000, heading: 0, body: NO_BODY },
      { x: 8000, z: 8000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [buildingOf('TENT_S')], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  for (let k = 0; k < 30; k++) engine.update(STEP_SECONDS)
  /** A round that stays in the middle of it: one that began its frame inside a box is
   * met where the frame ends (exe: weapons/fire/muzzle-in-box.md, 0x41688B). */
  const shoot = (): void => {
    expect(engine.shots.release(SKILL.RIFLE, AT, 0, 0, undefined)).toBe(true)
    Object.assign(engine.shots.live()[0], { vx: 0, vy: 0, vz: 0 })
    for (let k = 0; k < 3; k++) engine.update(STEP_SECONDS)
  }
  shoot()
  expect(of(events, 'damaged')).toEqual([{ kind: 'damaged', at: AT, amount: 20, structure: true }])
  expect(of(events, 'wrecked')).toEqual([])
  expect(engine.obstacles.stopper(AT.x, AT.y, AT.z)).toBe(ID)
  shoot()
  // exe: 0x43F7A8, then the update's arm 0x43FE48 and the finish 0x43F660.
  expect(of(events, 'wrecked')).toEqual([{ kind: 'wrecked', building: ID, at: AT }])
  expect(engine.obstacles.stopper(AT.x, AT.y, AT.z)).toBeNull()
  expect(engine.indoors.all()).toEqual([])
})

test('R1: a fire-rain droplet takes 25 off the building it comes down on, and is gone', { tag: '@nodata' }, () => {
  const one = field('BIG_GUN')
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([buildingOf('BIG_GUN')]),
      mines: { tread: () => false, laid: () => [], put: () => null } as never,
      pose: NO_POSE,
      random: () => 0,
      buildings: one.wrecks
    },
    one.emit
  )
  lobs.drop(DROPLET, { x: AT.x, y: AT.y - 600, z: AT.z }, 0, 0, 0)
  for (let step = 0; step < 240 && lobs.all().length > 0; step++) lobs.update(STEP_SECONDS)
  expect(lobs.all()).toEqual([])
  // exe: 0x4C2384 — kind 0x15's row, 0xC80, through the same call 0x43832D; then its
  // state 6 (0x43853F), whose end makes no effect (0x4357F9).
  expect(one.left()).toEqual([175])
  expect(one.events.filter((event) => event.kind !== 'detonated')).toEqual([{ kind: 'damaged', at: AT, amount: 25, structure: true }])
})

test('R1: a hit holds the turn\'s waits for a step, one that takes nothing too', { tag: '@nodata' }, () => {
  const one = field('BIG_GUN')
  expect(one.wrecks.holding()).toBe(false)
  letGo(one, SKILL.MEDIC_DART)
  wreckBuildings(one.world, one.emit)
  // exe: 0x43F78B — TakeDamage raises [0x537FC0] whatever the amount; the waits read it
  // first (0x495288) and the next world step clears it (0x4A8938).
  expect(one.wrecks.holding()).toBe(true)
  expect(settling(stillCore({ buildings: one.wrecks }))).toBe(true)
  wreckBuildings(one.world, one.emit)
  expect(one.wrecks.holding()).toBe(false)
  expect(settling(stillCore({ buildings: one.wrecks }))).toBe(false)
})

test('R2: a round on a big gun is heard as I_BUILD and never as the clang; a flame as its own end', { tag: '@nodata' }, () => {
  const heardOf = (skill: number): string[] => {
    const one = field('BIG_GUN')
    letGo(one, skill)
    const played: string[] = []
    const audio = createBattleAudio(earsThat((ask) => void played.push(noted(ask).name)))
    for (const event of one.events) audio.listen(event)
    return played
  }
  // exe: 0x438351..0x438371 — sound 0x1B, I_BUILD, for the kinds the byte map 0x43856C
  // sends there, the darts among them; I_METAL is in the blast's handler alone.
  for (const [name, skill] of ROUNDS) {
    const flame = skill === 14 || skill === 46
    // exe: the flames' bytes are 6, no sound; their end is FT_GRASS (0x434E1E).
    expect(heardOf(skill), name).toEqual([flame ? 'FT_GRASS' : 'I_BUILD'])
  }
  expect(heardOf(SKILL.MEDIC_DART)).toEqual(['I_BUILD'])
})

test('R3: no blade takes anything off a building, on the training ground or off it', { tag: '@nodata' }, () => {
  // exe: 0x475A00 — the strike walks the pig list (0x475BF7) and, in training, the
  // breakables (0x4762ED). A building is on neither: its constructor links it on a
  // list of its own (0x43F27C..0x43F2A0).
  const names = ['BIG_GUN', 'M_TENT1', 'M_TENT2', 'PILLBOX', 'SHELTER', 'TENT_S']
  const objects = names.map((name, index) => record(index + 1, 0, 160, 200, { name }, 255))
  const targets = targetsOf(objects)
  expect(targets).toEqual([])
  for (const training of [false, true]) {
    for (const skill of [1, 2, 3, 4, 5]) {
      const events: BattleEvent[] = []
      const swinger = {
        id: 1,
        holding: skill,
        carrying: [{ skill, amount: 99 }],
        position: { x: 0, y: 0, z: 0 },
        body: NO_BODY,
        heading: 0,
        gone: false
      } as unknown as Pig
      const strikes = createStrikes(
        {
          pigs: () => [swinger],
          targets,
          present: () => true,
          training,
          pose: { boneToWorld: (): Point => ({ x: 0, y: -160, z: 200 }) },
          clips: Array.from({ length: 128 }, () => ({ frameCount: 25 }))
        },
        (event) => events.push(event)
      )
      expect(strikes.begin(swinger)).toBe(true)
      for (let step = 0; step < 600 && strikes.running(); step++) strikes.update(STEP_SECONDS, swinger)
      const what = `skill ${skill}, training ${training}`
      expect(of(events, 'whoosh').length, `${what}: it was swung`).toBeGreaterThan(0)
      expect(of(events, 'damaged'), what).toEqual([])
      expect(of(events, 'struck'), what).toEqual([])
    }
  }
})

test('R4: a pillbox\'s own burst passes out through it and takes nothing off it', { tag: '@nodata' }, () => {
  const shoot = (own: boolean): Field => {
    const one = field('PILLBOX')
    // 56 inside its wall and across it: a round out of the box by its first frame's end is
    // not met by it, whosever it is (exe: weapons/fire/muzzle-in-box.md), and this is not.
    const mounted = { from: { ...AT, z: -200 }, heading: 0, aim: 0, carrier: own ? ID : -1 }
    expect(one.bullets.fire(shooterWith(45), 0, mounted)).toBe(true)
    // Past the burst's last round, and the frame that round is met at the end of.
    for (let step = 0; step < 240 && (own ? step < 90 : one.bullets.busy()); step++) {
      one.held.step(() => one.bullets.update(STEP_SECONDS), STEP_SECONDS)
    }
    return one
  }
  // exe: 0x47B6CE — the fire arm takes the building's body out of the physics, each
  // round of the burst anew, for ten updates (0x476CE0).
  const own = shoot(true)
  expect(of(own.events, 'fired').length).toBeGreaterThan(1)
  expect(own.left()).toEqual([100])
  // …and rounds that are not its own, born in the same place, are 8 each.
  const other = shoot(false)
  expect(other.left()).toEqual([100 - 8 * of(other.events, 'fired').length])
})

test('R4: a round that crosses a big gun\'s barrel, clear of its box, flies on', { tag: '@nodata' }, () => {
  const one = field('BIG_GUN')
  // exe: 0x43E5F9 — the barrel's body is out of the physics for good; only the
  // building's own box stops a round. The barrel runs out past the box on +x's line,
  // 819 from a hinge 256 behind the middle (0x4C2D60).
  const across = one.box.x + one.box.halfX + 150
  for (const [x, z] of [
    [across, -1000],
    [AT.x, one.box.halfZ + 150]
  ]) {
    one.bullets.release(SKILL.RIFLE, { x, y: AT.y, z }, x === AT.x ? Math.PI / 2 : 0, 0, undefined)
  }
  for (let step = 0; step < 30; step++) one.bullets.update(STEP_SECONDS)
  expect(one.bullets.live()).toHaveLength(2)
  expect(one.left()).toEqual([200])
})
