// PHASE 002 (domain) — WHEN the per-turn pass runs (#1393): the tent, the
// poison and the disguise on the frame after START OF TURN ends, not at the
// handover. A whole headless engine on flat ground; no installation.
//
// `turns/top-of-turn-pass.md` § The five calls in the disasm repo: in the
// ordinary game the mode machine's new-turn block runs it (0x48FE8C), and the
// block waits for the mode to leave 4, START OF TURN (0x48FD3E..0x48FD5D). What
// the pass does is `unit/tents.spec.ts`, `unit/poison.spec.ts` and
// `unit/hide.spec.ts`; a lost turn's pass is `unit/poisonDeathTurn.spec.ts` and
// `unit/lostTurnCorpse.spec.ts`.

import { test, expect } from '@playwright/test'

import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game, TURN_START_FLOOR_SECONDS, TURN_START_SECONDS } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { createLocomotion } from '../src/lib/game/locomotion'
import { STILL_STICK } from '../src/lib/game/stick'
import type { MapObject } from '../src/lib/formats/pog'
import { terrain, terrainBlocks } from './fixture'

/** The pass's poison, 0x500 in 128ths (exe: weapons/gas.md, 0x470413). */
const BITE = 10
/** A MEDIC tent's fifty points (exe: damage/notes.md, 0x47037C). */
const BOOST = 50
/** A SURGEON, 120 points at full health: room for the tent's fifty. */
const SURGEON = 13

const THEIR_X = -6144
const THEIR_Z = -4096

interface Field {
  game: Game
  engine: Engine
  heard: BattleEvent[]
  /** The pig the other side's turn falls on. */
  next: Pig
  step: () => void
}

interface Options {
  selectPig?: boolean
  /** The other side is the computer's. */
  computer?: boolean
}

/** Two pigs a side, the first of ours to play; the other side's first turn
 * falls on its second pig (docs/facts/turns.md, 0x499370), or, under SELECT PIG,
 * on its first (0x498FA0). That pig stands at a MEDIC tent. */
const field = ({ selectPig = false, computer = false }: Options = {}): Field => {
  const spot = (x: number, z: number) => ({ x, z, body: { footOffset: 160 }, pigClass: SURGEON })
  const away = spot(6144, 4096)
  const there = spot(THEIR_X, THEIR_Z)
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(0, 0), spot(1024, 0), ...(selectPig ? [there, away] : [away, there])],
    selectPig
  })
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const tent = {
    id: 90,
    name: 'M_TENT1',
    x: THEIR_X + 900,
    y: 256,
    z: THEIR_Z,
    yaw: 0,
    box: { x: 512, y: 512, z: 512 },
    fields: Array.from({ length: 32 }, (_, at) => (at === 12 ? 0xff : 0)),
    contents: null
  } as unknown as MapObject
  const clips = Array.from({ length: 128 }, () => ({ frameCount: 40, rotations: new Float32Array(40 * 15 * 3) }))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [tent], clips, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer: (side) => computer && side === 1
  })
  const theirs = game.players[1].pigs
  return { game, engine, heard, next: theirs[selectPig ? 0 : 1], step: () => engine.update(STEP_SECONDS) }
}

/** Step until `done`, or a failure after thirty seconds of battle. */
const until = (on: Field, what: string, done: () => boolean): void => {
  for (let at = 0; at < 30 / STEP_SECONDS; at++) {
    if (done()) return
    on.step()
  }
  throw new Error(`never came: ${what}`)
}

/** Our opening turn run out on its clock, and stepped to the other side's card. */
const toTheirCard = (on: Field): void => {
  on.step()
  on.game.cutTurnStart()
  on.step()
  on.heard.length = 0
  on.game.hurryTurn(STEP_SECONDS / 2)
  until(on, "the other side's card", () => on.game.currentPlayer === on.game.players[1])
  expect(on.game.currentPig).toBe(on.next)
  expect(on.game.starting, 'START OF TURN stands').toBe(true)
}

const said = (on: Field, kind: BattleEvent['kind']): number => on.heard.filter((event) => event.kind === kind).length

/** What each thing the pass does looks like before it has run and after. */
const DUE = [
  {
    what: "the poison's ten",
    owe: (on: Field) => on.engine.poison.afflict(on.next),
    kind: 'damaged',
    // exe: 0x470413 — `TakeDamage(0x500, 3)`.
    health: -BITE
  },
  {
    what: "a tent's healing",
    owe: (on: Field) => {
      on.next.health = 20
      const [tent] = on.engine.indoors.all()
      on.engine.indoors.seat(on.next, tent, createLocomotion(on.engine.query, THEIR_X, THEIR_Z, 0))
      expect(on.engine.indoors.inside(on.next)).toBe(tent)
    },
    kind: 'healed',
    // exe: 0x4703BD → 0x470384 — fifty at the most.
    health: BOOST
  },
  {
    what: 'the disguise dropped',
    owe: (on: Field) => expect(on.engine.hides.concealNow(on.next)).toBe(true),
    kind: 'revealed',
    health: 0
  }
] as const

for (const { what, owe, kind, health } of DUE) {
  test(`R1 ${what}: nothing of it while START OF TURN stands, and all of it on the first frame after a key ends it`, { tag: '@nodata' }, () => {
    const on = field()
    owe(on)
    const before = on.next.health
    const disguised = on.next.hidden
    toTheirCard(on)
    // exe: turns/top-of-turn-pass.md § The five calls, 0x48FD51..0x48FD54 — in
    // mode 4 the new-turn block is passed over, so nothing is due yet.
    for (let at = 0; at <= TURN_START_FLOOR_SECONDS / STEP_SECONDS; at++) {
      expect(on.next.health).toBe(before)
      expect(on.next.hidden).toBe(disguised)
      on.step()
    }
    expect(said(on, kind), 'under the card').toBe(0)
    expect(on.game.beginTurn(), 'the key is taken').toBe(true)
    on.step()
    // exe: 0x48FE8C — the block's own frame, the one after mode 4 is left.
    expect(on.next.health).toBe(before + health)
    expect(on.next.hidden).toBe(false)
    expect(said(on, kind)).toBe(1)
    // exe: 0x48FE16 — `[game+0x4F8]` is put down there: once a turn.
    for (let at = 0; at < 1 / STEP_SECONDS; at++) on.step()
    expect(said(on, kind)).toBe(1)
  })
}

test('UNCHANGED the tent pays before the poison bites, and cures it: a poisoned pig healed there pays no ten', { tag: '@nodata' }, () => {
  const on = field()
  DUE[1].owe(on)
  on.engine.poison.afflict(on.next)
  const before = on.next.health
  toTheirCard(on)
  while (!on.game.startingSettled) on.step()
  expect(on.game.beginTurn()).toBe(true)
  on.step()
  // exe: 0x4703BD before 0x47040A, and the heal's tail puts the status word to
  // zero (0x4680A6), which is what 0x47040A tests.
  expect(on.next.health).toBe(before + BOOST)
  expect(on.engine.poison.poisoned(on.next)).toBe(false)
})

for (const { how, computer } of [
  { how: 'on its own', computer: false },
  { how: 'by the computer', computer: true }
]) {
  test(`R1 START OF TURN ended ${how}: the pass comes the frame after`, { tag: '@nodata' }, () => {
    const on = field({ computer })
    on.engine.poison.afflict(on.next)
    const before = on.next.health
    toTheirCard(on)
    let waited = 0
    while (on.game.starting && waited <= TURN_START_SECONDS + 1) {
      on.step()
      waited += STEP_SECONDS
    }
    expect(on.game.starting, 'the card is over').toBe(false)
    // exe: 0x491366 writes mode 6 at the end of one frame, 0x48FE8C runs at the
    // start of the next.
    expect(on.next.health, 'the frame the card ended on').toBe(before)
    on.step()
    expect(on.next.health, 'the frame after').toBe(before - BITE)
  })
}

test('R1 a pig on more than ten points and less than eleven has its card, and the poison kills it when that ends', { tag: '@nodata' }, () => {
  const on = field()
  on.engine.poison.afflict(on.next)
  // exe: turns/poison-death-turn-start.md § 0x501..0x57F — 0x540, ten and a half,
  // is over the handover's 0x500 (0x48F8FB) and dies of the ten (0x467D15).
  on.next.health = 0x540 / 128
  toTheirCard(on)
  while (!on.game.startingSettled) on.step()
  expect(isDead(on.next), 'alive under its card').toBe(false)
  expect(on.game.beginTurn()).toBe(true)
  on.step()
  expect(isDead(on.next)).toBe(true)
  // exe: 0x48FEA1..0x48FEA9 — the block asks for the turn's end in the same
  // frame: mode 13, with nobody driven in between.
  expect(on.engine.battle.view().walkAway, 'mode 13').not.toBeNull()
  // exe: turns/poison-death-turn-start.md, steps 6 and 7 — its dying is played
  // out at the turn's end, and then the next side plays.
  until(on, 'our turn again', () => said(on, 'turnBegan') > 1)
  expect(on.game.currentPlayer).toBe(on.game.players[0])
  expect(on.next.gone).toBe(true)
  expect(said(on, 'turnMissed')).toBe(0)
})

test("UNCHANGED the battle's first turn has no pass", { tag: '@nodata' }, () => {
  const on = field()
  const first = on.game.currentPig
  on.engine.poison.afflict(first)
  const before = first.health
  on.step()
  on.game.cutTurnStart()
  for (let at = 0; at < 1 / STEP_SECONDS; at++) on.step()
  // exe: turns/top-of-turn-pass.md § The gate, 0x4703A8 — no handover yet.
  expect(on.game.currentPig).toBe(first)
  expect(first.health).toBe(before)
})

test('UNCHANGED under SELECT PIG the pass waits for the pick', { tag: '@nodata' }, () => {
  const on = field({ selectPig: true })
  on.engine.poison.afflict(on.next)
  const before = on.next.health
  // Our own side picks and plays its turn out first.
  toTheirCard(on)
  on.game.cutTurnStart()
  for (let at = 0; at < 1 / STEP_SECONDS; at++) on.step()
  // exe: 0x48FE61 — the new-turn block goes to mode 5 and past the call.
  expect(on.engine.battle.situation().selecting).toBe(true)
  expect(on.next.health).toBe(before)
  on.engine.battle.selectPass({ look: false, before: false, after: false, walkKeys: false, stick: STILL_STICK, fire: true })
  on.step()
  // exe: 0x4927FD — the pick runs it.
  expect(on.engine.battle.situation().selecting).toBe(false)
  expect(on.next.health).toBe(before - BITE)
})
