// PHASE 002 (domain) — WHEN the counts behind the sergeant's end-of-turn remark
// are cleared (#919). A whole headless battle on flat ground; no installation.
//
// `turns/sarge-multiplayer.md` § The five counters in the disasm repo. What the
// turn-end pass counted goes as soon as the remark has been asked for
// (0x497885..0x49789D). The deaths at the death sites go in the new-turn block
// (0x48FDB0, 0x48FDB6), which runs the frame after START OF TURN and only for a
// turn that is played: a turn missed or lost lowers its flag at the handover
// (0x48F90A, 0x48F94B).

import { test, expect } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GIB_BELOW, hurtPig, isDead } from '../src/lib/game/health'
import { sargeFile } from '../src/lib/game/sergeant'
import { terrain, terrainBlocks } from './fixture'

const CLIPS = Array.from({ length: 128 }, () => ({ frameCount: 25, rotations: new Float32Array(25 * 15 * 3) }))

/** The seeds each case is played over: twelve, so a one in four cannot pass for a
 * certainty nor a certainty for a one in four. */
const SEEDS = Array.from({ length: 12 }, (_, n) => n + 1)

/** The poison's bite (exe: 0x470413, `TakeDamage(0x500, 3)`). */
const BITE = 10

interface Field {
  game: Game
  engine: Engine
  bus: BattleBus
  heard: BattleEvent[]
  ours: Pig[]
  theirs: Pig[]
  until: (what: string, done: () => boolean) => void
}

/** Three pigs a side, each side alone in its corner and every pig out of the
 * others' reach: ours British and first to play, theirs French, their first turn on
 * their second pig (docs/facts/turns.md, 0x499370). Every pig on 50 points. */
const field = (players: number, seed: number): Field => {
  const game = new Game(
    {
      players: [
        { name: 'OURS', pigNames: ['ABLE', 'BAKER', 'EASY'], nation: 0 },
        { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG', 'FOX'], nation: 1 }
      ],
      spawns: [-6144, 6144].flatMap((z) => [-6144, 0, 6144].map((x) => ({ x, y: 0, z, heading: 0, body: NO_BODY })))
    },
    players
  )
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips: CLIPS, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    seed,
    onChanged: () => {},
    query: terrain(flat)
  })
  const [ours, theirs] = game.players.map((player) => player.pigs)
  for (const pig of [...ours, ...theirs]) pig.health = 50
  engine.update(STEP_SECONDS)
  game.cutTurnStart()
  // The first turn is on: its block has run.
  engine.update(STEP_SECONDS)
  return {
    game,
    engine,
    bus,
    heard,
    ours,
    theirs,
    until: (what, done) => {
      for (let at = 0; at < 40 / STEP_SECONDS; at++) {
        if (done()) return
        engine.update(STEP_SECONDS)
      }
      throw new Error(`never came: ${what}`)
    }
  }
}

/** A blow that leaves the pig with nothing: the turn-end pass finds it on land. */
const fell = (on: Field, pig: Pig): void => {
  const amount = pig.health
  hurtPig(pig, amount, false, on.bus.emit)
  on.bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
}

/** A blow that takes it apart: a death site's (0x467CFE, 0x467D06). */
const blowApart = (on: Field, pig: Pig): void => {
  const amount = pig.health + 1 - GIB_BELOW
  expect(hurtPig(pig, amount, false, on.bus.emit)).toBe('gibbed')
  on.bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
  on.bus.emit({ kind: 'killed', pig: pig.id, gibbed: true })
}

/** The turn's clock at its end, and the battle stepped until the other side has
 * the turn. */
const handOverTo = (on: Field, side: number): void => {
  on.game.hurryTurn(STEP_SECONDS / 2)
  on.until(`side ${side}'s turn`, () => on.game.players.indexOf(on.game.currentPlayer) === side)
}

/** The turn's card cut, and a step of the turn itself. */
const play = (on: Field): void => {
  on.until('its card', () => on.game.starting)
  on.until('the card cut', () => {
    on.game.cutTurnStart()
    return !on.game.starting
  })
  on.engine.update(STEP_SECONDS)
}

const files = (on: Field): string[] =>
  on.heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))

test('#919 R1: a pig the poison kills as its turn comes is commiserated for certain with the turn before\'s death site', { tag: '@nodata' }, () => {
  const remarks = SEEDS.map((seed) => {
    const on = field(2, seed)
    const [, dog, fox] = on.theirs
    // Their side behind, and DOG on the poison's ten.
    dog.health = BITE
    fox.health = 5
    on.engine.poison.afflict(dog)
    const [, baker] = on.ours
    blowApart(on, baker)
    handOverTo(on, 1)
    // exe: 0x48F8F2..0x48F91F — on ten points or fewer the turn is missed: the flag
    // of the new-turn block goes down, and the pass kills the pig.
    expect(isDead(dog)).toBe(true)
    on.heard.length = 0
    on.until('our turn again', () => on.game.currentPlayer === on.game.players[0])
    return files(on).slice(0, 1)
  })
  // exe: 0x498571..0x498581 — `[0x537F18]` is still BAKER's, `[0x537F0C]` is DOG's:
  // no roll. Their file, line 5.
  expect(remarks).toEqual(SEEDS.map(() => ['Speech/Sku1/Sarge/SGEN1705.wav']))
})

test('#919 one player: the same poisoned pig\'s side is praised for the foe blown apart the turn before', { tag: '@nodata' }, () => {
  const on = field(1, 1)
  const [, dog, fox] = on.theirs
  dog.health = BITE
  on.engine.poison.afflict(dog)
  // Ours behind even so: 15 against CHARLIE's 50.
  for (const pig of on.ours) pig.health = 5
  // Told by the pig whose turn it is, FOX is a foe (0x467CFA..0x467D06), and the
  // count is not turned round when the turn passes.
  blowApart(on, fox)
  handOverTo(on, 1)
  expect(isDead(dog)).toBe(true)
  // exe: 0x4983CD — a kill from behind: our own turn ended in silence.
  expect(files(on)).toEqual([])
  on.until('our turn again', () => on.game.currentPlayer === on.game.players[0])
  // exe: 0x4983D1..0x4983E7 — their side ahead, `[0x537F14]` still 1: file 03.
  expect(files(on)).toEqual(['Speech/Sku1/Sarge/SGEN0301.wav'])
})

test('#919 a death under the card of a turn nobody could play is no part of the next one', { tag: '@nodata' }, () => {
  const remarks = SEEDS.map((seed) => {
    const on = field(2, seed)
    const [charlie] = on.theirs
    // Ours behind before their turn begins too: a side ahead may be praised as it
    // starts (0x498276), and that would be the turn's one remark (0x498325).
    for (const pig of on.ours) pig.health = 5
    for (const pig of on.theirs) on.engine.freeze.afflict(pig)
    handOverTo(on, 1)
    expect(on.engine.battle.view().missing, 'the side has lost its turn').toBe(true)
    blowApart(on, charlie)
    on.until('our turn', () => on.game.currentPlayer === on.game.players[0])
    play(on)
    // One of ours dead on land and none at a site.
    fell(on, on.ours[1])
    on.heard.length = 0
    handOverTo(on, 1)
    return files(on).slice(0, 1)
  })
  // exe: 0x48FDB6 — the played turn's block cleared `[0x537F18]`, so one turn in four
  // (0x49858C): over the seeds he is silent on some.
  expect(remarks).toContainEqual([])
})

/** What stands while the foe of the next test dies. */
enum Under {
  /** His own remark on the turn before. */
  Line,
  /** The next turn's card. */
  Card
}

for (const under of [Under.Line, Under.Card]) {
  test(`#919 a foe blown apart under ${under === Under.Line ? 'his line' : 'the card'} is not praised at the end of the next turn`, { tag: '@nodata' }, () => {
    for (const seed of SEEDS) {
      const on = field(2, seed)
      const [able, baker, easy] = on.ours
      able.health = 5
      if (under === Under.Line) {
        // Our side behind and dead both ways: he speaks, and CHARLIE goes meanwhile,
        // a foe of the side whose turn it still is.
        fell(on, baker)
        blowApart(on, easy)
        on.game.hurryTurn(STEP_SECONDS / 2)
        on.until('his line', () => on.engine.battle.view().sergeant)
        blowApart(on, on.theirs[0])
      } else {
        // EASY goes under their card.
        baker.health = 5
        handOverTo(on, 1)
        on.until('their card', () => on.game.starting)
        blowApart(on, easy)
      }
      on.until('their turn', () => on.game.currentPlayer === on.game.players[1])
      play(on)
      on.heard.length = 0
      handOverTo(on, 0)
      // exe: 0x48FDB0 — the block after the card cleared `[0x537F14]`, and with no foe
      // dead and none left hurt the side ahead hears nothing (0x4984C4..0x4984DD).
      // Only what comes before our own card is this turn's.
      const ours = on.heard.findIndex((event) => event.kind === 'turnBegan')
      const before = on.heard.slice(0, ours < 0 ? undefined : ours)
      expect(before.filter((event) => event.kind === 'sergeant'), `seed ${seed}`).toEqual([])
    }
  })
}
