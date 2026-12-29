// PHASE 002 (domain) — #1002: THE COMPUTER'S PIG SENT FOR THE SHORE MID-TURN.
//
// The arm of a mine or a charge, in a swimming clip, calls `Pig::MakeForShore`
// on its own pig and answers no input (`ai/executor-arms.md` § The arms,
// 0x4462FD..0x44630C, in the disasm repo): the pig is put in state 2 to the
// nearest dry tile the search finds (`water/notes.md`, 0x472DD0..0x473308) and
// its own update walks it there, while its turn runs on. Two layers here: the
// walk home's entry for that call (lib/game/walkHome.ts, `makeForShore`), and a
// whole headless battle whose scripted brain orders it (lib/game/orders.ts,
// `shore`). The brain's rung is unit/grunt.spec.ts.

import { expect, test } from '@playwright/test'

import type { AiFacts } from '../src/lib/game/ai'
import { NO_BODY } from '../src/lib/game/body'
import { localBrain, remoteBrain } from '../src/lib/game/brainPort'
import type { BrainPort, BrainReply } from '../src/lib/game/brainPort'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createGruntBrain } from '../src/lib/game/grunt'
import { createWaterMemo } from '../src/lib/game/pathgrid'
import { stillClock } from '../src/lib/game/searchClock'
import { createDrowning } from '../src/lib/game/drowning'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { ANIM, createLocomotion, inWater } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import type { Order } from '../src/lib/game/orders'
import { SKILL } from '../src/lib/game/skills'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { createWalkHome } from '../src/lib/game/walkHome'
import { createStepMemory } from '../src/lib/game/sidestep'
import type { Bone } from '../src/lib/formats/hir'
import { terrain, terrainBlocks } from './fixture'

const TILE = 512
/** The column or row a world coordinate is on: (x + 0x4000) >> 9 (0x472DD0). */
const tileOf = (at: number): number => Math.floor((at + 16384) / TILE)
/** …and its centre: (col << 9) − 0x3F00 (0x4732B0). */
const centreOf = (tile: number): number => tile * TILE - 0x3f00

/** Water, type 4 with bit 5, up to this column; dry ground from it on. Well
 * inside the box (tiles 8..0x37), so nothing of the line is asked. */
const SHORE_COL = 30
const WATER = 0x24
/** The dry tile's near edge: the first step past it is out. */
const EDGE = centreOf(SHORE_COL) - TILE / 2
/** The pig's start, the centre of the tile two short of the shore, on row 32. */
const START = { x: centreOf(SHORE_COL - 2), z: centreOf(32) }

const tileType = (x: number): number => (tileOf(x) < SHORE_COL ? WATER : 0)
const flat = (): number => 0
const lake = (): TerrainQuery => terrain(flat, (x) => ({ type: tileType(x) }))

const pigAt = (x: number, z: number): Pig =>
  ({
    id: 1,
    name: 'SAPPER',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: Math.PI / 2,
    pigClass: 0,
    record: 0,
    steps: createStepMemory(),
    gone: false,
    drop: null
  }) as unknown as Pig

/** The walk home over the lake with the battle's drowning before it, as
 * battle.ts orders the two, `pig` the acting pig and the mode not 13. */
const rig = (pig: Pig): { home: ReturnType<typeof createWalkHome>; worn: Map<number, number>; heard: BattleEvent[]; frames: (count: number) => void } => {
  const query = lake()
  const pigs = [pig]
  const worn = new Map<number, number>()
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
    if (event.kind === 'hurt') home.hurt(event.pig)
  }
  const drowning = createDrowning({ pigs: () => pigs, query, training: false, poison: { afflict: () => {} }, players: 1 }, emit)
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => pigs,
    query,
    obstacles: { ...NO_OBSTACLES, live: () => [] },
    training: false,
    riding: () => false,
    tumbles: { has: () => false, aloft: () => false, adopt: () => {}, flight: () => undefined, drop: () => {} },
    wear: (one, clip) => worn.set(one.id, clip),
    worn: (one) => worn.get(one.id) ?? null,
    soaked: (one) => drowning.soaked(one),
    mad: () => false,
    asks: () => null,
    emit
  })
  const steps = Math.round(FRAME_SECONDS / STEP_SECONDS)
  const frames = (count: number): void => {
    for (let k = 0; k < count * steps; k++) {
      drowning.update(STEP_SECONDS, { acting: pig, walkAway: false, aloft: () => false, attacking: () => false, riding: () => false })
      home.update(STEP_SECONDS, {
        acting: pig,
        walkAway: false,
        loco: createLocomotion(query, pig.position.x, pig.position.z, pig.heading),
        fall: () => {},
        stepsTo: () => {}
      })
    }
  }
  return { home, worn, heard, frames }
}

test('#1002 R1: the acting pig sent for the shore mid-turn swims to the nearest dry tile and is out', { tag: '@nodata' }, () => {
  const pig = pigAt(START.x, START.z)
  const { home, worn, frames } = rig(pig)
  frames(20)
  // exe: water/notes.md, 0x470072 — the water's own search takes the acting pig
  // only in mode 13: in its turn it stays where it is.
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBe(START.x)
  // exe: ai/executor-arms.md § The arms, 0x446300 — the arm's own call.
  home.makeForShore(pig)
  // exe: water/notes.md, 0x473302 — state 2, whatever the mode.
  expect(home.walking(pig)).toBe(true)
  frames(5)
  expect(pig.position.x).toBeGreaterThan(START.x)
  expect(pig.position.z).toBe(START.z)
  expect(worn.get(pig.id)).toBe(ANIM.SWIM)
  frames(200)
  // exe: terrain/boundary.md, state 2 — straight at the found tile (the ray
  // +x, two tiles off, the nearest of the eight by dx² + dz², 0x47321F), and out
  // on the first step on dry ground inside the box (0x46DFBC..0x46E0CD).
  expect(home.walking(pig)).toBe(false)
  expect(pig.position.x).toBeGreaterThanOrEqual(EDGE)
  expect(pig.position.x).toBeLessThan(EDGE + 100)
  expect(pig.position.z).toBe(START.z)
  expect(isDead(pig)).toBe(false)
})

test('#1002 R1: with no dry tile on any ray the pig is gone on the spot, the drowning’s arm', { tag: '@nodata' }, () => {
  const query = terrain(flat, () => ({ type: WATER }))
  const pig = pigAt(START.x, START.z)
  const heard: BattleEvent[] = []
  const home = createWalkHome({
    outOfPhysics: (pig) => pig.gone,
    pigs: () => [pig],
    query,
    obstacles: { ...NO_OBSTACLES, live: () => [] },
    training: false,
    riding: () => false,
    tumbles: { has: () => false, aloft: () => false, adopt: () => {}, flight: () => undefined, drop: () => {} },
    wear: () => {},
    worn: () => null,
    soaked: () => 0,
    mad: () => false,
    asks: () => null,
    emit: (event) => void heard.push(event)
  })
  home.makeForShore(pig)
  // exe: water/notes.md, 0x47317A; terrain/boundary.md — no ray found a tile:
  // the pig dies where it is (0x4730D5..0x47320F, lib/game/noShore.ts).
  expect(home.walking(pig)).toBe(false)
  expect(heard.filter((event) => event.kind === 'killed').map((event) => event.kind === 'killed' && event.pig)).toEqual([pig.id])
})

// ---- the whole battle: a scripted brain orders it ----

const CLIP_FRAMES = 20
const STILL: ClipFrames[] = Array.from({ length: 100 }, () => ({ frameCount: CLIP_FRAMES, rotations: new Float32Array(CLIP_FRAMES * 45) }))
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone === 0 ? -1 : 0, x: 0, y: 0, z: 0 }))

/** Two computer sides of one pig, the first in the lake facing the shore, its
 * brain answering `orders` in turn and then watching: on the step it is asked,
 * or, `far`, down a pipe whose answer lands before the next step — the app's
 * shape (lib/game/brainPort.ts, `remoteBrain`). */
const battle = (orders: Order[], far = false): { game: Game; asked: AiFacts[]; steps: (count: number) => void } => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: START.x, z: START.z, heading: Math.PI / 2, body: NO_BODY },
      { x: 9000, z: 9000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const asked: AiFacts[] = []
  let order: Order | null = null
  const near: BrainPort = {
    ask(facts) {
      asked.push(facts)
      order = orders.shift() ?? { kind: 'watch' }
    },
    answer() {
      if (order === null) return null
      const decision = { order, thought: null, lateDroppable: false, replan: null }
      order = null
      return decision
    },
    thinking: () => order !== null,
    drop() {
      order = null
    },
    reset() {
      order = null
    },
    close() {}
  }
  // The far end: the same script, its answer held until the step is over.
  let hear: ((message: BrainReply) => void) | null = null
  const post: BrainReply[] = []
  const brain = far
    ? remoteBrain(
        {
          post(message) {
            if (message.kind !== 'ask') return
            asked.push(message.facts)
            post.push({ kind: 'order', id: message.id, order: orders.shift() ?? { kind: 'watch' }, thought: null, lateDroppable: false, replan: null })
          },
          onMessage(take) {
            hear = take
          },
          close() {
            hear = null
          }
        },
        { kind: 'battle', map: 'SPEC', objects: [], seed: 0 },
        () => ({ gone: [], moved: [] })
      )
    : near
  const tile = (x: number): { type: number } => ({ type: tileType(x) })
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat, tile), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus: createBus(),
    onChanged: () => {},
    query: terrain(flat, tile),
    computer: () => true,
    brain
  })
  return {
    game,
    asked,
    steps(count) {
      for (let k = 0; k < count; k++) {
        engine.update(STEP_SECONDS)
        for (const reply of post.splice(0)) hear?.(reply)
      }
    }
  }
}

test('#1002 R1: the computer’s shore order walks its acting pig out mid-turn, the turn its own throughout', { tag: '@nodata' }, () => {
  const one = battle([{ kind: 'shore' }])
  const pig = one.game.currentPig
  const query = lake()
  expect(inWater(query, pig.position.x, pig.position.z, pig.position.y)).toBe(true)
  // Four seconds of the battle: the mull, the order, the swim.
  one.steps(240)
  // exe: ai/executor-arms.md § The arms, 0x446300; water/notes.md, 0x4732C4..0x473302
  // and terrain/boundary.md, state 2 — out on the first dry step past the edge.
  expect(pig.position.x).toBeGreaterThanOrEqual(EDGE)
  expect(pig.position.x).toBeLessThan(EDGE + 100)
  expect(inWater(query, pig.position.x, pig.position.z, pig.position.y)).toBe(false)
  // The turn is the same pig's: the call ends nothing (0x44630C answers 0).
  expect(one.game.handovers).toBe(0)
  expect(one.game.currentPig).toBe(pig)
  expect(isDead(pig)).toBe(false)
  // …and the brain is asked on through it and after.
  expect(one.asked.length).toBeGreaterThan(1)
})

test('#574: the computer’s fire in the water walks its acting pig out mid-turn, then hands the shot back to aim again', { tag: '@nodata' }, () => {
  // A rifle's shot given while the pig swims, its bearing behind it.
  const one = battle([
    {
      kind: 'shoot',
      aim: { bearing: 0, pitch: 0, charge: 0xfff, skill: SKILL.RIFLE, aimed: false, mount: null },
      wait: true,
      target: null,
      coin: null
    }
  ])
  const pig = one.game.currentPig
  const query = lake()
  expect(inWater(query, pig.position.x, pig.position.z, pig.position.y)).toBe(true)
  one.steps(240)
  // exe: ai/fire.md § 1, 0x448ACC — the fire's first step in a swimming clip
  // is Pig::MakeForShore on the controller's pig: water/notes.md,
  // 0x4732C4..0x473302, and terrain/boundary.md, state 2 — out on the first
  // dry step past the edge, the turn the same pig's.
  expect(pig.position.x).toBeGreaterThanOrEqual(EDGE)
  expect(pig.position.x).toBeLessThan(EDGE + 100)
  expect(inWater(query, pig.position.x, pig.position.z, pig.position.y)).toBe(false)
  expect(one.game.handovers).toBe(0)
  expect(one.game.currentPig).toBe(pig)
  expect(isDead(pig)).toBe(false)
  // Nothing else asked while it swam: no weapon taken (0x448AC1 → 0x448EB6).
  expect(pig.holding).toBeNull()
  // The first frame out: [ai+0x111] cleared and 0 (0x448AE4..0x448AFF), the
  // shot handed back to the arm, which aims again.
  expect(one.asked[1]?.previous).toBe('reaim')
})

test('#574: a brain down a pipe is asked on how the swim ended too, as the brain in the tick is', { tag: '@nodata' }, () => {
  // lib/game/brainPort.ts — the far brain is the near one cut in half: ASK,
  // and pick the ANSWER up on a later step; the app uses it. The order the
  // far brain answers is taken before anything more is asked, so the next ask
  // carries how THAT order ended — here the fire's first frame out of the
  // water (ai/fire.md § 1, 0x448AE4..0x448AFF), which hands the shot back to
  // the arm to aim again.
  const one = battle(
    [
      {
        kind: 'shoot',
        aim: { bearing: 0, pitch: 0, charge: 0xfff, skill: SKILL.RIFLE, aimed: false, mount: null },
        wait: true,
        target: null,
        coin: null
      }
    ],
    true
  )
  const pig = one.game.currentPig
  one.steps(240)
  expect(pig.position.x).toBeGreaterThanOrEqual(EDGE)
  expect(one.asked[1]?.previous).toBe('reaim')
})

/**
 * **The brain itself on the lake**: a COMMANDO, whose class swims, with grenades
 * and the other side's pig in the open on the dry side, so its shot's first
 * step is the swim (0x448ACC). Every decision's rung, with whether the pig was
 * on its way home, and the draws of the brain's stream.
 */
const commando = (): {
  foe: Pig
  step: () => void
  told: { rung: string; home: boolean }[]
  draws: () => number
  home: () => boolean
} => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['one'] },
      { name: 'B', pigNames: ['two'] }
    ],
    spawns: [
      { x: START.x, z: START.z, heading: Math.PI / 2, body: NO_BODY, pigClass: 14 },
      { x: START.x + 5000, z: START.z, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const pig = game.currentPig
  pig.carrying.splice(0, pig.carrying.length, { skill: SKILL.GRENADE, amount: 9 })
  let draws = 0
  const tile = (x: number): { type: number } => ({ type: tileType(x) })
  const query = terrain(flat, tile)
  const bus = createBus()
  const told: { rung: string; home: boolean }[] = []
  const engine: ReturnType<typeof createEngine> = createEngine({
    world: { game, blocks: terrainBlocks(flat, tile), terrainArt: [], objects: [], clips: STILL, skeleton: SKELETON, map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query,
    computer: () => true,
    brain: localBrain(
      createGruntBrain(),
      { query, obstacles: new ObstacleField([]), water: createWaterMemo(), objects: [] },
      () => {
        draws++
        return 0.5
      },
      stillClock
    )
  })
  const home = (): boolean => engine.walkHome.walking(pig)
  bus.on((event) => {
    if (event.kind === 'aiDecided') told.push({ rung: event.thought === null ? '?' : event.thought.rung, home: home() })
  })
  return { foe: game.players[1].pigs[0], step: () => engine.update(STEP_SECONDS), told, draws: () => draws, home }
}

test('#1012 R1: a target that moves while the fire’s pig swims for the shore is one re-plan, once it is out', { tag: '@nodata' }, () => {
  const one = commando()
  for (let k = 0; k < 400 && !one.home(); k++) one.step()
  expect(one.home(), 'sent for the shore').toBe(true)
  const asked = one.told.length
  const draws = one.draws()
  let swum = 0
  let drawsAtShore = draws
  while (one.home() && swum < 600) {
    one.foe.position.x += 1
    one.step()
    if (one.home()) drawsAtShore = one.draws()
    swum++
  }
  expect(swum, 'steps of the swim').toBeGreaterThan(30)
  // exe: 0x44153D..0x441554 — in state 2 the turn step leaves before the
  // executor: nothing is thought and nothing drawn.
  expect(one.told.slice(asked).filter((told) => told.home)).toEqual([])
  expect(drawsAtShore).toBe(draws)
  for (let k = 0; k < 30; k++) one.step()
  // exe: 0x444134..0x44423C — out of it, the first call finds the target off
  // the words, once: it stands still now. The arm runs on the next.
  const after = one.told.slice(asked).map((told) => told.rung)
  expect(after).toEqual(['replan', 'shoot'])
})
