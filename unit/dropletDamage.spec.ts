// PHASE 002 (domain) — A FIRE-RAIN DROPLET HURTS THE VEHICLE OR THE BREAKABLE PIECE IT
// ENDS ON (#1734). Pure, no installation.
//
// `[exe]` `objects/vehicle-wreck.md` § A bullet and `damage/dummy.md` (the disasm repo):
// a droplet, kind 0x15, that touches a body of any class but the pig, the projectile and
// the effect hands it its row's damage whole (0x43832D), 0xC80 in 128ths, 25 points
// (0x4C2384), and goes to its end (0x43853F). The vehicle's TakeDamage is 0x49A1F0, the
// breakable's 0x48D990. lib/game/droplet.ts, lib/game/hullDamage.ts,
// lib/game/pieceHit.ts. The building's share is unit/buildingHits.spec.ts.

import { expect, test } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { createAmbientAirships } from '../src/lib/game/ambientAirships'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DROPLET } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import { mountCentre } from '../src/lib/game/mountCentre'
import { ObstacleField } from '../src/lib/game/obstacles'
import { NO_POSE } from '../src/lib/game/pose'
import { terrain, terrainBlocks } from './fixture'
import { record } from './looseField'

const ID = 9
const X = 3000
/** Field 12 at 255: the table's own health. */
const TABLE = 255
/** Bit 6 of a record's flags: a piece the map fixes (0x4A6162..0x4A616A). */
const FIXED = 0x40

/** A record of `name` standing 300 over flat ground, 512 each way. */
const thing = (name: string, more: Partial<MapObject> = {}, field12 = TABLE): MapObject =>
  record(ID, X, 300, 0, { name, box: { x: 512, y: 512, z: 512 }, ...more }, field12)

interface Scene {
  engine: Engine
  heard: BattleEvent[]
  /** A pig that is not on its turn. */
  mate: Pig
  /** Lets `count` droplets go in one step over the thing, and runs them out. */
  rain: (count?: number) => void
}

/** A whole headless battle on flat ground with `object` on the map. */
const scene = (object: MapObject): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['ABLE', 'BAKER'] },
      { name: 'B', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: -6000, z: 0, heading: 0 },
      { x: -6000, z: 9000, heading: 0 },
      { x: -9000, z: -9000, heading: 0 }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [object], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  for (let k = 0; k < 30; k++) engine.update(STEP_SECONDS)
  const rain = (count = 1): void => {
    const before = engine.grenades.all().length
    for (let k = 0; k < count; k++) engine.grenades.drop(DROPLET, { x: X, y: -900, z: 0 }, 0, 0, 0)
    for (let k = 0; k < 120 && engine.grenades.all().length > before; k++) engine.update(STEP_SECONDS)
    expect(engine.grenades.all(), 'every droplet ended on it').toHaveLength(before)
  }
  return { engine, heard, mate: game.players[0].pigs[1], rain }
}

const of = <K extends BattleEvent['kind']>(events: BattleEvent[], kind: K): Extract<BattleEvent, { kind: K }>[] =>
  events.filter((one): one is Extract<BattleEvent, { kind: K }> => one.kind === kind)

/** The health of every piece standing. */
const left = ({ engine }: Scene): number[] => engine.targets.map((one) => one.health)

test('#1734 R1: a droplet takes 25 off the vehicle it ends on, with its number and no clang', { tag: '@nodata' }, () => {
  const one = scene(thing('TANK', {}, 30))
  const at = mountCentre(one.engine.indoors.all()[0])
  one.rain()
  // exe: 0x43832D into 0x49A1F0 — the row's 0xC80 (0x4C2384); the number 25 over the hull
  // (0x49A20E). I_METAL is the blast's handler's alone (0x49C744).
  expect(of(one.heard, 'damaged')).toEqual([{ kind: 'damaged', at, amount: 25, structure: true }])
  expect(of(one.heard, 'clanged')).toEqual([])
  // exe: 0x49A2D8 — 30 less 25 is 5 points: no wreck yet…
  expect(of(one.heard, 'wrecked')).toEqual([])
  expect(one.engine.indoors.all()).toHaveLength(1)
  // …and the next 25 is one.
  one.rain()
  expect(of(one.heard, 'wrecked')).toHaveLength(1)
})

test('#1734 R1: its last points make the wreck: the pig aboard is put out, and only the wreck hurts it', { tag: '@nodata' }, () => {
  // GENMUD's TANK: 25 points of its own (objects/vehicle-health.py).
  const one = scene(thing('TANK', {}, 25))
  const { engine, heard, mate } = one
  const [mount] = engine.indoors.all()
  const { x, y, z } = mate.position
  engine.indoors.seat(mate, mount, { x, y, z, heading: 0 } as never)
  one.rain()
  // exe: 0x49A2D8..0x49A2E4 — under a point left, state 3; the wreck on its next update
  // (0x49ABB9): the pigs out (0x49A1CE), and the blast's forty points (0x49AC88).
  expect(of(heard, 'wrecked')).toHaveLength(1)
  expect(engine.indoors.all()).toEqual([])
  expect(engine.indoors.inside(mate)).toBeNull()
  // exe: the 25 is the hull's: who sits in it is out of the physics (0x46A0ED).
  expect(of(heard, 'damaged').flatMap((hit) => (hit.pig === mate.id ? [hit.amount] : []))).toEqual([40])
})

test('#1734 R1: the airship the battle sends by itself is a vehicle too, and one droplet downs it', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void heard.push(event)
  const obstacles = new ObstacleField([])
  // The gate's roll and the sender's draws (0x4916AD, 0x470670), then 1 for good.
  const draws = [0, 0, 0, 0, 1, 0x200, 0, 0]
  let at = 0
  const ambient = createAmbientAirships(
    {
      ceiling: -300,
      networkGame: false,
      strikes: () => 0,
      random: () => (at < draws.length ? draws[at++] : 1) / 0x8000,
      boxes: obstacles,
      wreck: () => {}
    },
    emit
  )
  ambient.pass(FRAME_SECONDS + 1e-9, false)
  const ship = ambient.view()
  if (ship === null) throw new Error('no ambient airship')
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles,
      mines: { tread: () => false, laid: () => [], put: () => null } as never,
      pose: NO_POSE,
      random: () => 0,
      hulls: ambient
    },
    emit
  )
  // Over its box, 1024 each way (0x499D5B).
  lobs.drop(DROPLET, { x: ship.x, y: ship.y - 1400, z: ship.z }, 0, 0, 0)
  for (let k = 0; k < 120 && lobs.all().length > 0; k++) lobs.update(STEP_SECONDS)
  expect(lobs.all()).toEqual([])
  // exe: 0x499ECA keeps its body in the physics; one point of health (0x4D94DC).
  expect(of(heard, 'damaged').map(({ amount }) => amount)).toEqual([25])
  expect(ambient.standing().map(({ hull }) => hull.wrecked)).toEqual([true])
})

test('#1734 R2: a droplet takes 25 off the breakable piece it ends on, and its last points break it', { tag: '@nodata' }, () => {
  const one = scene(thing('STW04PPP'))
  one.rain()
  // exe: 0x48D9B9 — a wall's 60 (0x4D6D18) less 25, and a quarter of it back, once, under
  // two thirds (0x48DBAE..0x48DBF8).
  expect(left(one)).toEqual([60 - 25 + 15])
  // exe: 0x48D9C2..0x48D9D4 — a wall floats no number.
  expect(of(one.heard, 'damaged').map(({ amount, structure }) => ({ amount, structure }))).toEqual([{ amount: 25, structure: false }])
  one.rain()
  expect(left(one)).toEqual([25])
  expect(of(one.heard, 'broke')).toEqual([])
  one.rain()
  // exe: 0x48DB20 — under a point: broken, and off the map.
  expect(of(one.heard, 'broke').map(({ target }) => target)).toEqual([ID])
  expect(left(one)).toEqual([])
  expect(one.engine.obstacles.live().map(({ id }) => id)).not.toContain(ID)
})

test('#1734 R2: over a dummy the 25 floats, and a piece of metal rings for none', { tag: '@nodata' }, () => {
  const dummy = scene(thing('DUMMY'))
  dummy.rain()
  // exe: 0x48D9B6, 0x48D9D4 — the kinds 0x43..0x4B print their hit; one point of health.
  expect(of(dummy.heard, 'damaged').map(({ amount, structure }) => ({ amount, structure }))).toEqual([{ amount: 25, structure: true }])
  expect(of(dummy.heard, 'broke')).toHaveLength(1)
  // exe: 0x43856C + 9 — kind 0x15's byte is 6, no sound, and TakeDamage plays none.
  const metal = scene(thing('RADAR'))
  metal.rain()
  const hits = of(metal.heard, 'damaged')
  expect(hits.map(({ amount }) => amount)).toEqual([25])
  expect(hits.some((hit) => hit.metal === true)).toBe(false)
})

test('#1734 R2: a piece the map fixes loses nothing, and the droplet still ends there', { tag: '@nodata' }, () => {
  const one = scene(thing('STW04PPP', { flags: FIXED }))
  one.rain(3)
  // exe: 0x48D999 — refused before the points and the number; 0x43853F — the droplet's end.
  expect(left(one)).toEqual([60])
  expect(of(one.heard, 'damaged')).toEqual([])
  expect(of(one.heard, 'broke')).toEqual([])
})

test('#1734 R3: a hull already wrecked takes nothing', { tag: '@nodata' }, () => {
  const one = scene(thing('TANK', {}, 25))
  // Two end on it in one step: the second finds it in state 3, before its own update.
  one.rain(2)
  // exe: 0x49A1F8 — returns before the points and the number.
  const numbers = of(one.heard, 'damaged').filter(({ pig }) => pig === undefined)
  expect(numbers.map(({ amount }) => amount)).toEqual([25])
  expect(of(one.heard, 'wrecked')).toHaveLength(1)
})
