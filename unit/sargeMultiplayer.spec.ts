// PHASE 002 (domain) — THE SERGEANT IN A GAME OF MORE THAN ONE PLAYER: the
// "hurry up" line as the clock runs down, and the praise and commiseration
// in each side's own nation's voice.
//
// `turns/sarge-multiplayer.md` in the disasm repo. The clock's line is the
// block 0x4915CF (normal mode) / 0x491745 (the skill menu); the nation's
// lines are 0x497F80's arm at 0x498276 and 0x498310's at 0x4984AA, each taken
// when `[0x5206F0]`, the player count, is more than one.

import { test, expect } from '@playwright/test'

import type { BattleCore } from '../src/lib/game/battle/core'
import { announceTurn } from '../src/lib/game/battle/handover'
import { listen } from '../src/lib/game/battle/listeners'
import { turnEndPass } from '../src/lib/game/battle/hurtWatch'
import { beginSarge } from '../src/lib/game/battle/sargeBeat'
import { clockLine } from '../src/lib/game/battle/sargeMultiplayer'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { DeathKind } from '../src/lib/game/corpses'
import { createBus } from '../src/lib/game/events'
import type { BattleBus, BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { Found } from '../src/lib/game/reaction'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { die } from '../src/lib/game/health'
import { skinOf } from '../src/lib/game/nations'
import {
  CLOCK_LINE_CLOSES,
  CLOCK_LINE_OPENS,
  CLOCK_LINE_TURN,
  SARGE_CLOCK,
  SARGE_NATION,
  freshClockLatch,
  freshNationLines,
  sargeClock,
  sargeNationAfterTurn,
  sargeNationAtTurnStart
} from '../src/lib/game/sargeMultiplayer'
import type { ClockField } from '../src/lib/game/sargeMultiplayer'
import { noTally, sargeFile } from '../src/lib/game/sergeant'
import type { TurnTally } from '../src/lib/game/sergeant'
import { terrain } from './fixture'

/** Two players, a 45-second turn, eight seconds left, nothing in the way. */
const field = (over: Partial<ClockField> = {}): ClockField => ({
  players: 2,
  training: false,
  length: 45,
  left: 8,
  menu: false,
  charging: false,
  held: false,
  speaking: false,
  ...over
})

const never = (): number => {
  throw new Error('normal mode draws no roll')
}

test('the clock line: between ten and six seconds left, once a turn', { tag: '@nodata' }, () => {
  // exe: turns/sarge-multiplayer.md, 0x491621 and 0x49162A — elapsed over
  // the length less 1000 hundredths and under the length less 600: both ends
  // OPEN, so ten seconds left and six are outside it.
  expect(CLOCK_LINE_OPENS).toBe(10)
  expect(CLOCK_LINE_CLOSES).toBe(6)
  expect(sargeClock(field({ left: 10 }), freshClockLatch(), never)).toBe(null)
  expect(sargeClock(field({ left: 6 }), freshClockLatch(), never)).toBe(null)
  expect(sargeClock(field({ left: 9.96 }), freshClockLatch(), never)).not.toBe(null)
  expect(sargeClock(field({ left: 6.04 }), freshClockLatch(), never)).not.toBe(null)

  // exe: 0x491634 — `[game+0x539]`, raised with the line (0x491692): once a
  // turn. The handover lowers it (`Game::NextTurn`, 0x48F75F).
  const latch = freshClockLatch()
  expect(sargeClock(field(), latch, never)).toEqual({ section: SARGE_CLOCK, line: 1 })
  expect(latch.said).toBe(true)
  expect(sargeClock(field({ left: 7 }), latch, never)).toBe(null)
  latch.said = false
  expect(sargeClock(field({ left: 7 }), latch, never)).toEqual({ section: SARGE_CLOCK, line: 2 })
})

test('the clock line: never with one player, nor on a short turn', { tag: '@nodata' }, () => {
  // exe: 0x4915E9 — `[0x5206F0]` > 1, more than one player.
  expect(sargeClock(field({ players: 1 }), freshClockLatch(), never)).toBe(null)
  // exe: 0x4915DC — not on the training ground.
  expect(sargeClock(field({ training: true }), freshClockLatch(), never)).toBe(null)
  // exe: 0x4915FC — a turn longer than 1500 hundredths.
  expect(CLOCK_LINE_TURN).toBe(15)
  expect(sargeClock(field({ length: 15, left: 8 }), freshClockLatch(), never)).toBe(null)
  expect(sargeClock(field({ length: 16, left: 8 }), freshClockLatch(), never)).not.toBe(null)
  // exe: 0x49160D — no charge in the gauge; 0x49163E — the clock not held;
  // 0x49165A — no line of his still playing.
  expect(sargeClock(field({ charging: true }), freshClockLatch(), never)).toBe(null)
  expect(sargeClock(field({ held: true }), freshClockLatch(), never)).toBe(null)
  expect(sargeClock(field({ speaking: true }), freshClockLatch(), never)).toBe(null)
  // …and nothing refused touches the turn's latch or the pool.
  const latch = freshClockLatch()
  sargeClock(field({ players: 1 }), latch, never)
  expect(latch).toEqual({ said: false, line: 1 })
})

test('the clock line with the skill menu up: one step in eight, rolled first', { tag: '@nodata' }, () => {
  // exe: 0x491753..0x491758 — `rand() & 7` nought, drawn right after the
  // training ground and ahead of every other gate.
  let draws = 0
  const roll = (value: number) => (): number => {
    draws++
    return value
  }
  expect(sargeClock(field({ menu: true }), freshClockLatch(), roll(1 / 8))).toBe(null)
  expect(sargeClock(field({ menu: true }), freshClockLatch(), roll(0))).toEqual({ section: SARGE_CLOCK, line: 1 })
  // The roll is spent even where a later gate refuses: one player here.
  draws = 0
  expect(sargeClock(field({ menu: true, players: 1 }), freshClockLatch(), roll(0))).toBe(null)
  expect(draws).toBe(1)
  // …and not on the training ground, which comes before it (0x491745).
  draws = 0
  sargeClock(field({ menu: true, training: true }), freshClockLatch(), roll(0))
  expect(draws).toBe(0)
})

test('the clock line goes through all sixteen of files 13 and 14, in order', { tag: '@nodata' }, () => {
  // exe: 0x48F430 — `[game+0x540]` seeded 1 by the game's constructor;
  // 0x491687 — stepped and back to 1 past 16.
  const latch = freshClockLatch()
  const files: string[] = []
  for (let turn = 0; turn < 17; turn++) {
    latch.said = false
    const said = sargeClock(field(), latch, never)
    if (said === null) throw new Error('the window is open')
    files.push(sargeFile(said.section, said.line))
  }
  // exe: 0x43B90D — a line past eight spills into the next section: lines
  // 1..8 are file 13, 9..16 file 14.
  expect(files[0]).toBe('Speech/Sku1/Sarge/SGEN1301.wav')
  expect(files[7]).toBe('Speech/Sku1/Sarge/SGEN1308.wav')
  expect(files[8]).toBe('Speech/Sku1/Sarge/SGEN1401.wav')
  expect(files[15]).toBe('Speech/Sku1/Sarge/SGEN1408.wav')
  expect(files[16]).toBe('Speech/Sku1/Sarge/SGEN1301.wav')
})

test('praise at the top of a turn: the side ahead, one turn in eight, its own file', { tag: '@nodata' }, () => {
  // exe: 0x4982A1 — section 14 + `[pig+0x1E4]`, the acting pig's SKIN
  // (army/skins.md, 0x466B4F): file 15 British … 21 Lard.
  expect(sargeFile(SARGE_NATION + skinOf(0), 1)).toBe('Speech/Sku1/Sarge/SGEN1501.wav')
  expect(sargeFile(SARGE_NATION + skinOf(2), 1)).toBe('Speech/Sku1/Sarge/SGEN1601.wav')
  expect(sargeFile(SARGE_NATION + skinOf(1), 1)).toBe('Speech/Sku1/Sarge/SGEN1701.wav')
  expect(sargeFile(SARGE_NATION + skinOf(6), 1)).toBe('Speech/Sku1/Sarge/SGEN2101.wav')
  const lines = freshNationLines()
  // exe: 0x498276 — only the side strictly AHEAD (v = 1); behind or level
  // draws no roll.
  expect(sargeNationAtTurnStart(-1, 0, lines, never)).toBe(null)
  expect(sargeNationAtTurnStart(2, 0, lines, never)).toBe(null)
  // exe: 0x498280 — `rand() & 7` nought.
  expect(sargeNationAtTurnStart(1, 0, lines, () => 1 / 8)).toBe(null)
  // exe: 0x498C97 — `[side+0x105]` seeded 1; 0x4982C6 — back to 1 past 4.
  const said = [1, 2, 3, 4, 5].map((_) => sargeNationAtTurnStart(1, 3, lines, () => 0))
  expect(said.map((line) => line?.line)).toEqual([1, 2, 3, 4, 1])
  expect(said[0]?.section).toBe(SARGE_NATION + 3)
})

/** A turn's counts: foes dead, found by the pass; the acting side's own dead at a
 * death site and found by the pass; foes left hurt. */
interface Counted {
  kills: number
  atSite: number
  found: number
  wounded: number
}

const tally = ({ kills = 0, atSite = 0, found = 0, wounded = 0 }: Partial<Counted> = {}): TurnTally => ({
  sites: { foes: 0, own: atSite },
  found: { foes: kills, own: found },
  wounded
})

test('the end of a turn: praise for the side ahead, for a kill or a wound', { tag: '@nodata' }, () => {
  const lines = freshNationLines()
  // exe: 0x4984C4 — a foe killed, `[0x537F14]` or `[0x537F08]`: praise, no roll.
  expect(sargeNationAfterTurn(tally({ kills: 1 }), 1, true, 0, lines, never)).toEqual({
    said: { section: SARGE_NATION, line: 1 },
    praise: true
  })
  // …at a death site as well as on land.
  expect(sargeNationAfterTurn({ ...noTally(), sites: { foes: 1, own: 0 } }, 1, true, 0, freshNationLines(), never)?.praise).toBe(true)
  // exe: 0x4984D6 — no kill and no foe left wounded: nothing, no roll.
  expect(sargeNationAfterTurn(tally(), 1, true, 0, lines, never)).toBe(null)
  // exe: 0x4984E3 — a foe left wounded under twenty points: one turn in four.
  expect(sargeNationAfterTurn(tally({ wounded: 1 }), 1, true, 0, lines, () => 1 / 4)).toBe(null)
  expect(sargeNationAfterTurn(tally({ wounded: 1 }), 1, true, 0, lines, () => 0)?.said.line).toBe(2)
  // exe: 0x4984AA — with no other side on the map, nothing at all.
  expect(sargeNationAfterTurn(tally({ kills: 1 }), 1, false, 0, lines, never)).toBe(null)
})

test('R1: commiseration for the side behind that lost pigs both ways, lines 5..8', { tag: '@nodata' }, () => {
  const lines = freshNationLines()
  // exe: 0x49855F..0x498581 — no foe died, and own pigs died at a death site
  // (`[0x537F18]`) AND found dying by the pass (`[0x537F0C]`): no roll.
  const lost = tally({ atSite: 1, found: 1 })
  // exe: 0x498CA4 — `[side+0x104]` seeded 5; 0x4985D7 — back to 5 past 8.
  const said = [1, 2, 3, 4, 5].map((_) => sargeNationAfterTurn(lost, -1, true, 4, lines, never))
  expect(said.map((remark) => remark?.said.line)).toEqual([5, 6, 7, 8, 5])
  expect(said[0]).toEqual({ said: { section: SARGE_NATION + 4, line: 5 }, praise: false })
  // …a foe left wounded does not stand in its way: the certain arm comes first.
  expect(sargeNationAfterTurn(tally({ atSite: 1, found: 1, wounded: 1 }), -1, true, 4, lines, never)).not.toBe(null)
  // exe: 0x498583, 0x49858C — either kind alone, however many, and nothing lost
  // at all are one turn in four, and only with NO foe left wounded.
  for (const short of [tally({ found: 1 }), tally({ found: 3 }), tally({ atSite: 1 }), tally({ atSite: 3 }), tally()]) {
    const own = freshNationLines()
    expect(sargeNationAfterTurn(short, -1, true, 4, own, () => 1 / 4)).toBe(null)
    expect(own, 'a refused roll takes no line').toEqual(freshNationLines())
    expect(sargeNationAfterTurn(short, -1, true, 4, own, () => 0)?.said.line).toBe(5)
    expect(sargeNationAfterTurn({ ...short, wounded: 1 }, -1, true, 4, own, never)).toBe(null)
  }
  // …a kill from behind is never the direct way: it falls to the roll.
  expect(sargeNationAfterTurn(tally({ kills: 1, atSite: 1, found: 1, wounded: 1 }), -1, true, 4, lines, never)).toBe(
    null
  )
  // exe: 0x498556 — level is neither.
  expect(sargeNationAfterTurn(tally({ kills: 1 }), 2, true, 4, lines, never)).toBe(null)
})

interface Bench {
  core: BattleCore
  heard: BattleEvent[]
  /** The battle's own bus, which its listeners hear (lib/game/battle/listeners.ts). */
  bus: BattleBus
  /** The turn-end pass, its walk stopping on this (lib/game/reaction.ts). */
  find: (found: Found) => void
  ours: Pig
  theirs: Pig[]
}

/** A battle for `players`: our two pigs, or one more than `mates` says, against
 * their two, side 0 British and side 1 French, our turn. `roll` is the battle's stream; `scoreGame` and
 * `scores` a death match's, by side; `waiting` their last pig off the field. */
const bench = (
  players: number,
  roll: () => number,
  scoreGame: ScoreGame | null = null,
  scores: number[] = [],
  waiting = false,
  mates = 1
): Bench => {
  const game = new Game(
    {
      players: [
        { name: 'ours', pigNames: ['a', ...Array.from({ length: mates }, (_, n) => `b${n}`)], nation: 0 },
        { name: 'theirs', pigNames: ['c', 'd'], nation: 1 }
      ],
      spawns: Array.from({ length: mates + 3 }, (_, n) => ({
        x: 600 * n,
        z: 0,
        y: 0,
        heading: 0,
        body: NO_BODY,
        offField: waiting && n === mates + 2 ? { arrives: 9 } : undefined
      }))
    },
    players,
    false,
    scoreGame
  )
  const [ours] = game.players[0].pigs
  const theirs = game.players[1].pigs
  const heard: BattleEvent[] = []
  const emit = (event: BattleEvent): void => {
    heard.push(event)
  }
  const computer = (): boolean => false
  const bus = createBus()
  const still = { running: () => false }
  let stop: Found | null = null
  const core = {
    game,
    bus,
    emit,
    computer,
    computerTurn: () => false,
    everyone: () => game.players.flatMap((player) => player.pigs),
    training: false,
    random: roll,
    state: createState(game, terrain(() => 0), computer),
    poison: { poisoned: () => false },
    indoors: { inside: () => null },
    anim: { playOnce: () => undefined, replay: () => undefined },
    // Normal play: nothing in its fuse and no gesture on.
    attack: { charging: () => false, firing: () => null, striking: () => false },
    swings: still,
    heals: still,
    pockets: still,
    hides: still,
    sacrifice: still,
    firstAid: still,
    shockwave: still,
    airStrike: still,
    ejects: { live: () => 0 },
    reaction: { settle: () => stop },
    corpses: { mark: () => undefined },
    scenery: { medalCommands: () => [], remaining: () => [] },
    scoreboard: { killed: () => undefined, hurt: () => undefined, score: (side: number) => scores[side] ?? 0 }
  } as unknown as BattleCore
  listen(core)
  const find = (found: Found): void => {
    stop = found
    turnEndPass(core)
  }
  return { core, heard, bus, find, ours, theirs }
}

const said = (heard: BattleEvent[]): string[] =>
  heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : []))

test('a game of two players praises by nation at the top of a turn, and no goad', { tag: '@nodata' }, () => {
  // Our side behind on health: the multiplayer arm says nothing for a side
  // behind (0x497FF6 → 0x498276). The one-player goad of the same battle, and
  // its silence in a game of two, are unit/sargeGoad.spec.ts.
  const behind = bench(2, () => 0)
  behind.ours.health = 10
  announceTurn(behind.core)
  expect(said(behind.heard)).toEqual([])

  // Ahead: British praise, file 15, line 1 — and that turn ends in silence,
  // `[game+0x538]` raised (0x4982D2, gate 0x498325).
  const ahead = bench(2, () => 0)
  for (const pig of ahead.theirs) pig.health = 10
  announceTurn(ahead.core)
  expect(said(ahead.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
  ahead.core.state.tally.found.foes = 1
  expect(beginSarge(ahead.core)).toBe(false)
  expect(said(ahead.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
})

test('a game of two players praises a kill at the end of a turn in its own file', { tag: '@nodata' }, () => {
  const { core, heard, theirs } = bench(2, () => 0.5)
  for (const pig of theirs) pig.health = 10
  core.state.tally.found.foes = 1
  // exe: 0x4984C4 → 0x498517 — section 14 + skin, line `[side+0x105]`.
  expect(beginSarge(core)).toBe(true)
  expect(said(heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
  // …and what the pass counted is cleared with it (0x49788B).
  expect(core.state.tally.found.foes).toBe(0)

  // exe: 0x497842..0x49784A — a foe the pass stops on alive, hurt and under twenty
  // points (lib/game/reaction.ts, unit/reaction.spec.ts): one turn in four from the
  // side ahead (0x4984D6..0x4984E8).
  const hurt = bench(2, () => 0)
  for (const pig of hurt.theirs) pig.health = 10
  hurt.find({ pig: hurt.theirs[0], dead: false })
  expect(hurt.core.state.tally.wounded).toBe(1)
  expect(beginSarge(hurt.core)).toBe(true)
  expect(hurt.core.state.tally.wounded, 'cleared with the question (0x49789D)').toBe(0)
  // …but not one of the acting side's own.
  const ownHurt = bench(2, never)
  for (const pig of ownHurt.theirs) pig.health = 10
  ownHurt.find({ pig: ownHurt.ours, dead: false })
  expect(ownHurt.core.state.tally.wounded).toBe(0)
  expect(beginSarge(ownHurt.core)).toBe(false)
})

test('the end-of-turn arm keeps quiet with SPEECH off, or no foe left on the map', { tag: '@nodata' }, () => {
  // exe: 0x49835B — the SPEECH byte, over the whole routine.
  const off = bench(2, never)
  for (const pig of off.theirs) pig.health = 10
  off.core.state.tally.found.foes = 1
  off.core.state.speechOn = false
  expect(beginSarge(off.core)).toBe(false)
  // exe: 0x498361, 0x4984AA — no other side with a pig not yet gone.
  const won = bench(2, never)
  for (const pig of won.theirs) {
    die(pig)
    pig.gone = true
  }
  won.core.state.tally.found.foes = 1
  expect(beginSarge(won.core)).toBe(false)
  // …while a foe whose death is still playing (not gone) keeps it open.
  const dying = bench(2, () => 0.5)
  for (const pig of dying.theirs) die(pig)
  dying.core.state.tally.found.foes = 1
  expect(beginSarge(dying.core)).toBe(true)
})

test('the clock line in battle: silent with SPEECH off, and the pool spent', { tag: '@nodata' }, () => {
  const { core, heard } = bench(2, never)
  core.game.hurryTurn(8)
  core.state.speechOn = false
  // exe: 0x43B856 — the builder refuses with SPEECH off; the block steps the
  // pool and latches the turn all the same (0x491677, 0x491692).
  clockLine(core)
  expect(said(heard)).toEqual([])
  expect(core.state.sargeClock).toEqual({ said: true, line: 2 })
  core.state.speechOn = true
  core.state.sargeClock.said = false
  clockLine(core)
  expect(said(heard)).toEqual(['Speech/Sku1/Sarge/SGEN1302.wav'])
  // …and a one-player battle never says it (0x4915E9).
  const one = bench(1, never)
  one.core.game.hurryTurn(8)
  clockLine(one.core)
  expect(said(one.heard)).toEqual([])
})

/** How an own pig dies in `lose`: on dry ground, its dying started by the
 * turn-end pass, or at one of the exe's death sites. */
enum End {
  Land,
  /** A corpse whose dying starts in the water. */
  Water,
  /** An overkill, and a pig past the map's edge. */
  Gibbed,
  Crushed,
  NoShore
}

const SITES = [End.Water, End.Gibbed, End.Crushed, End.NoShore] as const

/** Our side behind on health, and pigs of its own dead this turn, one for each
 * of `ends`, told to the battle as the engine tells it: the `killed` with what
 * took the body at once, else the `dying` of a corpse (lib/game/corpses.ts), one on
 * land found by the turn-end pass first. */
const lose = (ends: readonly End[], roll: () => number): Bench => {
  const behind = bench(2, roll, null, [], false, ends.length)
  behind.ours.health = 10
  const [, ...others] = behind.core.game.players[0].pigs
  ends.forEach((end, n) => {
    const lost = others[n]
    die(lost)
    behind.bus.emit({
      kind: 'killed',
      pig: lost.id,
      ...(end === End.Gibbed ? { gibbed: true } : {}),
      ...(end === End.Crushed ? { crushed: true } : {}),
      ...(end === End.NoShore ? { noShore: DeathKind.Water } : {})
    })
    if (end === End.Land) behind.find({ pig: lost, dead: true })
    if (end === End.Land || end === End.Water) {
      behind.bus.emit({ kind: 'dying', pig: lost.id, player: 0, voice: 0, origin: 0, wet: end === End.Water, poisoned: false })
    }
  })
  return behind
}

test('R1: an own pig dead on land and another at a death site: the commiseration is certain', { tag: '@nodata' }, () => {
  // exe: 0x498571..0x498581 — `[0x537F18]` and `[0x537F0C]` both over 0. The
  // first is stepped by the water's branch (0x46F5FD), the overkill (0x467CFE),
  // the edge (0x46D064), the crush (0x46D88D) and no shore (0x473105); the
  // second by the pass that finds a corpse on dry ground (0x4977DF).
  for (const site of SITES) {
    for (const ends of [
      [End.Land, site],
      [site, End.Land]
    ]) {
      const both = lose(ends, () => 0.5)
      expect(both.core.state.tally, End[site]).toMatchObject({ found: { own: 1 }, sites: { own: 1 } })
      expect(beginSarge(both.core), End[site]).toBe(true)
      // British, file 15, line 5 (0x498CA4).
      expect(said(both.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1505.wav'])
      // …and only the pass's count goes with the remark (0x497891): the site's waits
      // for a turn that is played (unit/sargeCounts.spec.ts).
      expect(both.core.state.tally).toMatchObject({ found: { own: 0 }, sites: { own: 1 } })
    }
  }
})

test('R1: own deaths of one kind alone, however many, leave it to one turn in four', { tag: '@nodata' }, () => {
  for (const ends of [
    [End.Land],
    [End.Land, End.Land],
    ...SITES.map((site) => [site]),
    [...SITES]
  ]) {
    const name = ends.map((end) => End[end]).join(' and ')
    // exe: 0x49858C..0x498593 — `rand() & 3`, one draw, silent but on nought.
    let draws = 0
    const refused = lose(ends, () => {
      draws++
      return 0.5
    })
    expect(beginSarge(refused.core), name).toBe(false)
    expect(draws, name).toBe(1)
    expect(said(refused.heard), name).toEqual([])
    const granted = lose(ends, () => 0)
    expect(beginSarge(granted.core), name).toBe(true)
    expect(said(granted.heard), name).toEqual(['Speech/Sku1/Sarge/SGEN1505.wav'])
  }
})

test('R1: a foe dead at the same time takes the certainty away', { tag: '@nodata' }, () => {
  // exe: 0x49855F, 0x498568 — `[0x537F14]` or `[0x537F08]` not nought sends it
  // to the roll, which refuses here.
  const mixed = lose([End.Land, End.Gibbed], () => 0.5)
  mixed.bus.emit({ kind: 'killed', pig: mixed.theirs[0].id, gibbed: true })
  expect(mixed.core.state.tally, 'a foe is in neither of the two').toMatchObject({ found: { own: 1 }, sites: { own: 1 } })
  expect(beginSarge(mixed.core)).toBe(false)
})

test('in a death match the side ahead on score is praised, however its health stands', { tag: '@nodata' }, () => {
  // exe: turns/win-or-lose.md — 0x4986E7, the score arm: our 4 against their 2
  // is 1 (0x498779..0x498783) though our health is the less.
  const ahead = bench(2, () => 0, { target: 5 }, [4, 2])
  ahead.ours.health = 10
  announceTurn(ahead.core)
  expect(said(ahead.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
  // …and behind on score the more health praises nothing.
  const behind = bench(2, () => 0, { target: 5 }, [0, 2])
  for (const pig of behind.theirs) pig.health = 10
  announceTurn(behind.core)
  expect(said(behind.heard)).toEqual([])
})

test('in a death match he speaks at a turn\'s end with no foe left on the map', { tag: '@nodata' }, () => {
  // exe: 0x4984AA..0x4984B6 — `[game+0x33D]` set passes before the count of
  // sides still on the map is asked.
  const match = bench(2, () => 0.5, { target: 5 }, [4, 0])
  for (const pig of match.theirs) pig.gone = true
  match.core.state.tally.found.foes = 1
  expect(beginSarge(match.core)).toBe(true)
  // …the survival game says nothing then (0x4984B4..0x4984B6).
  const survival = bench(2, () => 0.5)
  for (const pig of survival.theirs) pig.gone = true
  survival.core.state.tally.found.foes = 1
  expect(beginSarge(survival.core)).toBe(false)
})

test('a pig waiting off the field adds nothing to its side\'s health', { tag: '@nodata' }, () => {
  // exe: 0x4991BB..0x4991CE — 0x4991A0 sums `[pig+0x4C]` over the side's pigs
  // not in state 1. Their c on 10 and d waiting on 100 against our 60: ahead.
  const one = bench(2, () => 0, null, [], true)
  one.ours.health = 30
  one.core.game.players[0].pigs[1].health = 30
  one.theirs[0].health = 10
  one.theirs[1].health = 100
  announceTurn(one.core)
  expect(said(one.heard)).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
})
