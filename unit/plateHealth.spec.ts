// PHASE 002 — the health on a name plate: whose, and the one battle that shows
// nobody's. `scanner/name-plate.md` in the disasm repo. Pure.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { NO_BODY } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mapAt } from '../src/lib/game/missions'
import { plateHealth, platedInside, platesShowHealth } from '../src/lib/game/plateHealth'
import { PROVING_GROUND } from '../src/lib/game/provingGround'
import { terrain, terrainBlocks } from './fixture'

test('the campaign\'s BOOT CAMP shows the name alone, and every other battle the health too', { tag: '@nodata' }, () => {
  // exe: 0x45A805..0x45A815 — the number of sides [0x5206F0] is 1 and the
  // campaign position [0x51F17B] is 0.
  expect(mapAt(0)).toBe('CAMP')
  expect(platesShowHealth(1, 'CAMP')).toBe(false)
  // The next mission, and a game of more sides on the same ground.
  expect(platesShowHealth(1, mapAt(1)!)).toBe(true)
  expect(platesShowHealth(2, 'CAMP')).toBe(true)
  // The remake's own proving ground is no campaign position.
  expect(platesShowHealth(1, PROVING_GROUND)).toBe(true)
})

test('a pig reads its own health, and its mount\'s inside one, in whole points dropped downward', { tag: '@nodata' }, () => {
  // exe: 0x45A761, 0x45A769 — [pig+0x4C] >> 7.
  expect(plateHealth({ health: 43.7265625 }, null)).toBe(43)
  expect(plateHealth({ health: -0.5 }, null)).toBe(-1)
  // exe: 0x45A7AC..0x45A7BF, 0x45A7CC..0x45A7DF — [[pig+0x170]+0x4C] >> 7.
  expect(plateHealth({ health: 43 }, { health: 75 * 128 + 127, first: true })).toBe(75)
})

test('of the pigs in one mount only the first has a plate', { tag: '@nodata' }, () => {
  // exe: 0x459BC9..0x459C0F — the pig of the list's first node.
  expect(platedInside({ health: 128, first: true })).toBe(true)
  expect(platedInside({ health: 128, first: false })).toBe(false)
  expect(platedInside(null)).toBe(true)
})

test('the engine says of a pig in a building what the building has left, and who went in first', { tag: '@nodata' }, () => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one', 'two', 'out'] }],
    spawns: [0, 1, 2].map((at) => ({ x: 3000 + at * 600, z: 0, heading: 0, body: NO_BODY }))
  })
  const shelter = {
    id: 1,
    name: 'SHELTER',
    x: 0,
    y: 176,
    z: 0,
    yaw: 0,
    shape: 1,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: []
  } as unknown as MapObject
  const still: ClipFrames = { frameCount: 20, rotations: new Float32Array(20 * 15 * 3) }
  const flat = (): number => 0
  const none = (): Record<string, never> => ({})
  const query = terrain(flat, none)
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, none),
      terrainArt: [],
      objects: [shelter],
      clips: Array.from({ length: 100 }, () => still),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus: createBus(),
    onChanged: () => {},
    query,
    computer: () => false
  })
  const [one, two, out] = game.players[0].pigs
  const [mount] = engine.indoors.all()
  // The second of the squad in first: the order is the mount's, not the squad's.
  for (const pig of [two, one]) engine.indoors.seat(pig, mount, createLocomotion(query, pig.position.x, pig.position.z, 0))
  const housing = (id: number): unknown => engine.snapshot().pigs.find((shot) => shot.id === id)?.housing
  // exe: 0x4C2E08 row 5, read at 0x43F1CE (objects/buildings.md) — a SHELTER's
  // hundred points in 128ths.
  const health = 12800
  expect(housing(two.id)).toEqual({ health, first: true })
  expect(housing(one.id)).toEqual({ health, first: false })
  expect(housing(out.id)).toBeNull()
})
