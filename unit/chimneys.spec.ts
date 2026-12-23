// PHASE 002 (domain) — THE CHIMNEYS OF A BATTLE SMOKE (#928): from the first world step, on
// and on, half a box over each chimney's middle, until the chimney is broken. The whole
// headless engine, with EYRIE's windmill as its map has it. What the smoke does by itself:
// unit/chimneySmoke.spec.ts.
//
// `effects/chimney-smoke.md` in the disasm repo.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import type { Effect } from '../src/lib/game/effects'
import { Game } from '../src/lib/game/game'
import type { Mote } from '../src/lib/game/motes'
import { liveMotes } from '../src/lib/game/particleSlots'
import { objectFromFields } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'

/** A record as the file has it: its place, id and yaw, its box in 64ths, z first, its
 * health and its flags. */
const record = (
  name: MapObject['name'],
  [x, y, z]: [number, number, number],
  id: number,
  yaw: number,
  box: [number, number, number],
  flags: number
): MapObject => {
  const fields = new Int16Array(31)
  fields.set([x, y, z, id, 0, yaw, 0, 0, ...box, 0, 255, flags])
  return objectFromFields(name, fields)
}

/** EYRIE.POG's records 41 to 43 ([measured] effects/chimney-smoke.py prints the chimney's). */
const WINDMILL = record('WINDM', [3328, 2624, -2304], 42, 0, [8, 26, 8], 0x7f)
const CHIMNEY = record('CHIM', [3200, 3374, -2112], 43, 2064, [1, 2, 1], 0x7f)
const SAILS = record('WIN_SH', [3318, 3228, -2640], 44, 0, [32, 4, 1], 0x3f)

const battle = (objects: MapObject[], seed?: number, bus: BattleBus = createBus()): Engine =>
  createEngine({
    world: {
      game: new Game({
        players: [
          { name: 'OURS', pigNames: ['ABLE'] },
          { name: 'THEIRS', pigNames: ['CHARLIE'] }
        ],
        spawns: [
          { x: 9000, z: 9000, body: NO_BODY },
          { x: -9000, z: -9000, body: NO_BODY }
        ]
      }),
      blocks: terrainBlocks(() => 0),
      terrainArt: [],
      objects,
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(() => 0),
    ...(seed === undefined ? {} : { seed })
  })

/** What a chimney smokes in the battle's list. */
const smokes = (engine: Engine): Effect[] => engine.effects.all().filter(({ chimney }) => (chimney ?? null) !== null)

const puffs = (engine: Engine): Mote[] => smokes(engine).flatMap(({ particles }) => liveMotes(particles.slots))

test('R1 R3: the first step lights it, 64 over the chimney\'s middle, the wind the sails\'', { tag: '@nodata' }, () => {
  const engine = battle([WINDMILL, CHIMNEY, SAILS])
  expect(puffs(engine)).toEqual([])
  engine.advance(1)
  // exe: 0x48DF3F, 0x48E0CA..0x48E1FE — in the prop's first update, and the walk goes on to
  // the newborn in the same step (0x4A896B): its first puff and the one its first update
  // lays, fewer than three being up (0x48BB14), are a frame on.
  const first = puffs(engine)
  expect(first).toHaveLength(2)
  for (const one of first) {
    // exe: 0x48914D, 0x48BB30 — the type.
    expect(one.kind.type).toBe(0x2d)
    expect(one.age).toBe(3)
    // exe: 0x48E0D7..0x48E175 — (3200, 3374 + 64, −2112), y up; a step on, 37 up and 3 along
    // +z, W being the sails' 0 (0x48D204, 0x487A92); the jitter is −5..+4 on each axis.
    for (const [is, over] of [
      [one.x, 3200],
      [-one.y, 3374 + 64 + 37],
      [one.z, -2112 + 3]
    ]) {
      expect(is).toBeGreaterThanOrEqual(over - 5)
      expect(is).toBeLessThanOrEqual(over + 4)
    }
    expect([one.dx, one.dy, one.dz]).toEqual([0, -37, 3])
  }
})

test('R1: it is made once and goes on, turn after turn', { tag: '@nodata' }, () => {
  const engine = battle([WINDMILL, CHIMNEY, SAILS])
  engine.advance(1)
  const [smoke] = smokes(engine)
  for (let i = 0; i < 40; i++) {
    engine.advance(100)
    const smoking = smokes(engine)
    expect(smoking).toHaveLength(1)
    expect(smoking[0]).toBe(smoke)
  }
})

test('R1: every chimney has its own, and no other prop smokes', { tag: '@nodata' }, () => {
  const other = record('CHIM', [-3200, 1000, 500], 50, 0, [1, 4, 1], 0x7f)
  const engine = battle([WINDMILL, CHIMNEY, SAILS, other])
  engine.advance(1)
  // exe: 0x48E15F — half its own box over its own middle.
  expect(engine.effects.all().map((one) => one.at)).toEqual([
    { x: 3200, y: -(3374 + 64), z: -2112 },
    { x: -3200, y: -(1000 + 128), z: 500 }
  ])
  const bare = battle([WINDMILL, SAILS])
  bare.advance(100)
  expect(bare.effects.all()).toEqual([])
})

test('R3: without sails the wind is a roll of the battle\'s stream', { tag: '@nodata' }, () => {
  const way = (seed: number): number[] => {
    const engine = battle([WINDMILL, CHIMNEY], seed)
    engine.advance(1)
    const [{ dx, dz }] = puffs(engine)
    return [dx, dz]
  }
  // exe: 0x48F010..0x48F01A. The same battle has the same wind, and others others: a push is
  // up to 128/40 cut, so −3..3 each way.
  expect(way(7)).toEqual(way(7))
  const ways = new Set(Array.from({ length: 40 }, (_, seed) => way(seed).join()))
  expect(ways.size).toBeGreaterThan(5)
})

test('a chimney broken takes its smoke with it, the puffs in the air too', { tag: '@nodata' }, () => {
  const bus = createBus()
  const engine = battle([WINDMILL, CHIMNEY, SAILS], undefined, bus)
  engine.advance(120)
  expect(puffs(engine).length).toBeGreaterThan(5)
  bus.emit({ kind: 'broke', target: WINDMILL.id, at: { x: 3328, y: -2624, z: -2304 }, bog: false })
  engine.advance(3)
  expect(puffs(engine).length, 'another prop went').toBeGreaterThan(5)
  bus.emit({ kind: 'broke', target: CHIMNEY.id, at: { x: 3200, y: -3374, z: -2112 }, bog: false })
  // exe: 0x48D6F9, then the end of the effect's next update (0x4A8985), a frame of 40 ms:
  // three of the engine's steps are one at least.
  engine.advance(3)
  expect(puffs(engine)).toEqual([])
  engine.advance(300)
  expect(puffs(engine)).toEqual([])
})
