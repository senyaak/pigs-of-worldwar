// PHASE 002 (domain) — a computer pig that starts OFF THE FIELD waits, and
// comes in at its handover by aeroplane, from exactly 2560 up, under a canopy
// with its sound (#560). Pure: a headless engine on fixture ground.
//
// `[exe]`:
// - `objects/getting-inside.md`, field 28 bit 6: the constructor's arm
//   0x466FAD gives such a pig state 1 (0x466FBC), clears its drawn byte
//   (0x466FB9) and takes it out of the physics (0x466FD1); it comes in at the
//   handover count `[pig+0x3A2]`, field 29 (0x4A6150, 0x4A6159).
// - the walker 0x4973B5..0x4973F2 (`damage/respawn.md`, `army/final-army.md`
//   § 5) lets a state-1 pig in once `[game+0x40C]` has reached its
//   `[pig+0x3A2]` and its side has fewer than seven on the field that are
//   neither removed nor waiting (0x499040, 0x4973E4).
// - the arrival 0x467820 (`parachute/drop-heights.md` § The arrival): lifted
//   exactly 0xA00 with no random part (0x46789E..0x4678C9), BG_PLANE at 70
//   (0x4678D6), `StartParachuting(1)` with P_CHUTE (0x4678DF).
// - `Team::NextPig` passes over state 1 outside the score game
//   (0x4993CB..0x4993ED), and 0x4990D0 calls a side out when its every pig is
//   in state 8 or 1 (`objects/dead-pig-put-out.md`).

import { test, expect } from '@playwright/test'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { EndCode } from '../src/lib/game/endOfGame'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { FIELD_CAP, Game } from '../src/lib/game/game'
import type { Pig, PigSpawn } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { restingY } from '../src/lib/game/locomotion'
import { mapSquads } from '../src/lib/game/muster'
import { ARRIVAL_HEIGHT } from '../src/lib/game/parachute'
import { pigBlips } from '../src/lib/game/scanner'
import { TILE_WATER } from '../src/lib/formats/pmg'
import type { MapObject } from '../src/lib/formats/pog'
import type { Team } from '../src/lib/game/teams'
import { terrain, terrainBlocks } from './fixture'

/** KEEP's two off-field markers, records 25 and 26: `CO_ME`, field 28 = 0x40,
 * field 29 = 30 (`[measured]` `objects/start-inside.py`). */
const KEEP_ARRIVES = 30
/** `CO_ME`'s class (lib/game/spawns.ts: CO_ME 4). */
const COMMANDO = 4
/** Field 28 bit 6, off the field (0x4A5CF9..0x4A5D04). */
const OFF_FIELD = 0x40
/** Field 28 bit 0, the player's marker (0x4A5D2A). */
const PLAYER = 1
/** The marker flags' parachute bit (bit 6 of field 13's low byte, 0x4A60C0). */
const CHUTE = 0x40
/** A lake tile, where `IsInWater` agrees (lib/game/terrain.ts `isWater`). */
const LAKE = TILE_WATER | 4

/** A spawn marker of side `side`, with field 28 and field 29 as given. */
const marker = (id: number, side: number, field28: number, field29 = 0, chute = false): MapObject => {
  const fields = new Int16Array(31)
  fields[28] = field28
  fields[29] = field29
  return {
    name: 'CO_ME',
    id,
    type: COMMANDO,
    x: id * 512,
    y: 0,
    z: 0,
    yaw: 0,
    box: { x: 0, y: 0, z: 0 },
    flags: (1 << (8 + side)) | (chute ? CHUTE : 0),
    contents: null,
    fields
  } as unknown as MapObject
}

const TEAMS: Team[] = [
  { name: 'A', pigNames: ['A1', 'A2', 'A3'] },
  { name: 'B', pigNames: ['B1', 'B2', 'B3', 'B4'] }
]

/** KEEP's shape: our one pig, their one standing and their two off the field
 * until handover 30. The two off-field ones stand in a lake. */
const KEEP_SPAWNS: PigSpawn[] = [
  { x: 2048, z: 2048 },
  { x: 4096, z: 4096 },
  { x: -4096, z: 4096, pigClass: COMMANDO, offField: { arrives: KEEP_ARRIVES } },
  { x: -4096, z: -4096, pigClass: COMMANDO, offField: { arrives: KEEP_ARRIVES } }
]

/** A headless engine over `spawns`, two sides, every event kept; ground flat
 * at nought, a lake west of x = −2048. No canopy art: nobody opens the level
 * under one, and an arrival comes down all the same. */
function rig(spawns: PigSpawn[] = KEEP_SPAWNS, names: string[][] = [['a'], ['b', 'c1', 'c2']]) {
  const game = new Game({
    players: names.map((pigNames, side) => ({ name: side === 0 ? 'A' : 'B', pigNames })),
    spawns
  })
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const lake = (x: number): { type: number } | Record<string, never> => (x < -2048 ? { type: LAKE } : {})
  const query = terrain(flat, lake)
  const engine: Engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat, lake),
      terrainArt: [],
      objects: [],
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query
  })
  // The opening's frame: nothing drops, the first card goes up.
  engine.update(STEP_SECONDS)
  const pigs = game.players.flatMap((player) => player.pigs)
  return { game, engine, events, query, pigs }
}

/** Run the turn out and hand over on the spot: the clock cut to nothing, the
 * beat at the end of the turn cut (`cutTurnBeat`). */
function handOver(game: Game, engine: Engine): void {
  game.cutTurnStart()
  game.hurryTurn(STEP_SECONDS / 2)
  engine.update(STEP_SECONDS)
  engine.battle.cutTurnBeat()
}

test('R1: KEEP\'s two off-field markers make pigs that wait for handover 30, and off the field beats the drop', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md, field 28 bit 6 into the constructor's
  // fifth argument through 0x4A6110; field 29 into [pig+0x3A2] (0x4A6159).
  // Off the field wins over the drop: the arm jumps past the lift (0x466FE2).
  const objects = [
    marker(1, 0, PLAYER),
    marker(25, 1, OFF_FIELD, KEEP_ARRIVES),
    marker(26, 1, OFF_FIELD, KEEP_ARRIVES, true),
    marker(27, 1, OFF_FIELD, 0),
    marker(28, 1, 0)
  ]
  const [, theirs] = mapSquads(objects, TEAMS, [])
  expect(theirs.spawns.map((at) => [at.offField, at.drop])).toEqual([
    [{ arrives: KEEP_ARRIVES }, undefined],
    [{ arrives: KEEP_ARRIVES }, undefined],
    // exe: a field 29 of nought leaves the constructor's 0xFFFF (0x466DFC,
    // 0x4A6157), which the walker never lets in (0x4973C4).
    [{ arrives: null }, undefined],
    [undefined, undefined]
  ])
})

test('R1: on KEEP the two off-field pigs are not drawn, take no turn and are no body', { tag: '@nodata' }, () => {
  const { game, engine, pigs } = rig()
  const [, b, c1, c2] = pigs
  const health = [c1.health, c2.health]
  // Not drawn — exe: 0x466FB9 clears the drawn byte; the engine's own picture
  // of the battle carries neither, nor does the map (0x44E4E4,
  // scanner/inside-blip.md: a pig with that byte clear is drawn only inside).
  expect(engine.snapshot().pigs.map((one) => one.id)).toEqual([pigs[0].id, b.id])
  const scene = {
    away: (pig: Pig) => game.waiting(pig),
    inside: (pig: Pig) => engine.indoors.inside(pig) !== null,
    targeting: false
  }
  const blips = pigBlips(game.players, 1, 0, scene, SHIPPED_PATCHES)
  expect(blips.map((one) => one.x)).toEqual([pigs[0].position.x, b.position.x])
  // No turn — exe: Team::NextPig passes over state 1 (0x4993CB..0x4993ED).
  // Every one of side B's turns before handover 30 is B1's.
  for (let turn = 1; turn < KEEP_ARRIVES; turn++) {
    handOver(game, engine)
    expect(game.handovers).toBe(turn)
    expect(game.currentPig === c1 || game.currentPig === c2, `handover ${turn}`).toBe(false)
  }
  // No body — exe: out of the physics and the world's list (0x466FD1..0x466FDD).
  // Twenty-nine turns stood in a lake drowned neither.
  expect([c1.health, c2.health]).toEqual(health)
  expect(game.waiting(c1) && game.waiting(c2)).toBe(true)
})

test('R2: at handover 30 both come down from exactly 2560 under a canopy, with the plane and its sound; the card waits for them', { tag: '@nodata' }, () => {
  const { game, engine, events, query, pigs } = rig()
  const [, , c1, c2] = pigs
  for (let turn = 1; turn < KEEP_ARRIVES; turn++) handOver(game, engine)
  const from = events.length
  handOver(game, engine)
  expect(game.handovers).toBe(KEEP_ARRIVES)
  // exe: 0x46789E..0x4678C9 — y + 0xA00, no roll.
  expect(ARRIVAL_HEIGHT).toBe(0xa00)
  for (const pig of [c1, c2]) {
    expect(game.waiting(pig)).toBe(false)
    expect(restingY(query, pig.position.x, pig.position.z) - pig.position.y).toBeCloseTo(0xa00)
  }
  // exe: 0x4678D6 the aeroplane, then 0x4678DF StartParachuting(1): the
  // canopy WITH P_CHUTE — for each, in the pig list's order (0x4973A2).
  const came = events.slice(from).filter((event) => event.kind === 'arrived' || event.kind === 'dropOpened')
  expect(came).toEqual([
    { kind: 'arrived', pig: c1.id },
    { kind: 'dropOpened', pig: c1.id, sounded: true },
    { kind: 'arrived', pig: c2.id },
    { kind: 'dropOpened', pig: c2.id, sounded: true }
  ])
  // exe: mode 4 waits with [game+0x535] up until the world is still, and only
  // then reaches the card (0x491119..0x4911E0): no card while they hang.
  expect(events.slice(from).some((event) => event.kind === 'turnBegan')).toBe(false)
  let steps = 0
  while (engine.dropIn.running() && steps < 2000) {
    expect(game.starting, 'the turn has not begun while they come down').toBe(true)
    engine.update(STEP_SECONDS)
    steps++
  }
  expect(engine.dropIn.running(), 'both are down').toBe(false)
  // …and the card goes up once the world has stood still for five frames
  // (0x491175, 0x415420).
  for (let still = 0; still < 6 * (FRAME_SECONDS / STEP_SECONDS); still++) engine.update(STEP_SECONDS)
  expect(events.slice(from).filter((event) => event.kind === 'turnBegan')).toHaveLength(1)
  for (const pig of [c1, c2]) {
    expect(pig.position.y).toBeCloseTo(restingY(query, pig.position.x, pig.position.z))
    expect(engine.snapshot().pigs.some((one) => one.id === pig.id)).toBe(true)
  }
})

test('R2: a side with seven on the field keeps its off-field pig waiting until one is removed', { tag: '@nodata' }, () => {
  // exe: 0x499040 counts the side's pigs not in state 8 nor 1, and the walker
  // lets one in only under seven (0x4973E4). A dead pig still on the map
  // (state 6) counts; one whose death has played out (state 8, `gone`) does not.
  expect(FIELD_CAP).toBe(7)
  const standing: PigSpawn[] = Array.from({ length: FIELD_CAP }, (_, at) => ({ x: at * 512, z: 1024 }))
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['a'] },
      { name: 'B', pigNames: [...standing.map((_, at) => `b${at}`), 'late'] }
    ],
    spawns: [{ x: 0, z: 0 }, ...standing, { x: 0, z: 4096, offField: { arrives: 1 } }]
  })
  const late = game.players[1].pigs[FIELD_CAP]
  game.endTurn()
  expect(game.letIn()).toEqual([])
  expect(game.waiting(late)).toBe(true)
  const fallen = game.players[1].pigs[0]
  die(fallen)
  expect(game.letIn(), 'a body still on the map counts').toEqual([])
  fallen.gone = true
  expect(game.letIn()).toEqual([late])
  expect(game.waiting(late)).toBe(false)
})

test('R2: a side whose only pigs left are off the field is down at the handover', { tag: '@nodata' }, () => {
  // exe: 0x4990D0 calls a side out when its every pig is in state 8 or 1, and
  // the verdict 0x4966A0 counts the sides so (objects/dead-pig-put-out.md);
  // it is asked before the walker lets anyone in.
  const { game, engine, events, pigs } = rig()
  const [, b] = pigs
  die(b)
  handOver(game, engine)
  expect(events.filter((event) => event.kind === 'missionOver')).toEqual([
    { kind: 'missionOver', won: true, end: EndCode.Won, turns: 1 }
  ])
})
