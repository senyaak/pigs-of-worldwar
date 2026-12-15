// PHASE 002 (domain) — a pig the poison kills as its turn comes round: no card,
// the turn walks away (#1230). A whole headless engine on flat ground; no
// installation.
//
// `turns/lost-turn-corpse.md` in the disasm repo, way 1: `Game::NextTurn` writes
// mode 3 (0x48F916) and THEN runs the top-of-turn pass (0x48F91F); a pig its
// poison kills calls `Game::EndTurn` (0x467D4F), whose mode 13 (0x4944DA)
// stands, so the card of mode 3 is never drawn. In way 2 mode 3 is written
// after the pass (0x48F95B) and the card is. The same wiring on a real map is
// e2e/002/freeze.spec.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { isDead } from '../src/lib/game/health'
import { MISSED_TURN_SECONDS } from '../src/lib/game/missedTurn'
import { terrain, terrainBlocks } from './fixture'

/** The pass's poison, 0x500 in 128ths (exe: turns/lost-turn-corpse.md § The
 * lost turn, 0x470413). */
const BITE = 10

interface Field {
  game: Game
  engine: Engine
  heard: BattleEvent[]
  /** The side that plays next, and its pig whose slot comes up. */
  theirs: Pig[]
  next: Pig
  step: () => void
}

/** Two pigs a side, the first of ours to play; the other side's first turn
 * falls on its second pig (docs/facts/turns.md, 0x499370). */
const field = (): Field => {
  const spot = (x: number, z: number) => ({ x, z, body: NO_BODY })
  const game = new Game({
    players: [
      { name: 'OURS', pigNames: ['ABLE', 'BAKER'] },
      { name: 'THEIRS', pigNames: ['CHARLIE', 'DOG'] }
    ],
    spawns: [spot(0, 0), spot(1024, 0), spot(-6144, -4096), spot(6144, 4096)]
  })
  game.cutTurnStart()
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const flat = (): number => 0
  const clips = Array.from({ length: 128 }, () => ({ frameCount: 40, rotations: new Float32Array(40 * 15 * 3) }))
  const engine = createEngine({
    world: { game, blocks: terrainBlocks(flat), terrainArt: [], objects: [], clips, skeleton: [], map: 'SPEC', parachutes: false },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const theirs = game.players[1].pigs
  return { game, engine, heard, theirs, next: theirs[1], step: () => engine.update(STEP_SECONDS) }
}

/** Step until `done`, or a failure after twenty seconds of battle; the seconds
 * it took. */
const until = (on: Field, what: string, done: () => boolean): number => {
  for (let at = 0; at < 20 / STEP_SECONDS; at++) {
    if (done()) return at * STEP_SECONDS
    on.step()
  }
  throw new Error(`never came: ${what}`)
}

/** Our turn run out on its clock, and stepped to the handover; `heard` starts
 * after our own turn's beginning. */
const toTheirTurn = (on: Field): void => {
  on.step()
  on.heard.length = 0
  while (on.game.timeLeft > STEP_SECONDS) on.game.tick(STEP_SECONDS)
  until(on, 'the other side\'s turn', () => on.game.currentPlayer === on.game.players[1])
  expect(on.game.currentPig).toBe(on.next)
}

const said = (on: Field, kind: BattleEvent['kind']): number => on.heard.filter((event) => event.kind === kind).length

for (const { how, frozen } of [
  { how: 'poisoned on ten points', frozen: false },
  { how: 'frozen and poisoned on ten points', frozen: true }
]) {
  test(`R1 ${how}, the rest of its side able: it dies with no card, and the turn walks away`, { tag: '@nodata' }, () => {
    const on = field()
    on.engine.poison.afflict(on.next)
    if (frozen) on.engine.freeze.afflict(on.next)
    on.next.health = BITE
    toTheirTurn(on)
    // exe: turns/lost-turn-corpse.md § The lost turn, 0x470413..0x47041E,
    // 0x467D15..0x467D8C — at 0x57F or under the pass's poison kills at once.
    expect(isDead(on.next)).toBe(true)
    // exe: 0x467D4F, 0x4944B6..0x4944DA — its death is the turn's end: mode 13
    // over the mode 3 written before the pass (0x48F916), so no card of mode 3…
    expect(on.engine.battle.view().missing, 'no MISSES A TURN').toBe(false)
    expect(on.engine.battle.situation().missing).toBe(false)
    expect(on.engine.battle.view().walkAway, 'mode 13').not.toBeNull()
    // …and no other: a card is drawn for modes 0 to 8 only
    // (turns/poison-death-turn-start.md, 0x45B950).
    expect(on.game.starting, 'no GET READY').toBe(false)

    // exe: turns/aftermath.md, 0x4952BC — mode 13 waits fifteen quiet frames,
    // and its pass marks the corpse, which dies then (0x49778A): not after the
    // card's 498 hundredths (0x491093).
    const waited = until(on, 'its dying', () => said(on, 'dying') > 0)
    expect(waited).toBeGreaterThanOrEqual(14 * FRAME_SECONDS)
    expect(waited).toBeLessThan(MISSED_TURN_SECONDS / 2)
    expect(on.engine.battle.view().missing).toBe(false)
    expect(on.game.starting).toBe(false)

    // exe: 0x4978B1 — the pass finds nobody more and hands over: our turn, the
    // body gone, and neither a card nor a turn for the side in between.
    until(on, 'the next turn', () => said(on, 'turnBegan') > 0)
    expect(on.game.currentPlayer).toBe(on.game.players[0])
    expect(on.next.gone).toBe(true)
    expect(on.heard.filter((event) => event.kind === 'turnBegan')).toMatchObject([{ player: 0 }])
    expect(said(on, 'turnMissed')).toBe(0)
  })
}

test('UNCHANGED a frozen pig the poison does not kill: the card for its 498 hundredths', { tag: '@nodata' }, () => {
  const on = field()
  on.engine.freeze.afflict(on.next)
  on.engine.poison.afflict(on.next)
  on.next.health = BITE + 20
  toTheirTurn(on)
  expect(on.next.health).toBe(20)
  // exe: weapons/gas.md § FREEZE, 0x48F8E0, 0x491093 — nobody died, so mode 3
  // stands, for 498 hundredths.
  expect(on.engine.battle.view().missing).toBe(true)
  expect(on.engine.battle.view().walkAway).toBeNull()
  const waited = until(on, 'the next turn', () => said(on, 'turnBegan') > 0)
  expect(waited).toBeGreaterThan(MISSED_TURN_SECONDS - FRAME_SECONDS)
  expect(said(on, 'turnMissed')).toBe(1)
})

test('UNCHANGED way 2, nobody on the side able to act: the card over the death, and the corpse left lying', { tag: '@nodata' }, () => {
  const on = field()
  for (const pig of on.theirs) on.engine.freeze.afflict(pig)
  on.engine.poison.afflict(on.next)
  on.next.health = BITE
  toTheirTurn(on)
  // exe: turns/lost-turn-corpse.md § The lost turn, way 2 — the pass (0x48F946)
  // kills it, and mode 3 is written after (0x48F95B), over mode 13: the card.
  expect(isDead(on.next)).toBe(true)
  expect(on.engine.battle.view().missing).toBe(true)
  expect(on.engine.battle.view().walkAway).toBeNull()
  // exe: 0x491093, 0x4910A1 — 498 hundredths, then `NextTurn` with no pass: the
  // corpse is still lying when the next turn begins.
  const waited = until(on, 'the next turn', () => said(on, 'turnBegan') > 0)
  expect(waited).toBeGreaterThan(MISSED_TURN_SECONDS - FRAME_SECONDS)
  expect(said(on, 'dying')).toBe(0)
  expect(on.next.gone).toBe(false)
  expect(said(on, 'turnMissed')).toBe(1)
})
