// PHASE 002 (domain) — SELECT PIG in the battle: the turn opens in PIG
// SELECTION once its card is over, the side's keys move the cursor and take
// the pig, the clock takes it anyway, the machine takes it at once, and the
// frozen pig is passed over and thawed by the round
// (lib/game/battle/selection.ts, lib/game/freeze.ts).
//
// The source is `turns/notes.md` § The cursor and `weapons/gas.md` § What
// ends it in the disasm repo, with 0x48F7FC..0x48F95B, 0x48FE4B..0x48FE8C,
// 0x4913B1..0x49152D and 0x492660..0x492812 re-read whole. A headless engine
// plays the battle, as unit/clockTick.spec.ts drives one.

import { test, expect } from '@playwright/test'

import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import { kill } from '../src/lib/game/health'
import type { SelectionInput } from '../src/lib/game/selectPig'
import { STILL_STICK } from '../src/lib/game/stick'
import { terrain, terrainBlocks } from './fixture'

const QUIET: SelectionInput = {
  look: false,
  before: false,
  after: false,
  walkKeys: false,
  stick: STILL_STICK,
  fire: false
}

/** Seconds a turn has here: enough that the selection's own clock is what
 * runs out first. */
const TURN = 60

interface Scene {
  game: Game
  engine: Engine
  events: BattleEvent[]
  step: (count?: number) => void
  /** The side's input this pass, and the step that reads it. */
  press: (input: Partial<SelectionInput>) => void
  /** The turn ended by its clock and the next one's card cut. */
  handOver: () => void
  selecting: () => boolean
}

/** Sides A and B of three pigs each, the option as given, flat ground, the
 * opening's card cut. */
const scene = (selectPig: boolean, computer: (side: number) => boolean = () => false): Scene => {
  const game = new Game(
    {
      players: [
        { name: 'A', pigNames: ['a0', 'a1', 'a2'] },
        { name: 'B', pigNames: ['b0', 'b1', 'b2'] }
      ],
      spawns: [0, 1, 2, 3, 4, 5].map((at) => ({ x: (at % 3) * 1500, z: at < 3 ? 0 : 6000, heading: 0 })),
      turnSeconds: TURN,
      selectPig
    },
    2
  )
  const bus = createBus()
  const events: BattleEvent[] = []
  bus.on((event) => events.push(event))
  const flat = (): number => 0
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: Array.from({ length: 90 }, () => ({ frameCount: 28 })) as never,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat),
    computer
  })
  const step = (count = 1): void => {
    for (let at = 0; at < count; at++) engine.update(STEP_SECONDS)
  }
  // The opening's frame puts the first card up; the card is cut.
  step()
  game.cutTurnStart()
  step()
  return {
    game,
    engine,
    events,
    step,
    press(input) {
      engine.battle.selectPass({ ...QUIET, ...input })
      step()
    },
    handOver() {
      game.hurryTurn(STEP_SECONDS / 2)
      step()
      engine.battle.cutTurnBeat()
      game.cutTurnStart()
      step()
    },
    selecting: () => engine.battle.situation().selecting
  }
}

const picked = (one: Scene): BattleEvent[] => one.events.filter((event) => event.kind === 'pigPicked')

test('R1: under the option the turn opens in PIG SELECTION on the side\'s pig, once its card is over', { tag: '@nodata' }, () => {
  const one = scene(true)
  // exe: 0x490D05..0x490D0F — the first turn goes to mode 4 with
  // `[game+0x4F8]` up, and its end at 0x48FE4B..0x48FE61 writes mode 5 for
  // the option, with no pass (the ordinary game's 0x48FE8C).
  expect(one.selecting()).toBe(true)
  expect(one.game.currentPig.name).toBe('a0')
  expect(picked(one)).toEqual([])
  // …and not while the card is up: mode 4 comes first.
  const carded = scene(true)
  carded.handOver()
  expect(carded.game.currentPlayer.name).toBe('B')
  expect(carded.selecting()).toBe(true)
})

test('R1 (UNCHANGED): without the option there is no PIG SELECTION', { tag: '@nodata' }, () => {
  const one = scene(false)
  // exe: 0x48FE4B — `[game+0x321]` zero goes to mode 6, NORMAL.
  expect(one.selecting()).toBe(false)
  one.engine.battle.selectPass({ ...QUIET, fire: true })
  one.step()
  expect(picked(one)).toEqual([])
})

test('R1: ANGLE UP and ANGLE DOWN move the cursor over the living, and FIRE takes the pig', { tag: '@nodata' }, () => {
  const one = scene(true)
  kill(one.game.players[0].pigs[1], () => {})
  // exe: 0x4926D5..0x4926FE — a fresh ANGLE UP: `Team::NextPig` 0x499370
  // past the dead, then `SetCurrentPig`.
  one.press({ after: true })
  expect(one.game.currentPig.name).toBe('a2')
  expect(one.selecting()).toBe(true)
  // exe: 0x49268D..0x4926AF — a fresh ANGLE DOWN: `Team::PrevPig` 0x499300.
  one.press({ before: true })
  expect(one.game.currentPig.name).toBe('a0')
  one.press({ before: true })
  expect(one.game.currentPig.name).toBe('a2')
  // exe: 0x492684 — AIM held is the camera's alone.
  one.press({ look: true, fire: true })
  expect(one.selecting()).toBe(true)
  // exe: 0x49275E..0x49276E, then 0x4927B8 mode 6 and `React(7)` at 0x4927EF.
  one.press({ fire: true })
  expect(one.selecting()).toBe(false)
  expect(one.game.currentPig.name).toBe('a2')
  expect(picked(one)).toMatchObject([{ kind: 'pigPicked', pig: one.game.currentPig.id, player: 0, computer: false }])
})

test('R1: a press stands until a step reads it, however many input passes come before that step', { tag: '@nodata' }, () => {
  // exe: 0x49268D..0x4926AF, 0x4926D5..0x4926FE, 0x49275E..0x49276E — the
  // pad is read once a frame and a key down that frame and not the last
  // moves the cursor or takes the pig, so a press held across a frame always
  // counts. The remake's input passes come once a drawn frame, more often
  // than the steps (~140 against 60 a second, senyaak/pigs-of-worldwar#1392):
  // a pass with nothing fresh must not wipe the press before a step sees it.
  const one = scene(true)
  one.engine.battle.selectPass({ ...QUIET, after: true })
  one.engine.battle.selectPass({ ...QUIET })
  one.step()
  expect(one.game.currentPig.name).toBe('a1')
  one.engine.battle.selectPass({ ...QUIET, before: true })
  one.engine.battle.selectPass({ ...QUIET })
  one.step()
  expect(one.game.currentPig.name).toBe('a0')
  // …and a pass read is spent: the step after it moves nothing.
  one.step()
  expect(one.game.currentPig.name).toBe('a0')
  one.engine.battle.selectPass({ ...QUIET, fire: true })
  one.engine.battle.selectPass({ ...QUIET })
  one.step()
  expect(one.selecting()).toBe(false)
  expect(picked(one)).toMatchObject([{ pig: one.game.currentPig.id, player: 0 }])
})

test('R1: a walk key held, or the stick past 64, takes the pig as FIRE does', { tag: '@nodata' }, () => {
  // exe: 0x492741 `test dl, 0xF`.
  const walked = scene(true)
  walked.press({ walkKeys: true })
  expect(walked.selecting()).toBe(false)
  expect(picked(walked)).toHaveLength(1)
  // exe: 0x492746..0x49275C.
  const stuck = scene(true)
  stuck.press({ stick: [0, -0x41, 0, 0] })
  expect(stuck.selecting()).toBe(false)
  expect(picked(stuck)).toHaveLength(1)
})

test('R1: left alone, the cursor\'s pig is taken once the turn has run past 998 hundredths', { tag: '@nodata' }, () => {
  const one = scene(true)
  // exe: 0x4913F3 — `[game+0x4CC]`, the turn's elapsed time, `jg` the 998
  // of `[game+0x48C]`; the turn clock runs under mode 5
  // (turns/clock-hold.md), so this is the turn's own clock.
  // Half a step short of it after the next step, then half a step past.
  one.game.hurryTurn(TURN - 9.98 + 1.5 * STEP_SECONDS)
  one.step()
  expect(one.selecting()).toBe(true)
  expect(picked(one)).toEqual([])
  one.step()
  expect(one.selecting()).toBe(false)
  expect(picked(one)).toHaveLength(1)
})

test('R1: a computer side takes its pig at once', { tag: '@nodata' }, () => {
  const one = scene(true, (side) => side === 1)
  one.handOver()
  // exe: ai/walk/turn.md, 0x441640..0x441650 — with a plan the computer
  // answers FIRE in mode 5, and the input's fresh FIRE takes the cursor's
  // pig, the head of a side never seated (0x49662A..0x49664F).
  expect(one.game.currentPlayer.name).toBe('B')
  expect(one.selecting()).toBe(false)
  expect(picked(one)).toMatchObject([{ player: 1, computer: true }])
  expect(one.game.currentPig.name).toBe('b0')
})

test('R1: the side\'s next turn opens on the pig it picked last', { tag: '@nodata' }, () => {
  const one = scene(true)
  one.press({ after: true })
  one.press({ fire: true })
  expect(one.game.currentPig.name).toBe('a1')
  one.handOver()
  one.press({ fire: true })
  one.handOver()
  // exe: 0x48F870..0x48F8BB — the option's arm of `NextTurn` keeps the
  // cursor; only a pig that cannot act is left.
  expect(one.game.currentPlayer.name).toBe('A')
  expect(one.game.currentPig.name).toBe('a1')
  expect(one.selecting()).toBe(true)
})

test('R3: a frozen pig is passed over at the handover, cannot be taken, and the side plays its others', { tag: '@nodata' }, () => {
  const one = scene(true)
  one.press({ fire: true })
  one.handOver()
  const [a0, a1] = one.game.players[0].pigs
  one.engine.freeze.afflict(a0)
  one.press({ fire: true })
  one.handOver()
  // exe: 0x48F87B..0x48F8BB — `Pig::CanTakeTurn` false on the cursor's pig
  // moves it to the next that can act (0x499400); 0x48F86E skips the
  // missed-turn test, so the side plays.
  expect(one.game.currentPlayer.name).toBe('A')
  expect(one.game.currentPig).toBe(a1)
  expect(one.events.some((event) => event.kind === 'turnMissed')).toBe(false)
  // ANGLE DOWN may rest the cursor on it (0x499300)…
  one.press({ before: true })
  expect(one.game.currentPig).toBe(a0)
  // …but FIRE on it moves the cursor off before the pick (0x49277D..0x4927AD).
  one.press({ fire: true })
  expect(one.game.currentPig).toBe(a1)
  // exe: 0x4703C8..0x4703D0 — the pass of the picked pig skips the freeze
  // arm under the option, and the frozen one still carries the bit.
  expect(one.engine.freeze.frozen(a0)).toBe(true)
})

test('R3: the bit comes off one full round of the sides after the touch, over every pig', { tag: '@nodata' }, () => {
  const one = scene(true)
  const [a0] = one.game.players[0].pigs
  const [b0] = one.game.players[1].pigs
  // Touched on A's turn: stamped with the count then (0x477A0D..0x477A1A).
  const stamp = one.game.handovers
  one.engine.freeze.afflict(b0)
  one.press({ fire: true })
  // exe: 0x496DCA — the thaw at `[game+0x40C] >= [pig+0x3A8] + [game+0x344]`,
  // run at the handover ahead of the count's step (0x48F74C).
  one.handOver()
  expect(one.game.handovers).toBe(stamp + 1)
  expect(one.engine.freeze.frozen(b0)).toBe(true)
  expect(one.game.currentPig.name).toBe('b1')
  one.press({ fire: true })
  one.handOver()
  expect(one.engine.freeze.frozen(b0), 'the count reached stamp + 1, under the two sides').toBe(true)
  expect(one.game.currentPig).toBe(a0)
  one.press({ fire: true })
  one.handOver()
  expect(one.engine.freeze.frozen(b0), 'the count reached stamp + 2').toBe(false)
})
