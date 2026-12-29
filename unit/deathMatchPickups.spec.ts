// PHASE 002 (domain) — A DEATH MATCH'S PICKUPS COME BACK (#1653): one taken, sunk, driven
// into or blown up waits over the spot it was made at, and the walk at a turn's start lets
// it down under a canopy. Pure: a headless engine on flat ground, no install.
//
// `[exe]` `objects/vehicle-touch.md` § Gone, or back in the score game (the reset 0x464680,
// its count, its height, the walk that lets it go) and `objects/pickup-turn.md` in the
// disasm repo. lib/game/crateHandovers.ts, lib/game/scenery.ts; the map's own that wait are
// unit/countedCrates.spec.ts.

import { expect, test } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FIELD_COUNT, objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { returnsOn } from '../src/lib/game/crateHandovers'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { kill } from '../src/lib/game/health'
import { MAX_SLOTS } from '../src/lib/game/inventory'
import { PROPOINT_TYPE } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { aboutY, multiply } from '../src/lib/game/quaternion'
import { SKILL, skillFromCrate } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

/** 0xA00 over the spot (0x464715). */
const LIFT = 0xa00
/** Five rounds of two sides (0x4646E3). */
const ROUNDS = 10
const HALF: Record<string, number> = { CRATE1: 96, CRATE2: 64, PROPOINT: 192, DRUM: 192 }
/** Each one's type in the map file. */
const TYPE: Record<string, number> = { CRATE1: 67, CRATE2: 67, PROPOINT: PROPOINT_TYPE, DRUM: 393 }
/** A vehicle nobody is aboard of. */
const PARKED = 900

/** A pickup standing on the ground, its count in field 12: a bazooka of three in a CRATE1,
 * twenty points in a CRATE2; `opcode`, the command it runs when it is finished. */
const pickup = (id: number, name: string, x: number, z: number, count = 0, opcode = 0): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = x
  fields[1] = HALF[name]
  fields[2] = z
  fields[3] = id
  fields[7] = TYPE[name]
  fields.fill(HALF[name] / 32, 8, 11)
  fields[12] = count
  fields[14] = opcode
  if (name !== 'DRUM') {
    fields[14] = 19
    fields[15] = name === 'CRATE2' ? -256 : 0x300
    fields[16] = name === 'CRATE2' ? 20 : 3
  }
  return objectFromFields(name, fields)
}

/** Where a pig of `side` comes back, far from everything. */
const marker = (id: number, side: number): MapObject => {
  const fields = new Int16Array(FIELD_COUNT)
  fields[0] = -6144
  fields[2] = 1500 * side
  fields[3] = id
  fields[7] = 1
  // The side's mask, and the player marker's bit (0x4A5F4F..0x4A604D).
  fields[13] = 1 << (8 + side)
  fields[28] = 1
  return objectFromFields('GR_ME', fields)
}

interface Field {
  game: Game
  engine: Engine
  events: BattleEvent[]
  pigs: Pig[]
  step(count?: number): void
  until(what: string, done: () => boolean): void
  handOver(): void
  /** Kill this pig, and on until it is off the field. */
  fell(pig: Pig): void
  settle(): void
  reach(handovers: number): void
  /** …until one is sent down. */
  untilSent(): void
  /** The handover each crate was sent down on, in the order they were. */
  sent: { id: number; on: number; from: number }[]
}

const battle = (
  objects: MapObject[],
  {
    deathMatch = true,
    sides = 2,
    target = 5,
    seed = 7,
    wet = () => false
  }: { deathMatch?: boolean; sides?: number; target?: number; seed?: number; wet?: (x: number) => boolean } = {}
): Field => {
  const game = new Game(
    {
      players: Array.from({ length: sides }, (_, side) => ({ name: `side ${side}`, pigNames: [`${side}`] })),
      spawns: Array.from({ length: sides }, (_, side) => ({ x: 8000, z: 8000 - 1500 * side }))
    },
    sides,
    false,
    deathMatch ? { target } : null
  )
  const bus = createBus()
  const events: BattleEvent[] = []
  const sent: Field['sent'] = []
  const flat = (): number => 0
  const tile: Parameters<typeof terrain>[1] = (x) => (wet(x) ? { type: TILE_WATER | 4 } : {})
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat, tile), terrainArt: [], objects: [...objects, marker(801, 0), marker(802, 1)], clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat, tile),
    seed
  })
  bus.on((event) => {
    events.push(event)
    if (event.kind !== 'crateSent') return
    const descent = engine.airDrops.live().find((one) => one.id === event.id)
    sent.push({ id: event.id, on: game.handovers, from: descent?.drop.y ?? NaN })
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean): void => {
    for (let k = 0; !done(); k++) {
      if (k > 6000) throw new Error(`never: ${what}`)
      step()
    }
  }
  step()
  const one: Field = {
    game,
    engine,
    events,
    sent,
    pigs: game.players.flatMap((player) => player.pigs),
    step,
    until,
    handOver() {
      const from = game.handovers
      game.cutTurnStart()
      game.hurryTurn(STEP_SECONDS / 2)
      until('the handover', () => {
        engine.battle.cutTurnBeat()
        return game.handovers > from || events.some((event) => event.kind === 'missionOver')
      })
    },
    fell(pig) {
      kill(pig, bus.emit)
      engine.corpses.mark(pig)
      until('it off the field', () => game.waiting(pig))
    },
    settle: () => until('the turn begun', () => !engine.battle.situation().dropping),
    untilSent() {
      const before = sent.length
      const last = game.handovers + ROUNDS + 7
      while (sent.length === before) {
        if (game.handovers >= last) throw new Error(`never: a pickup sent by handover ${last}`)
        one.reach(game.handovers + 1)
      }
    },
    reach(handovers) {
      while (game.handovers < handovers) {
        one.settle()
        one.handOver()
      }
    }
  }
  return one
}

const cameraOn = ({ engine }: Field): string | number | null => {
  const { visited, aftermath } = engine.snapshot()
  return visited?.pig ?? aftermath?.on ?? null
}

/** The acting pig walks into what stands at (x, z), and back out of its way. */
const walkInto = ({ engine, game }: Field, x: number, z: number): void => {
  const pig = game.currentPig
  const from = pig.position
  pig.position = { ...from, x, z }
  engine.scenery.collect(pig)
  pig.position = from
}
/** A round from 200 short of it: one born inside it would fly out and miss (0x41688B). */
const shoot = ({ engine, until }: Field, id: number): void => {
  const at = engine.scenery.at(id)
  if (at === null) throw new Error(`no pickup ${id}`)
  expect(engine.shots.release(SKILL.SNIPER_RIFLE, { ...at, z: at.z - 200 }, 0, 0, undefined)).toBe(true)
  until('the round in it', () => !engine.shots.busy())
}

/** Every road by which a pickup ends, the pickup at (0, 0) being number 1. */
const ROADS: { road: string; name: string; wet?: (x: number) => boolean; end(one: Field): void }[] = [
  // exe: 0x4668FE — after the hand-over.
  { road: 'taken on foot', name: 'CRATE1', end: (one) => walkInto(one, 0, 0) },
  { road: 'taken on foot', name: 'CRATE2', end: (one) => walkInto(one, 0, 0) },
  { road: 'taken on foot', name: 'PROPOINT', end: (one) => walkInto(one, 0, 0) },
  // exe: 0x46682F, 0x46683A.
  { road: 'driven into', name: 'CRATE1', end: (one) => void one.engine.battle.vehicleMeetsPickup(PARKED, 1) },
  // exe: 0x46691B, 0x46692E.
  { road: 'driven into', name: 'DRUM', end: (one) => void one.engine.battle.vehicleMeetsPickup(PARKED, 1) },
  // exe: 0x464801, 0x46482E.
  { road: 'shot', name: 'CRATE1', end: (one) => shoot(one, 1) },
  // exe: 0x46515A, 0x46516D — at its fuse's end.
  {
    road: 'shot',
    name: 'DRUM',
    end(one) {
      shoot(one, 1)
      one.until('its fuse out', () => one.events.some((event) => event.kind === 'crateBurst'))
    }
  },
  // exe: 0x464954, 0x46497D — its 25 frames under.
  {
    road: 'sunk',
    name: 'CRATE1',
    wet: (x) => x > 1024 && x < 6000,
    end(one) {
      one.engine.wokenCrates.push(1, { vx: 100, vy: -100, vz: 0 })
      one.until('it sunk', () => one.engine.wokenCrates.live().length === 0)
      expect(one.events.some((event) => event.kind === 'crateSplashed')).toBe(true)
    }
  },
  // exe: 0x4651C9, 0x4651DB — past the map's outer line.
  {
    road: 'thrown off the map',
    name: 'CRATE1',
    end(one) {
      one.engine.wokenCrates.push(1, { vx: -16500, vy: -1, vz: 0 })
      one.until('it off the map', () => one.events.some((event) => event.kind === 'crateBurst'))
    }
  }
]

test('R1 the count is the handovers, five for each side and rand() & 7', { tag: '@nodata' }, () => {
  // exe: 0x4646C9..0x4646FC.
  expect(returnsOn(4, 2, () => 0)).toBe(14)
  expect(returnsOn(4, 3, () => 7)).toBe(26)
  expect(returnsOn(0, 4, () => 0x7ff8 + 3)).toBe(23)
})

for (const { road, name, wet, end } of ROADS) {
  test(`R1, R2: a ${name} ${road} waits out of the world and comes back over its own spot`, { tag: '@nodata' }, () => {
    const one = battle([pickup(1, name, 0, 0)], { wet })
    const { engine, events, game, sent } = one
    const { scenery } = engine
    one.reach(1)
    one.settle()
    end(one)
    expect(events).toContainEqual({ kind: 'shown', id: 1, visible: false })
    expect(events.some((event) => event.kind === 'taken')).toBe(false)
    // exe: 0x46474C, 0x464758, 0x464769 — 2560 over the spot, out of the physics, not drawn.
    expect(scenery.heldAt(1)).toEqual({ x: 0, y: -HALF[name] - LIFT, z: 0 })
    expect([...scenery.remaining(), ...scenery.lying(), ...scenery.obstacles.live()]).toEqual([])
    // exe: 0x464393, 0x46461A — never deleted, so counted all along.
    expect(scenery.alive()).toBe(1)
    const cards = (): number => events.filter((event) => event.kind === 'turnBegan').length
    one.untilSent()
    // exe: 0x497353..0x49736B — the first handover not under its count.
    expect(sent[0].on).toBeGreaterThanOrEqual(1 + ROUNDS)
    expect(sent[0].on).toBeLessThanOrEqual(1 + ROUNDS + 7)
    expect(sent).toEqual([{ id: 1, on: game.handovers, from: -HALF[name] - LIFT }])
    // exe: 0x49736F..0x497394 — the camera on it, and the turn waits.
    expect(cameraOn(one)).toBe('crate:1')
    const before = cards()
    while (engine.airDrops.falling() > 0) {
      one.step()
      expect(cards()).toBe(before)
    }
    one.settle()
    expect(scenery.at(1)).toEqual({ x: 0, y: -HALF[name], z: 0 })
    expect(scenery.lying().map(({ id }) => id)).toEqual([1])
    expect(scenery.obstacles.changes().gone).toEqual([])
  })
}

test('R1 the count is of the sides there are', { tag: '@nodata' }, () => {
  const one = battle([pickup(1, 'CRATE1', 0, 0)], { sides: 3 })
  walkInto(one, 0, 0)
  one.reach(14)
  expect(one.sent).toEqual([])
  one.reach(22)
  // exe: 0x4646DB — [0x5206F0], the players.
  expect(one.sent.map(({ id }) => id)).toEqual([1])
})

test('R1 taken again it goes again', { tag: '@nodata' }, () => {
  const one = battle([pickup(1, 'CRATE1', 0, 0)])
  walkInto(one, 0, 0)
  one.reach(17)
  one.settle()
  expect(one.sent).toHaveLength(1)
  walkInto(one, 0, 0)
  one.reach(34)
  expect(one.sent).toHaveLength(2)
})

test('R1, R2 one met on its way down goes again, and the camera stays where that left it', { tag: '@nodata' }, () => {
  for (const drum of [false, true]) {
    const name = drum ? 'DRUM' : 'CRATE1'
    const one = battle([pickup(1, name, 0, 0)])
    const { engine, game } = one
    const aim = (): Point => {
      const { aftermath } = engine.snapshot()
      if (aftermath === null) throw new Error('the camera is on nothing')
      return { ...aftermath.at }
    }
    one.engine.battle.vehicleMeetsPickup(PARKED, 1)
    one.untilSent()
    one.step(60)
    expect(cameraOn(one)).toBe('crate:1')
    // exe: 0x4666D8, 0x46670D — a pig under it is handed it; 0x46682F, 0x46683A — a
    // vehicle blows it up, a drum too.
    if (drum) engine.battle.vehicleMeetsPickup(PARKED, 1)
    else {
      const under = one.pigs[0]
      const crate = engine.airDrops.live()[0].drop.y
      under.position = { x: 0, y: crate + 300, z: 0 }
      one.until('it met', () => engine.scenery.heldAt(1) !== null)
      under.position = { x: 8000, y: 0, z: 8000 }
    }
    expect(engine.airDrops.live()).toEqual([])
    expect(engine.scenery.heldAt(1)).not.toBeNull()
    // exe: 0x464772..0x46479F — it is let go, and follows it neither up to its wait nor
    // down to where it will lie.
    const { y } = aim()
    expect(y).toBeGreaterThan(-HALF[name] - LIFT + 100)
    expect(y).toBeLessThan(-HALF[name] - 500)
    one.step(5)
    expect(cameraOn(one)).toBe('crate:1')
    expect(aim()).toEqual({ x: 0, y, z: 0 })
    const met = game.handovers
    one.untilSent()
    expect(one.sent[1].on - met).toBeGreaterThanOrEqual(ROUNDS)
    expect(one.sent[1].on - met).toBeLessThanOrEqual(ROUNDS + 7)
  }
})

test('R1 one thrown off its spot comes back over it', { tag: '@nodata' }, () => {
  const one = battle([pickup(1, 'CRATE1', 0, 0)])
  one.engine.wokenCrates.push(1, { vx: 40, vy: -80, vz: 20 })
  one.until('it lies', () => one.engine.wokenCrates.live().length === 0)
  const lay = one.engine.scenery.at(1)
  if (lay === null) throw new Error('no crate')
  expect(lay.x).toBeGreaterThan(300)
  walkInto(one, lay.x, lay.z)
  one.reach(17)
  one.settle()
  // exe: 0x464468..0x464487 — the spot the constructor kept.
  expect(one.engine.scenery.at(1)).toMatchObject({ x: 0, z: 0 })
  expect(one.engine.scenery.lying()[0].at).toMatchObject({ x: 0, z: 0 })
})

test('R1 one that lay tilted comes back level, its heading alone kept', { tag: '@nodata' }, () => {
  /** A turn about z of 61 degrees: a crate over the edge of a block. */
  const lean = { x: 0, y: 0, z: Math.sin(-61 * (Math.PI / 360)), w: Math.cos(-61 * (Math.PI / 360)) }
  // The far side of the circle too, whose angles come out the other way round (0x44EB45).
  for (const heading of [0, 0.7, 2.6, 4.1]) {
    const one = battle([pickup(1, 'CRATE1', 0, 0)])
    const { scenery } = one.engine
    const [{ half }] = scenery.lying()
    scenery.place({ id: 1, at: { x: 700, y: -130, z: 300, turn: multiply(aboutY(heading), lean) }, half })
    walkInto(one, 700, 300)
    one.untilSent()
    one.settle()
    // exe: 0x464BFE..0x464C16 — the heading read back and written as a turn about the
    // vertical; a level box rests its half-height over the ground.
    const [{ at }] = scenery.lying()
    expect(at).toMatchObject({ x: 0, y: -96, z: 0 })
    const level = aboutY(heading)
    for (const part of ['x', 'y', 'z', 'w'] as const) expect(at.turn[part], `${part} at ${heading}`).toBeCloseTo(level[part], 6)
    // Its art is put so before it is shown.
    expect(one.events.filter((event) => event.kind === 'crateStopped').at(-1)).toEqual({ kind: 'crateStopped', id: 1, at })
  }
})

test('R1 one the battle made comes from 2560 over where it was made, down to the ground', { tag: '@nodata' }, () => {
  const one = battle([])
  const { scenery } = one.engine
  // A dead pig's: its centre at the pig's, 160 over the ground (0x4684F7).
  scenery.handOut(SKILL.BAZOOKA, 1, { x: 0, y: 0, z: 0 }, 0)
  walkInto(one, 0, 0)
  one.reach(17)
  expect(one.sent.map(({ from }) => from)).toEqual([-160 - LIFT])
  one.settle()
  expect(scenery.remaining()).toHaveLength(1)
  expect(scenery.at(scenery.remaining()[0].id)).toMatchObject({ x: 0, y: -96, z: 0 })
})

test('R1 one made over water sinks again as it comes down, and waits again', { tag: '@nodata' }, () => {
  const one = battle([], { wet: (x) => Math.abs(x) < 2048 })
  const { scenery, wokenCrates } = one.engine
  const id = scenery.fallFrom(SKILL.AIR_STRIKE, 1, { x: 256, y: -1000, z: 256 })
  wokenCrates.drop(id)
  one.until('it sunk', () => wokenCrates.live().length === 0)
  expect(scenery.heldAt(id)?.y).toBe(-1000 - LIFT)
  one.untilSent()
  const splashes = (): number => one.events.filter((event) => event.kind === 'crateSplashed').length
  expect(splashes()).toBe(1)
  // exe: 0x46642F..0x4664C6 — the landing slot asks for water however it came down.
  one.until('it down', () => one.engine.airDrops.falling() === 0)
  expect(splashes()).toBe(2)
  one.until('it sunk again', () => wokenCrates.live().length === 0)
  expect(scenery.heldAt(id)?.y).toBe(-1000 - LIFT)
  expect(scenery.alive()).toBe(1)
})

test('R2 two due at once come in the order they were made, the camera on the last; a pig that comes in has it instead', { tag: '@nodata' }, () => {
  const due = (one: Field): number[] => {
    for (const id of [2, 1]) one.engine.battle.vehicleMeetsPickup(PARKED, id)
    // Both past their count at once, as two whose handover is a side's empty place are.
    return one.engine.scenery.handedOver(ROUNDS + 7)
  }
  // exe: 0x497349..0x4973A0 — down the pickup list, whichever ended first.
  expect(due(battle([pickup(1, 'CRATE1', 0, 0), pickup(2, 'CRATE1', 3000, 0)]))).toEqual([1, 2])

  // One whose number the map gives, and a pig killed the turn before.
  const one = battle([pickup(1, 'CRATE1', 0, 0, 2)])
  walkInto(one, 0, 0)
  one.reach(1)
  one.settle()
  const [, theirs] = one.pigs
  const victim = one.game.currentPig === theirs ? one.pigs[0] : theirs
  one.fell(victim)
  one.handOver()
  expect(one.sent.map(({ id }) => id)).toEqual([1])
  // exe: 0x4973FE, 0x49740C — after the crates.
  expect(cameraOn(one)).toBe(victim.id)
})

test('R3 it holds what it held, and has all its points again', { tag: '@nodata' }, () => {
  const one = battle([pickup(1, 'CRATE1', 0, 0)])
  const { engine, game } = one
  /** A 7 RIFLE's round, 20 points (0xA00) of its 30. */
  const hurt = (): void => {
    expect(engine.shots.release(SKILL.RIFLE, { x: 0, y: -96, z: -200 }, 0, 0, undefined)).toBe(true)
    one.step(6)
  }
  hurt()
  const [first] = one.pigs
  first.carrying = []
  walkInto(one, 0, 0)
  expect(first.carrying).toMatchObject([{ skill: skillFromCrate(3), amount: 3 }])
  one.reach(17)
  one.settle()
  // exe: 0x464696 — 0xF00 again, so 20 points leave it standing…
  hurt()
  expect(one.events.some((event) => event.kind === 'crateBurst')).toBe(false)
  const taker = game.currentPig
  taker.carrying = []
  walkInto(one, 0, 0)
  // …and 0x464680 writes neither its skill nor its amount.
  expect(taker.carrying).toMatchObject([{ skill: skillFromCrate(3), amount: 3 }])
})

test('R3 a drum driven into while it burned comes back with the rest of its fuse, and goes up on the way down', { tag: '@nodata' }, () => {
  const one = battle([pickup(1, 'DRUM', 0, 0)])
  const bursts = (): BattleEvent[] => one.events.filter((event) => event.kind === 'crateBurst')
  shoot(one, 1)
  one.step(5)
  one.engine.battle.vehicleMeetsPickup(PARKED, 1)
  expect(bursts()).toHaveLength(1)
  one.untilSent()
  const from = one.events.length
  // exe: 0x4646A6..0x4646C2 — the reset leaves [obj+0x32] alone; 0x4648CE — the update
  // stands while it is hidden; 0x46512E — a drum at the count's end, whatever its health.
  const under = one.engine.airDrops.live()[0].drop
  one.until('it up', () => bursts().length > 1)
  expect(bursts()[1]).toMatchObject({ drum: true, at: { x: 0, z: 0 } })
  // exe: 0x464F27 — it has its health, so it neither shakes nor sparks.
  expect(one.events.slice(from).some((event) => event.kind === 'drumSparked')).toBe(false)
  expect(one.engine.scenery.heldAt(1)).toEqual({ x: 0, y: -192 - LIFT, z: 0 })
  // exe: 0x46515A, 0x46516D — straight to the blast, no touch: neither the puff nor the
  // noise of a let-go, and the canopy [obj+0x88] is never told to finish.
  const about = (since: number): string[] =>
    one.events.slice(since).flatMap((event) => ('id' in event && event.id === 1 ? [event.kind] : []))
  expect(about(from)).toEqual(['canopyLeft', 'shown', 'crateStopped'])
  expect(one.events.find((event) => event.kind === 'canopyLeft')).toEqual({ kind: 'canopyLeft', id: 1, at: { x: 0, y: under.y, z: 0 } })
  expect(under.y).toBeLessThan(-1800)
  // exe: 0x46611C — the next release hangs a new canopy, which goes as any does.
  const again = one.events.length
  one.untilSent()
  one.settle()
  expect(about(again)).toEqual(['crateSent', 'crateCut', 'crateThud', 'crateLanded'])
})

test('R1 its command is never run, the pickup never finished', { tag: '@nodata' }, () => {
  // Opcode 2: a medal is made where it stood (0x4AA35B).
  const medals = (deathMatch: boolean): number => {
    const one = battle([pickup(1, 'DRUM', 0, 0, 0, 2)], { deathMatch })
    one.engine.battle.vehicleMeetsPickup(PARKED, 1)
    return one.events.filter((event) => event.kind === 'crateMade').length
  }
  // exe: 0x464633 — out of the pickup's own end, which the reset goes round (0x46692E).
  expect(medals(true)).toBe(0)
  expect(medals(false)).toBe(1)
})

test('R4 a handover that ends the battle brings nothing', { tag: '@nodata' }, () => {
  const taken = (target: number): Field => {
    const one = battle([pickup(1, 'CRATE1', 0, 0)], { target })
    walkInto(one, 0, 0)
    return one
  }
  // The handover it comes back on, told by a battle that goes on past it.
  const on = taken(50)
  on.reach(17)
  const [{ on: due }] = on.sent
  for (const target of [50, 2]) {
    const one = taken(target)
    one.reach(due - 1)
    one.settle()
    const victim = one.pigs.find((pig) => pig !== one.game.currentPig)
    if (victim === undefined) throw new Error('nobody to kill')
    // 2 to its killer's side (0x499240).
    one.fell(victim)
    one.handOver()
    one.step(200)
    const over = target === 2
    expect(one.events.some((event) => event.kind === 'missionOver')).toBe(over)
    // exe: 0x496EA9..0x496EB1 — the walk's own first test.
    expect(one.sent).toEqual(over ? [] : [{ id: 1, on: due, from: -96 - LIFT }])
  }
})

test('UNCHANGED in any other battle it is gone for good', { tag: '@nodata' }, () => {
  for (const { name, wet, end } of ROADS) {
    const one = battle([pickup(1, name, 0, 0)], { deathMatch: false, wet })
    end(one)
    expect(one.events).toContainEqual({ kind: 'taken', id: 1 })
    expect(one.engine.scenery.alive()).toBe(0)
    expect(one.engine.scenery.handedOver(1000)).toEqual([])
  }
})

test('two machines agree on the turn, and the draw is off the battle\'s own stream', { tag: '@nodata' }, () => {
  /** The handovers three crates come back on, taken on the first three turns. */
  const returns = (seed: number): Field['sent'] => {
    const one = battle([0, 1, 2].map((i) => pickup(i + 1, 'CRATE1', 1500 * i, 0)), { seed })
    for (const i of [0, 1, 2]) {
      one.reach(i)
      one.settle()
      one.game.currentPig.carrying.length = Math.min(one.game.currentPig.carrying.length, MAX_SLOTS - 1)
      walkInto(one, 1500 * i, 0)
    }
    one.reach(20)
    return one.sent
  }
  const here = returns(7)
  expect(here).toHaveLength(3)
  expect(returns(7)).toEqual(here)
  expect([1, 2, 3, 4].map((seed) => JSON.stringify(returns(seed))).some((there) => there !== JSON.stringify(here))).toBe(true)
})
