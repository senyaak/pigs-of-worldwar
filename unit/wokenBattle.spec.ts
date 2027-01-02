// PHASE 002 (domain) — A BREAKABLE KNOCKED LOOSE IN A WHOLE BATTLE: the engine steps
// it, the snapshot draws it, the waits wait for it, and it leaves the map with no
// blow's wait begun. Pure, the whole headless engine on made ground.
//
// `[exe]` `objects/woken-life.md` in the disasm repo; what the piece itself does is
// unit/wokenPiece.spec.ts's.

import { expect, test } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { settling } from '../src/lib/game/battle/waits'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'
import { stillCore } from './stillCore'

const WALL: MapObject = {
  id: 1,
  name: 'STW04PPP',
  type: 0,
  x: 3000,
  y: 64,
  z: 3000,
  yaw: Math.PI / 2,
  pitch: 0,
  roll: 0,
  shape: 0,
  box: { x: 128, y: 128, z: 128 },
  // Placed, and in games of one to four players.
  flags: 0x3f,
  contents: null,
  fields: new Int16Array(31).fill(60, 12, 13)
}

/** A floor lying on the wall, its upper face 160 up. */
const FLOOR: MapObject = {
  ...WALL,
  id: 2,
  name: 'STF01PPP',
  y: 144,
  box: { x: 512, y: 32, z: 512 },
  fields: new Int16Array(31).fill(60, 12, 13)
}

const battle = (objects: MapObject[] = [WALL], seed?: number) => {
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE'] },
      { name: 'THEIRS', pigNames: ['CHARLIE'] }
    ],
    spawns: [
      { x: 0, z: 0, body: NO_BODY },
      { x: -4096, z: -4096, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects, clips: [], skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    seed
  })
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds / STEP_SECONDS); i++) engine.update(STEP_SECONDS)
  }
  run(0.5)
  return { engine, events, run, bus, pig: game.players[1].pigs[0] }
}

test('the engine steps it and the snapshot has it where it is', { tag: '@nodata' }, () => {
  const { engine, run } = battle()
  expect(engine.snapshot().loose).toEqual([])
  const body = engine.woken.wake(WALL.id)
  if (body === null) throw new Error('the wall did not wake')
  body.velocity = { x: 40, y: -60, z: 0 }
  run(0.4)
  const [drawn] = engine.snapshot().loose
  expect(drawn.id).toBe(WALL.id)
  // Ten frames at 40, a 128th lost on each, drawn up to a frame behind.
  expect(drawn.x - WALL.x).toBeGreaterThan(320)
  expect(drawn.x - WALL.x).toBeLessThan(400)
  expect(drawn.y).toBeLessThan(-64)
})

test('it leaves the map by itself, with no blow\'s wait begun', { tag: '@nodata' }, () => {
  const { engine, events, run } = battle()
  expect(engine.obstacles.blocks(WALL.x, WALL.z, 0, 0)).toBe(true)
  engine.woken.wake(WALL.id)
  // exe: 0x48EA59..0x48EA6D — over 100 frames of 40 ms awake.
  run(3.9)
  expect(engine.targets.some((one) => one.id === WALL.id)).toBe(true)
  expect(events.filter((one) => one.kind === 'broke')).toEqual([])
  for (let i = 0; i < 60 && !events.some((one) => one.kind === 'broke'); i++) engine.update(STEP_SECONDS)
  expect(events.filter((one) => one.kind === 'broke')).toMatchObject([{ target: WALL.id, worn: true }])
  expect(engine.targets.some((one) => one.id === WALL.id)).toBe(false)
  expect(engine.obstacles.blocks(WALL.x, WALL.z, 0, 0)).toBe(false)
  // The wait that stops the turn is the one after a weapon's use
  // (`turns/aftermath.md`), and nobody used one.
  expect(engine.snapshot().aftermath).toBeNull()
})

test('every wait for the world to be still waits for it', { tag: '@nodata' }, () => {
  // exe: turns/aftermath.md, 0x415420 — quiet only with the awake list empty.
  expect(settling(stillCore({}))).toBe(false)
  expect(settling(stillCore({ woken: { awake: () => 1, counting: () => false } }))).toBe(true)
  // exe: 0x48E518 — and `[0x537FC0]`, which one counting down to its wake raises.
  expect(settling(stillCore({ woken: { awake: () => 0, counting: () => true } }))).toBe(true)
})

test.describe('a wall blown away', () => {
  /** The wall gone to a blow, as every weapon breaks a piece. */
  const blowAway = ({ engine, bus }: ReturnType<typeof battle>): void => {
    engine.targets.splice(engine.targets.findIndex((one) => one.id === WALL.id), 1)
    bus.emit({ kind: 'broke', target: WALL.id, at: { x: WALL.x, y: -WALL.y, z: WALL.z }, bog: false })
  }

  test('the floor on it comes down, a short moment later', { tag: '@nodata' }, () => {
    const one = battle([WALL, FLOOR])
    const { engine, run } = one
    blowAway(one)
    // exe: 0x4A9DF3..0x4A9DF9 — two to nine updates of 40 ms.
    run(0.04)
    expect(engine.woken.awake()).toBe(0)
    expect(engine.woken.counting()).toBe(true)
    run(0.4)
    expect(engine.snapshot().loose.map(({ id }) => id)).toEqual([FLOOR.id])
    run(1)
    const [floor] = engine.snapshot().loose
    // Down from 144, and thrown 70 to 101 a frame to the side (0x48E714).
    expect(-floor.y).toBeLessThan(100)
    expect(Math.hypot(floor.x - FLOOR.x, floor.z - FLOOR.z)).toBeGreaterThan(300)
    // …and nobody walks into it, or stands on it, where it was.
    expect(engine.obstacles.standOn(FLOOR.x, FLOOR.z, -160, 0)).toBeNull()
  })

  test('a pig on that floor drops with it, and lands', { tag: '@nodata' }, () => {
    // A stream that throws the floor clear of the pig: which way it goes is a roll
    // (0x48E714), and one that lands under him is what he then stands on.
    const one = battle([WALL, FLOOR], 1)
    const { engine, events, pig, run } = one
    pig.position = { x: FLOOR.x + 150, y: -160, z: FLOOR.z }
    run(0.1)
    blowAway(one)
    run(0.8)
    // exe: 0x4A9DE2..0x4A9DEA found with its feet up; 0x46CD1B woken, then thrown from
    // rest (0x46D1A2).
    expect(events.filter((event) => event.kind === 'flung')).toMatchObject([{ pig: pig.id, vx: 0, vy: 0, vz: 0 }])
    run(3)
    expect(engine.battle.aloft(pig)).toBe(false)
    expect(pig.position.y).toBeGreaterThan(-1)
  })
})
