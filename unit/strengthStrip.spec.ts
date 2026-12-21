// PHASE 002 (domain) — THE BAR'S STRENGTH STRIP (#729): when the battle queues
// it, the health it reads, and what one drawn frame of it lays out; the death
// match's score lines. A whole headless engine on flat ground for the timing;
// no installation.
//
// `turns/strength-strip.md` (0x45EC50, 0x45EFB0, 0x45F700),
// `turns/sudden-death.md` § When it strikes (the latch `[game+0x420]`) and
// `damage/respawn.md` (0x467803) in the disasm repo. lib/game/strengthStrip.ts.

import { test, expect } from '@playwright/test'

import type { MapObject } from '../src/lib/formats/pog'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { kill } from '../src/lib/game/health'
import { TEAM_COLOURS } from '../src/lib/game/nations'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import {
  SCORE_LINES,
  STRIP_DWELL_SECONDS,
  STRIP_UNDER,
  STRIP_WIDTH,
  createRoundLatch,
  queueStrip,
  scoreLine,
  scoreRanks,
  stripFrame,
  stripShade
} from '../src/lib/game/strengthStrip'
import { terrain, terrainBlocks } from './fixture'

const GRUNT = 0

/** A player's spawn marker of side `side`: what `Map::Load` keeps as a
 * respawn point (0x4A5F4F..0x4A604D). */
const marker = (id: number, side: number, x: number, z: number): MapObject => {
  const fields = new Int16Array(31)
  fields[0] = x
  fields[2] = z
  fields[28] = 1
  return {
    name: 'GR_ME',
    id,
    type: GRUNT,
    x,
    y: 0,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 1,
    box: { x: 0, y: 0, z: 0 },
    flags: 1 << (8 + side),
    contents: null,
    fields
  } as unknown as MapObject
}

interface Rig {
  game: Game
  engine: Engine
  bus: BattleBus
  events: BattleEvent[]
}

/** `sides` players of two pigs each, our turn, the card cut. */
function rig(sides: number, scoreGame: ScoreGame | null = null): Rig {
  const names = ['A', 'B', 'C', 'D']
  const game = new Game(
    {
      players: names.slice(0, sides).map((name) => ({ name, pigNames: [`${name}1`, `${name}2`] })),
      spawns: Array.from({ length: sides * 2 }, (_, at) => ({ x: 1024 * at, z: 0, pigClass: GRUNT }))
    },
    sides,
    false,
    scoreGame
  )
  game.cutTurnStart()
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: names.slice(0, sides).map((_, side) => marker(side + 1, side, -6144 + 2048 * side, -6144)),
      clips: [],
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  engine.update(STEP_SECONDS)
  return { game, engine, bus, events }
}

/** Run the turn out and step through the beat at its end until the handover
 * has come. */
function handOver(on: Rig): void {
  const from = on.game.handovers
  on.game.cutTurnStart()
  on.game.hurryTurn(STEP_SECONDS / 2)
  for (let step = 0; step < 30 / STEP_SECONDS; step++) {
    on.engine.update(STEP_SECONDS)
    on.engine.battle.cutTurnBeat()
    if (on.game.handovers > from) return
  }
  throw new Error('the turn never handed over')
}

const count = (on: Rig, kind: BattleEvent['kind']): number => on.events.filter((event) => event.kind === kind).length

test('R1: the strip comes at the first turn after every side has had one, then at each round\'s first turn, never at the start', { tag: '@nodata' }, () => {
  const on = rig(3)
  // exe: 0x48F14F — the constructor sets the latch, so the battle's first
  // turn queues nothing.
  expect(count(on, 'strengthStrip')).toBe(0)
  const strips: number[] = []
  for (let handover = 1; handover <= 7; handover++) {
    handOver(on)
    strips.push(count(on, 'strengthStrip'))
  }
  // exe: 0x4965F9..0x496613 — the latch clears when the handover count divides
  // by the sides, 3 here; 0x497304..0x497324 — the turn's top sets it and
  // queues the strip: handovers 3 and 6.
  expect(strips).toEqual([0, 0, 1, 1, 1, 2, 2])
})

test('R1: every turn\'s start cuts the bar, the battle\'s first excepted', { tag: '@nodata' }, () => {
  const on = rig(2)
  expect(count(on, 'nextTurn')).toBe(0)
  handOver(on)
  handOver(on)
  // exe: 0x45F840 at 0x48F4F7 — every `Game::NextTurn` cuts the queue and sends
  // the message on show up; the first turn runs no `NextTurn`.
  expect(count(on, 'nextTurn')).toBe(2)
  // …and it comes before the strip it makes room for (0x48F4F7 before 0x48FBB9).
  const kinds = on.events.map((event) => event.kind).filter((kind) => kind === 'nextTurn' || kind === 'strengthStrip')
  expect(kinds).toEqual(['nextTurn', 'nextTurn', 'strengthStrip'])
})

test('R1: the training ground never queues it', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  // exe: 0x45EC50..0x45EC6B — `[0x5207A8]` set, the queuer returns at once.
  queueStrip(true, (event) => heard.push(event))
  expect(heard).toEqual([])
  queueStrip(false, (event) => heard.push(event))
  expect(heard).toEqual([{ kind: 'strengthStrip' }])
})

test('R1: the latch opens on a count that divides by the sides and shuts at the turn\'s top', { tag: '@nodata' }, () => {
  const latch = createRoundLatch()
  // exe: 0x48F14F — set by the constructor.
  expect(latch.turnStarted()).toBe(false)
  latch.handedOver(1, 2)
  expect(latch.turnStarted()).toBe(false)
  // exe: 0x496603..0x496613 — 2 divides by 2: cleared; 0x497310 sets it again.
  latch.handedOver(2, 2)
  expect(latch.turnStarted()).toBe(true)
  expect(latch.turnStarted()).toBe(false)
})

test('R2: a side\'s health is summed at the battle\'s start and each turn\'s top, a pig off the field left out', { tag: '@nodata' }, () => {
  const on = rig(2, { target: 5 })
  const [a1, a2] = on.game.players[0].pigs
  // exe: 0x496939 — summed as the battle starts (0x4991A0 over every side).
  expect(on.game.players[0].strength).toBe(a1.health + a2.health)
  const whole = on.game.players[1].strength
  const [b1, b2] = on.game.players[1].pigs
  b1.health -= 20
  // Not summed again until the next turn's top (0x48FC83).
  expect(on.game.players[1].strength).toBe(whole)
  handOver(on)
  expect(on.game.players[1].strength).toBe(whole - 20)
  // exe: 0x4991B9..0x4991CE — a pig in state 1, waiting to drop in, adds
  // nothing.
  on.game.standBy(b2)
  on.game.sumStrength()
  expect(on.game.players[1].strength).toBe(b1.health)
})

test('R5: in a death match the bar comes at every pig the respawn brings back', { tag: '@nodata' }, () => {
  const on = rig(2, { target: 5 })
  const [b1] = on.game.players[1].pigs as Pig[]
  kill(b1, on.bus.emit)
  on.engine.corpses.mark(b1)
  for (let step = 0; step < 20 / STEP_SECONDS && !on.game.waiting(b1); step++) on.engine.update(STEP_SECONDS)
  expect(on.game.waiting(b1)).toBe(true)
  // exe: 0x467803 — 0x45EC50 is the respawn's last call.
  expect(count(on, 'strengthStrip')).toBe(1)
})

test('R2: one slice per side in list order, each its share of 240, the last taking the rest, a pixel gap after each but the last', { tag: '@nodata' }, () => {
  const shown: number[] = []
  // exe: 0x45F009..0x45F017 — the copies start at −1 and take the health as
  // it is; 0x45F095..0x45F0A6 trunc(copy / total · 240) with 240.0 at
  // 0x4BC9A4; 0x45F087..0x45F093 the last takes the rest; 0x45F0BD..0x45F0D8
  // all but the last a pixel short.
  expect(stripFrame(shown, [100, 50, 60])).toEqual([
    { side: 0, x: 0, width: 113 },
    { side: 1, x: 114, width: 56 },
    { side: 2, x: 171, width: 69 }
  ])
  expect(shown).toEqual([100, 50, 60])
  expect(STRIP_WIDTH).toBe(0xf0)
})

test('R2: a side with no health has no slice; a last side with none leaves the rest empty', { tag: '@nodata' }, () => {
  // exe: 0x45F05D..0x45F060 — a copy of 0 is skipped, x unmoved.
  expect(stripFrame([], [0, 30, 90])).toEqual([
    { side: 1, x: 0, width: 59 },
    { side: 2, x: 60, width: 180 }
  ])
  // exe: 0x45F087 — the rest is the last side's; skipped, it stays empty.
  expect(stripFrame([], [50, 70, 0])).toEqual([
    { side: 0, x: 0, width: 99 },
    { side: 1, x: 100, width: 139 }
  ])
})

test('R3: after the first strip a side that lost health shrinks one point a frame; health gained never shows', { tag: '@nodata' }, () => {
  const shown: number[] = []
  stripFrame(shown, [100, 100])
  // exe: 0x45F0A8..0x45F0B3 — a copy above the health drops by one, after its
  // slice is laid out from the copy as it was (0x45F01E, the sum first).
  const first = stripFrame(shown, [97, 100])
  expect(first[0].width).toBe(119)
  expect(shown).toEqual([99, 100])
  stripFrame(shown, [97, 100])
  stripFrame(shown, [97, 100])
  expect(shown).toEqual([97, 100])
  stripFrame(shown, [97, 100])
  expect(shown).toEqual([97, 100])
  // Nothing raises a copy (`objects/field-refs.py 8FC`): a side healed or
  // respawned keeps its old share (the exe's defect, docs/facts/exe-fixes.md).
  stripFrame(shown, [97, 150])
  expect(shown).toEqual([97, 100])
  // A side once shown at 0 loses its slice for good.
  const gone: number[] = []
  stripFrame(gone, [0, 100])
  expect(stripFrame(gone, [80, 100]).map((slice) => slice.side)).toEqual([1])
})

test('R2: each slice in its side\'s colour, row 1 shaded 0x46 darker and row 2 to 0xFF807810', { tag: '@nodata' }, () => {
  // exe: 0x45F11C..0x45F143 — each channel less 0x46, packed by shifts with no
  // floor: British 0x46F046 → 00 AA 00; German white → B9 B9 B9.
  expect(stripShade(TEAM_COLOURS[0])).toEqual([0x00, 0xaa, 0x00])
  expect(stripShade(TEAM_COLOURS[3])).toEqual([0xb9, 0xb9, 0xb9])
  // Lard's green 0x20 − 0x46 is negative and fills red with its sign:
  // 0xFFFFDAB9, a pale peach (`turns/strength-strip.md` § The colour).
  expect(stripShade(TEAM_COLOURS[6])).toEqual([0xff, 0xda, 0xb9])
  // exe: 0x45F15F — row 2's second colour.
  expect(STRIP_UNDER).toEqual([0x80, 0x78, 0x10])
})

test('R4: the strip stays down 4 seconds', { tag: '@nodata' }, () => {
  // exe: 0x45EC95 — the dwell 400, hundredths of the battle clock
  // (0x45E776..0x45E783; `scale/frame-rate.md`).
  expect(STRIP_DWELL_SECONDS).toBe(400 / 100)
})

test('R5: the score lines run highest first, a tie to the side earlier in the list, 24 apart from (10, 10)', { tag: '@nodata' }, () => {
  // exe: 0x45F730..0x45F766 — selection by strictly greater.
  expect(scoreRanks([2, 5, 2, 7])).toEqual([2, 1, 3, 0])
  // exe: 0x45F7D9..0x45F7F3 — 0x431B30(10, 10 + 24 · rank).
  expect(SCORE_LINES).toEqual({ x: 10, top: 10, step: 24 })
  // exe: 0x4D01D4 — "%u : %d".
  expect(scoreLine('PORKERS', 3)).toBe('PORKERS : 3')
})
