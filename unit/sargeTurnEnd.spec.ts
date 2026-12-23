// PHASE 002 (domain) — THE SERGEANT'S END-OF-TURN REMARK KEPT QUIET: SPEECH
// switched off, or a line of his still playing. No installation.
//
// `turns/turn-end-arm.md` and `turns/sarge-multiplayer.md` § The end of a turn
// in the disasm repo: the head of 0x498310, one for a game of one player and of
// more, leaves on the SPEECH byte (0x498356) and on a line still playing
// (0x498393) before anything is counted, rolled or said. It answers 0 then, and
// the turn-end pass goes straight to the next turn (0x4978A3..0x4978B1).

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import type { BattleCore } from '../src/lib/game/battle/core'
import { beginSarge } from '../src/lib/game/battle/sargeBeat'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GIB_BELOW, hurtPig } from '../src/lib/game/health'
import { SARGE_LINES, SARGE_LOST, SARGE_WON, noTally, sargeFile } from '../src/lib/game/sergeant'
import { terrain, terrainBlocks } from './fixture'

const SPEC_CLIPS = Array.from({ length: 128 }, () => ({ frameCount: 25, rotations: new Float32Array(25 * 15 * 3) }))

/** Two pigs a side, or `extra` more on ours, far enough apart that nothing of one
 * reaches another. */
const twoSides = (players: number, extra: readonly string[] = []): Game =>
  new Game(
    {
      players: [
        { name: 'OURS', pigNames: ['ABLE', 'BAKER', ...extra], nation: 0 },
        { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'], nation: 1 }
      ],
      spawns: [
        { x: 0, z: 0 },
        { x: 1024, z: 0 },
        ...extra.map((_, n) => ({ x: -4096 * (n + 1), z: -4096 })),
        { x: 4096, z: 4096 },
        { x: 6144, z: 4096 }
      ].map((at) => ({ ...at, y: 0, heading: 0, body: NO_BODY }))
    },
    players
  )

const files = (heard: readonly BattleEvent[]): string[] =>
  heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))

/** A turn that has earned one of his remarks, asked for it directly. */
interface Earned {
  core: BattleCore
  heard: BattleEvent[]
  /** How many times the battle's stream was drawn. */
  draws: () => number
}

enum Remark {
  Praise,
  Commiseration
}

/** The acting side ahead with a kill, or behind with a pig lost, on the
 * computer's turn when `machine` says so. */
const earned = (players: number, remark: Remark, machine: () => boolean = () => false): Earned => {
  const game = twoSides(players)
  const [ours, theirs] = game.players
  for (const pig of (remark === Remark.Praise ? theirs : ours).pigs) pig.health = 10
  const heard: BattleEvent[] = []
  let drawn = 0
  const computer = (): boolean => false
  const core = {
    game,
    anim: createAnim(SPEC_CLIPS),
    emit: (event: BattleEvent) => heard.push(event),
    computer,
    computerTurn: machine,
    everyone: () => game.players.flatMap((player) => player.pigs),
    training: false,
    random: () => {
      drawn++
      return 0
    },
    state: createState(game, terrain(() => 0), computer)
  } as unknown as BattleCore
  if (remark === Remark.Praise) core.state.tally.found.foes = 1
  else core.state.tally.found.own = 1
  return { core, heard, draws: () => drawn }
}

/** That nothing at all came of the remark: no line, no pig reacting, no beat,
 * no roll of the stream, no step of the eight lines — and what the turn-end pass
 * counted cleared all the same (0x497885..0x49789D). */
const expectQuiet = ({ core, heard, draws }: Earned): void => {
  const acting = core.game.currentPig
  expect(beginSarge(core)).toBe(false)
  expect(files(heard)).toEqual([])
  expect(core.state.sarge).toBe(null)
  expect(core.anim.wornBy(acting).index).toBe(null)
  expect(draws()).toBe(0)
  expect(core.state.sargeLines.size).toBe(0)
  expect(core.state.tally).toEqual(noTally())
}

test('R1: with SPEECH off the remark is not said, and none of its lines is used up', { tag: '@nodata' }, () => {
  for (const [remark, section] of [
    [Remark.Praise, SARGE_WON],
    [Remark.Commiseration, SARGE_LOST]
  ] as const) {
    const turn = earned(1, remark)
    // exe: turns/turn-end-arm.md, 0x498356 — the SPEECH byte
    // `[[0x51BBD4]+0x18]` at 0 answers 0, ahead of the arms and of the reaction
    // only an answer of 1 asks for (0x4978F5..0x49790B).
    turn.core.state.speechOn = false
    expectQuiet(turn)
    // exe: 0x498402, 0x498473 — the line's byte steps only after the call, so
    // the next remark earned is still the first of the eight.
    turn.core.state.speechOn = true
    if (remark === Remark.Praise) turn.core.state.tally.found.foes = 1
    else turn.core.state.tally.found.own = 1
    expect(beginSarge(turn.core)).toBe(true)
    expect(files(turn.heard)).toEqual([sargeFile(section, 1)])
  }
})

test('R2: while a line of his still plays the remark is not said', { tag: '@nodata' }, () => {
  for (const remark of [Remark.Praise, Remark.Commiseration]) {
    const turn = earned(1, remark)
    // exe: turns/turn-end-arm.md, 0x498393 — 0x43BB10 answering 3, one of his
    // lines still playing (speech/sarge-builder.md).
    turn.core.state.sargeSpeaking = true
    expectQuiet(turn)
  }
})

test('the same two gates stand over the arm of a game of two players', { tag: '@nodata' }, () => {
  // exe: turns/sarge-multiplayer.md § The end of a turn — 0x49835B and 0x498393
  // are above the split on the player count (0x4983AC).
  const off = earned(2, Remark.Praise)
  off.core.state.speechOn = false
  expectQuiet(off)
  const talking = earned(2, Remark.Praise)
  talking.core.state.sargeSpeaking = true
  expectQuiet(talking)
  // …and with neither, he praises the side in its own nation's file.
  const open = earned(2, Remark.Praise)
  expect(beginSarge(open.core)).toBe(true)
  expect(files(open.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
})

test('a computer\'s turn in a one-player game: silence, and the same line still to come', { tag: '@nodata' }, () => {
  for (const [remark, section] of [
    [Remark.Praise, SARGE_WON],
    [Remark.Commiseration, SARGE_LOST]
  ] as const) {
    // exe: turns/sarge-multiplayer.md § The end of a turn, 0x4983BA..0x4983C7 —
    // an acting side of a kind but 0 leaves before the tally is looked at
    // (0x4983D1) and before the line's byte steps (0x498402, 0x498473). The
    // one-player arm has no `rand` anywhere, so nothing is drawn either way.
    let machine = true
    const turn = earned(1, remark, () => machine)
    const again = (): void => {
      if (remark === Remark.Praise) turn.core.state.tally.found.foes = 1
      else turn.core.state.tally.found.own = 1
    }
    expectQuiet(turn)
    // …turn after turn of it, on the player's own turn he starts the eight.
    for (let n = 0; n < SARGE_LINES + 1; n++) {
      again()
      expectQuiet(turn)
    }
    machine = false
    again()
    expect(beginSarge(turn.core)).toBe(true)
    expect(files(turn.heard)).toEqual([sargeFile(section, 1)])
  }
})

test('a computer\'s turn in a game of two players is remarked on like any other', { tag: '@nodata' }, () => {
  // exe: 0x4984AA..0x4985FD — that arm has no kind test.
  const turn = earned(2, Remark.Praise, () => true)
  expect(beginSarge(turn.core)).toBe(true)
  expect(files(turn.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
})

interface Played {
  game: Game
  engine: Engine
  heard: BattleEvent[]
  /** Whether his beat had the frame in any step so far. */
  held: () => boolean
  until: (what: string, done: () => boolean) => void
}

/** A blow of `amount` on this pig, as any weapon deals one. */
const strike = (pig: Pig, amount: number, bus: BattleBus): void => {
  const outcome = hurtPig(pig, amount, false, bus.emit)
  bus.emit({ kind: 'damaged', at: { ...pig.position }, amount, pig: pig.id, blow: true })
  if (outcome === 'gibbed') bus.emit({ kind: 'killed', pig: pig.id, gibbed: true })
}

/** A whole headless battle on flat ground: ABLE's turn, the blows of `struck`,
 * the clock at its end. */
const playOut = (game: Game, struck: (bus: BattleBus) => void, seed?: number): Played => {
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: SPEC_CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    seed,
    onChanged: () => {},
    query: terrain(flat)
  })
  // The first turn is on, its new-turn block run (0x48FD3E), before anything dies.
  engine.update(STEP_SECONDS)
  struck(bus)
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  let held = false
  return {
    game,
    engine,
    heard,
    held: () => held,
    until: (what, done) => {
      for (let at = 0; at < 20 / STEP_SECONDS; at++) {
        if (done()) return
        engine.update(STEP_SECONDS)
        held = held || engine.battle.view().sergeant
      }
      throw new Error(`never came: ${what}`)
    }
  }
}

/** …with CHARLIE left with nothing by a blow. */
const killAndRunOut = (): Played => {
  const game = twoSides(1)
  const [charlie] = game.players[1].pigs
  return playOut(game, (bus) => strike(charlie, charlie.health, bus))
}

test('#919 R1: two of ours dead in a real battle of two players, one on land and one blown apart', { tag: '@nodata' }, () => {
  /** The files he says at the end of ABLE's turn over a run of battle seeds, when
   * BAKER and EASY are left with nothing, and EASY blown apart when `both`. */
  const remarks = (both: boolean): string[][] =>
    Array.from({ length: 12 }, (_, seed) => {
      const game = twoSides(2, ['EASY'])
      const [able, baker, easy] = game.players[0].pigs
      // Behind from the first: a side ahead may be praised as the turn starts
      // (0x498276), and that would be the turn's one remark (0x498325).
      for (const pig of [baker, easy]) pig.health = 5
      const turn = playOut(
        game,
        (bus) => {
          strike(baker, baker.health, bus)
          strike(easy, easy.health + (both ? 1 - GIB_BELOW : 0), bus)
        },
        seed + 1
      )
      turn.until('the next turn', () => game.currentPig !== able)
      expect(turn.heard.filter((event) => event.kind === 'killed').length, 'both died').toBe(2)
      return files(turn.heard).slice(0, 1)
    })
  // exe: turns/sarge-multiplayer.md § The end of a turn, 0x498571..0x498581 — an
  // own death found on land and one at a death site: whatever the stream holds.
  expect(remarks(true)).toEqual(Array.from({ length: 12 }, () => ['Speech/Sku1/Sarge/SGEN1505.wav']))
  // exe: 0x49858C — two found on land are only the one turn in four.
  const land = remarks(false)
  expect(land).toContainEqual([])
})

test('R1: with SPEECH off a turn that killed goes straight to the next one', { tag: '@nodata' }, () => {
  const quiet = killAndRunOut()
  const [able] = quiet.game.players[0].pigs
  quiet.engine.battle.setSpeechOn(false)
  quiet.until('the next turn', () => quiet.game.currentPig !== able)
  expect(quiet.heard.some((event) => event.kind === 'killed'), 'the kill was made').toBe(true)
  // exe: 0x4978A3..0x4978B1 — on a 0 the pass calls `NextTurn` itself, with no
  // mode 13 in between: his beat never has a frame.
  expect(quiet.held()).toBe(false)
  expect(files(quiet.heard)).toEqual([])

  // …and the switch is read as the turn ends, not remembered: off and on again
  // before it, he says his piece and the turn waits for him.
  const back = killAndRunOut()
  back.engine.battle.setSpeechOn(false)
  back.engine.update(STEP_SECONDS)
  back.engine.battle.setSpeechOn(true)
  back.until('the remark', () => files(back.heard).length > 0)
  expect(files(back.heard)).toEqual([sargeFile(SARGE_WON, 1)])
  expect(back.engine.battle.view().sergeant).toBe(true)
})

test('SPEECH off while he says it: the line cut ends the beat, and on again brings nothing back', { tag: '@nodata' }, () => {
  const turn = killAndRunOut()
  const [able] = turn.game.players[0].pigs
  const { battle } = turn.engine
  turn.until('the remark', () => battle.view().sergeant)
  battle.setSargeSpeaking(true)
  for (let at = 0; at < 1 / STEP_SECONDS; at++) turn.engine.update(STEP_SECONDS)
  expect(battle.view().sergeant, 'the turn waits for his line (0x4952EC..0x495303)').toBe(true)
  // exe: anim/pause-sound.md, 0x4923E1..0x492406 — the pause's SPEECH off cuts
  // the line in the air, and turning it on again does not start it anew.
  battle.setSpeechOn(false)
  battle.setSargeSpeaking(false)
  turn.engine.update(STEP_SECONDS)
  battle.setSpeechOn(true)
  // exe: 0x498325 — said once this turn, the next pass says nothing more.
  turn.until('the next turn', () => turn.game.currentPig !== able)
  expect(files(turn.heard)).toEqual([sargeFile(SARGE_WON, 1)])
})
