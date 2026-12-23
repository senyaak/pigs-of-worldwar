// PHASE 002 (domain) — #728: the animals held in the battle. Pure.
//
// `objects/animals.md` (the disasm repo) § Where an animal comes from, § The
// update and § What a bee or a butterfly goes to; lib/game/animalFlock.ts,
// lib/game/animalThings.ts.

import { test, expect } from '@playwright/test'

import { createAnimalFlock } from '../src/lib/game/animalFlock'
import type { FlockWorld } from '../src/lib/game/animalFlock'
import { Species } from '../src/lib/game/animals'
import { ThingKind } from '../src/lib/game/animalSeek'
import type { Thing } from '../src/lib/game/animalSeek'
import { thingsOf } from '../src/lib/game/animalThings'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { seeded } from '../src/lib/game/random'
import type { Target } from '../src/lib/game/targets'

const world = (over: Partial<FlockWorld> = {}): FlockWorld => ({
  ceiling: -300,
  training: false,
  cold: false,
  networkGame: false,
  fish: [],
  ground: () => 0,
  things: () => [],
  birdWings: false,
  random: seeded(1),
  ...over
})

const fishRecords = (n: number): FlockWorld['fish'] =>
  Array.from({ length: n }, (_, i) => ({ x: i * 100, y: -10, z: i * 50, yaw: 0 }))

test('#728 R5: a map\'s first two FISH records are fish, and up to 32 are leap points', { tag: '@nodata' }, () => {
  // exe: objects/animals.md, 0x4A5A87..0x4A5B31 — an animal of the first two,
  // the 3rd to the 32nd handed to 0x4398A0 as points, the rest dropped;
  // each fish's constructor adds its own point (0x43882D..0x438854).
  const flock = createAnimalFlock(world({ fish: fishRecords(34), networkGame: true }), () => undefined)
  flock.start()
  expect(flock.all().map((one) => one.species)).toEqual([Species.Fish, Species.Fish])
  expect(flock.points()).toHaveLength(32)
  expect(flock.points()[31]).toEqual({ x: 3100, z: 1550, busy: false })
  // exe: 0x438845 — hidden: nothing drawn.
  expect(flock.view()).toEqual([])
})

test('#728 R1, R3: the battle\'s start adds ten birds, bees and butterflies after the map\'s fish', { tag: '@nodata' }, () => {
  // exe: turns/pregame-card.md § PLAY THIS LEVEL, 0x496A19..0x496BAF.
  const flock = createAnimalFlock(world({ fish: fishRecords(13) }), () => undefined)
  flock.start()
  const kinds = flock.all().map((one) => one.species)
  expect(kinds.slice(0, 2)).toEqual([Species.Fish, Species.Fish])
  expect(kinds.slice(2, 5)).toEqual([Species.Bird, Species.Bee, Species.Butterfly])
  expect(kinds).toHaveLength(32)
  // Drawn: the thirty fliers, with their model.
  const view = flock.view()
  expect(view).toHaveLength(30)
  expect(view.slice(0, 3).map((one) => one.model)).toEqual(['BYRD2', 'BEE', 'BUTTFLY'])
})

test('#728 R1: they move a whole exe frame at a time', { tag: '@nodata' }, () => {
  const flock = createAnimalFlock(world(), () => undefined)
  flock.start()
  const before = flock.all().map((one) => ({ x: one.x, z: one.z }))
  // time/frame-rate: FRAME_SECONDS is the exe's 40 ms step (scale/frame-rate.md).
  flock.update(FRAME_SECONDS * 0.9)
  expect(flock.all().map((one) => ({ x: one.x, z: one.z }))).toEqual(before)
  flock.update(FRAME_SECONDS * 0.2)
  expect(flock.all().map((one) => ({ x: one.x, z: one.z }))).not.toEqual(before)
})

test('#728 R5: a fish leaps only on a step the battle let it, and lands with FT_WATER\'s event', { tag: '@nodata' }, () => {
  const events: BattleEvent[] = []
  const flock = createAnimalFlock(world({ fish: fishRecords(13), networkGame: true }), (event) => events.push(event))
  flock.start()
  for (let i = 0; i < 2000; i++) flock.update(FRAME_SECONDS)
  // exe: 0x438CA3..0x438CD9 — out of the fish's modes it never leaps.
  expect(flock.all().some((one) => one.aloft)).toBe(false)
  let leapt = false
  for (let i = 0; i < 2000 && !leapt; i++) {
    flock.leaping()
    flock.update(FRAME_SECONDS)
    leapt = flock.all().some((one) => one.aloft)
  }
  expect(leapt).toBe(true)
  // …and having leapt it comes down whatever the mode (0x438EF7: the in-air
  // arm asks none).
  for (let i = 0; i < 40; i++) flock.update(FRAME_SECONDS)
  expect(flock.all().some((one) => one.aloft)).toBe(false)
  // exe: 0x43900B..0x439058 — FT_WATER and effect 0x1F (lib/game/engine.ts
  // turns the event into the effect).
  expect(events.filter((one) => one.kind === 'fishLanded').length).toBeGreaterThan(0)
})

test('#728 R4: a thing gone from the world list takes its follower\'s hold with it', { tag: '@nodata' }, () => {
  let things: Thing[] = [
    { key: 'object:5', kind: ThingKind.Bog, x: 0, y: -100, z: 0, out: false, health: 0, computerInCampaign: false, acting: false }
  ]
  const flock = createAnimalFlock(world({ things: () => things }), () => undefined)
  flock.start()
  // Long enough for some bee or butterfly to have chosen the outhouse.
  let follower = -1
  for (let i = 0; i < 20000 && follower < 0; i++) {
    flock.update(FRAME_SECONDS)
    follower = flock.all().findIndex((one) => one.follows === 'object:5')
  }
  expect(follower).toBeGreaterThanOrEqual(0)
  // exe: 0x4A7F24..0x4A7F31 — the object destructor zeroes [[obj'+0x14]+0xA8].
  things = []
  flock.update(FRAME_SECONDS)
  expect(flock.all()[follower].follows).toBeNull()
})

test('#728 R4: the world list in creation order — records by id, a pig at its marker, boots after', { tag: '@nodata' }, () => {
  // exe: objects/load-order.md — the list appends, records in record order, a
  // pig made at its spawn marker's record (0x4A5E7E), a made thing after.
  const target = (id: number, over: Partial<Target>): Target =>
    ({ id, x: 0, y: 0, z: 0, bog: false, built: undefined, ...over }) as Target
  const pigOf = (id: number): Pig =>
    ({ id, position: { x: 1, y: -50, z: 2 }, body: { footOffset: 10 }, health: 40, gone: false }) as unknown as Pig
  const pigs = [pigOf(1), pigOf(2)]
  const records = new Map([
    [1, 7],
    [2, 2]
  ])
  const list = thingsOf({
    pigs,
    targets: [target(3, { bog: true }), target(4, {}), target(900, { built: 'BOOTS' }), target(6, {})],
    names: new Map([
      [3, 'BOG'],
      [4, 'TREE1'],
      [6, 'BOOTS']
    ]),
    recordOf: (pig) => records.get(pig.id) ?? null,
    waiting: (pig) => pig.id === 2,
    acting: pigs[0],
    computerInCampaign: () => false
  })
  expect(list.map((one) => one.key)).toEqual(['pig:2', 'object:3', 'object:6', 'pig:1', 'object:900'])
  expect(list.map((one) => one.kind)).toEqual([ThingKind.Pig, ThingKind.Bog, ThingKind.Boots, ThingKind.Pig, ThingKind.Boots])
  // A pig waiting to come on is on the list, scored nothing (0x43961D); the
  // pig's point is its body's origin (lib/game/body.ts).
  expect(list[0].out).toBe(true)
  expect(list[3]).toMatchObject({ acting: true, out: false, y: -60, health: 40 })
})
