// PHASE 002 (domain) — what the winners do as the battle ends: `Pig::React(5)`
// for every pig of the winning sides at once, and what the standing state makes
// of it through END OF GAME (`turns/winners-celebration.md` in the disasm repo).
// The walk over the sides on a core of its own, the rest on a whole headless
// engine on flat ground; no installation.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { celebrate } from '../src/lib/game/battle/celebration'
import type { BattleCore } from '../src/lib/game/battle/core'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleBus } from '../src/lib/game/events'
import { MUTTER_CLIP, facingGap, FACING } from '../src/lib/game/flinch'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { ScoreGame } from '../src/lib/game/deathMatch'
import { hurtPig, isDead } from '../src/lib/game/health'
import { SKILL } from '../src/lib/game/skills'
import { celebration } from '../src/lib/game/turnReact'
import { terrain, terrainBlocks } from './fixture'

/** exe: 0x472466..0x47247D — `rand() % 13 + 0x29`. */
const FIRST = 0x29
const LAST = 0x35
/** exe: 0x472471 — the repeat count, which no wrap takes from. */
const FOR_EVER = 0xffff

/** Every clip `KEYFRAMES` long, 15 a second. */
const KEYFRAMES = 15
const clips = () =>
  Array.from({ length: 128 }, () => ({ frameCount: KEYFRAMES, rotations: new Float32Array(KEYFRAMES * 15 * 3) }))

interface Spot {
  x: number
  z?: number
  /** Off the field until later, the exe's state 1. */
  waiting?: boolean
}

/** A game with a pig on each spot, side by side; the score game with a target,
 * the survival game without. */
const gameOf = (sides: Spot[][], scoreGame: ScoreGame | null = null): Game => {
  const game = new Game(
    {
      players: sides.map((spots, side) => ({
        name: `SIDE ${side}`,
        pigNames: spots.map((_, at) => `P${side}${at}`)
      })),
      spawns: sides.flat().map(({ x, z = 0, waiting }) => ({
        x,
        z,
        body: NO_BODY,
        pigClass: 0,
        record: 0,
        ...(waiting ? { offField: { arrives: null } } : {})
      }))
    },
    scoreGame === null ? 1 : sides.length,
    false,
    scoreGame
  )
  game.cutTurnStart()
  return game
}

/** The core as `celebrate` sees it: the stream answers `rolls`, each one of the
 * exe's `rand()`s, and counts what was drawn. */
const coreOf = (game: Game, rolls: readonly number[] = [], scores: readonly number[] = []) => {
  const anim = createAnim(clips())
  const state = createState(game, terrain(() => 0), () => false)
  let drawn = 0
  const core = {
    game,
    anim,
    state,
    everyone: () => game.onField(),
    scoreboard: { score: (side: number) => scores[side] },
    random: () => (rolls[drawn++] ?? 0) / 0x8000
  } as unknown as BattleCore
  return { core, anim, state, drawn: () => drawn }
}

const fall = (pig: Pig): void => {
  pig.health = 0
  pig.dead = true
  pig.gone = true
}

test('R1 the clip is one of the thirteen from 0x29 on, looped for good', { tag: '@nodata' }, () => {
  // exe: anim/idle.md row 5, 0x472466..0x47247D and 0x472471.
  const all = Array.from({ length: 13 }, (_, roll) => celebration(() => roll))
  expect(all.map(({ clip }) => clip)).toEqual([41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53])
  expect(all.every(({ passes }) => passes === FOR_EVER)).toBe(true)
  expect(celebration(() => 0x7fff).clip).toBe(FIRST + (0x7fff % 13))
})

test('R2 one draw a pig, side by side down each list, past the removed and the off-field', { tag: '@nodata' }, () => {
  const game = gameOf([[{ x: 0 }, { x: 2000 }, { x: 4000, waiting: true }], [{ x: 6000 }], [{ x: 8000 }, { x: 9000 }]])
  const [ours, , theirs] = game.players
  fall(ours.pigs[1])
  fall(game.players[1].pigs[0])
  const { core, anim, drawn } = coreOf(game, [2, 13, 12])
  celebrate(core)
  // exe: 0x4976B1..0x4976CE — each side's list head to tail, states 8 and 1
  // passed over before the call, so neither draws; 0x496815..0x496840 the sides
  // in their own order, each one 0x4990D0 does not call out.
  expect(drawn()).toBe(3)
  expect(anim.wornBy(ours.pigs[0])).toMatchObject({ index: 43, passes: FOR_EVER, elapsed: 0 })
  expect(theirs.pigs.map((pig) => anim.wornBy(pig).index)).toEqual([41, 53])
  for (const pig of [ours.pigs[1], ours.pigs[2], game.players[1].pigs[0]]) {
    expect(anim.wornBy(pig).index).toBeNull()
  }
})

test('R1 the score game’s winners are every side on the top score, and no other', { tag: '@nodata' }, () => {
  const game = gameOf([[{ x: 0 }], [{ x: 2000 }], [{ x: 4000 }]], { target: 3 })
  const { core, anim, drawn } = coreOf(game, [], [3, 1, 3])
  celebrate(core)
  // exe: 0x4967B0..0x4967ED — the best score first, then every side whose own
  // equals it; the side on 1 is still standing and is not asked (0x4967F4).
  expect(drawn()).toBe(2)
  expect(game.players.map(({ pigs }) => anim.wornBy(pigs[0]).index)).toEqual([FIRST, null, FIRST])
})

test('R1 with nobody left nobody celebrates and nothing is drawn', { tag: '@nodata' }, () => {
  const game = gameOf([[{ x: 0 }], [{ x: 2000 }]])
  for (const { pigs } of game.players) pigs.forEach(fall)
  const { core, drawn } = coreOf(game)
  celebrate(core)
  // exe: 0x496820 — 0x4990D0 answers 1 for both sides.
  expect(drawn()).toBe(0)
})

test('R1 the hands are emptied, the weapon’s pose with them', { tag: '@nodata' }, () => {
  const game = gameOf([[{ x: 0 }, { x: 2000 }], [{ x: 4000 }]])
  fall(game.players[1].pigs[0])
  const { core, anim, state } = coreOf(game)
  for (const pig of game.players[0].pigs) {
    pig.holding = SKILL.RIFLE
    anim.overlay(pig, 20, 0.5)
  }
  state.holding = SKILL.RIFLE
  celebrate(core)
  // exe: 0x472439..0x47244B — `[pig+0x58]` 0 and the weapon channel's clip −1.
  for (const pig of game.players[0].pigs) {
    expect(pig.holding).toBeNull()
    expect(anim.overlayOf(pig).index).toBe(-1)
  }
  expect(state.holding).toBeNull()
})

test('the ending’s acting pig is the last to play of the first side still in', { tag: '@nodata' }, () => {
  const game = gameOf([[{ x: 0 }, { x: 2000 }], [{ x: 4000 }, { x: 6000 }]])
  const [ours, theirs] = game.players
  // exe: 0x48F9FA..0x48FA0B — a side that never had a turn is seated by
  // `NextPig`, on the pig after its first (0x499370).
  expect(game.pigAtTheEnd()).toBe(theirs.pigs[1])
  game.endTurn()
  // exe: 0x4965D7..0x496630 — on from the side whose turn ended to the next
  // still in; the cursor is where `NextPig` left it at that side's own turn.
  expect(game.currentPig).toBe(theirs.pigs[1])
  theirs.pigs.forEach(fall)
  expect(game.pigAtTheEnd()).toBe(ours.pigs[ours.activePig])
  // exe: 0x48F989..0x48F9BF — the score game's end asks for no next side.
  const scored = gameOf([[{ x: 0 }], [{ x: 4000 }]], { target: 3 })
  expect(scored.pigAtTheEnd()).toBe(scored.currentPig)
})

interface Field {
  game: Game
  engine: Engine
  bus: BattleBus
  step: (seconds: number) => void
}

const fieldOf = (sides: Spot[][]): Field => {
  const flat = (): number => 0
  const game = gameOf(sides)
  const bus = createBus()
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [],
      clips: clips(),
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query: terrain(flat)
  })
  const step = (seconds: number): void => {
    for (let at = 0; at < Math.round(seconds / STEP_SECONDS); at++) engine.update(STEP_SECONDS)
  }
  return { game, engine, bus, step }
}

/** Every pig of `side` brought to nothing, the turn run out, and the battle
 * stepped to the first step of its ending. */
const wipeOut = ({ game, engine, bus }: Field, side: number): void => {
  for (const pig of game.players[side].pigs) hurtPig(pig, pig.health, false, bus.emit)
  while (game.timeLeft > STEP_SECONDS) game.tick(STEP_SECONDS)
  for (let at = 0; at < 40 / STEP_SECONDS; at++) {
    engine.update(STEP_SECONDS)
    if (engine.battle.view().ending !== null) return
  }
  throw new Error('the battle never ended')
}

test('R1 after a win every pig of ours loops its own clip to the end, but the ones by the acting pig', { tag: '@nodata' }, () => {
  // BESIDE is under 0x400 from the acting pig on both axes, and AWAY is not.
  const on = fieldOf([[{ x: 0 }, { x: 0x3ff }, { x: 0x400 }, { x: 4000 }], [{ x: 9000 }]])
  const [acting, beside, away, far] = on.game.players[0].pigs
  wipeOut(on, 1)
  const worn = (pig: Pig) => ({ ...on.engine.anim.wornBy(pig) })
  const started = [acting, beside, away, far].map(worn)
  for (const one of started) {
    expect(one.index).toBeGreaterThanOrEqual(FIRST)
    expect(one.index).toBeLessThanOrEqual(LAST)
    expect(one.passes).toBe(FOR_EVER)
  }
  const headings = [acting, away, far].map(({ heading }) => heading)
  const besideWore: (number | null)[] = []
  for (let second = 0; second < 15; second++) {
    on.step(1)
    besideWore.push(worn(beside).index)
  }
  // exe: 0x472471, 0x46F475..0x46F4B5 — 0xFFFF is never counted down, so the
  // clip put on as the battle ended is the one still running, pass after pass.
  for (const [at, pig] of [acting, away, far].entries()) {
    const was = started[[0, 2, 3][at]]
    expect(worn(pig)).toMatchObject({ index: was.index, revision: was.revision })
    expect(worn(pig).elapsed).toBeGreaterThan(14)
    expect(pig.heading).toBe(headings[at])
  }
  // exe: 0x471DD7..0x471E96 — the flinch is raised in every mode under 0xB, END
  // OF GAME's 2 with them, for a pig under 0x400 on x and z; 0x46F083..0x46F119
  // — its own side turns to the acting pig, plays 0x36 once and picks an idle.
  expect(Math.abs(facingGap(beside, acting))).toBeLessThan(FACING)
  expect(besideWore).toContain(MUTTER_CLIP)
  const last = besideWore[besideWore.length - 1]
  expect(last === MUTTER_CLIP || (last !== null && last >= FIRST && last <= LAST)).toBe(false)
})

test('R1 after a loss the other side celebrates', { tag: '@nodata' }, () => {
  const on = fieldOf([[{ x: 0 }], [{ x: 6000 }, { x: 9000 }]])
  wipeOut(on, 0)
  expect(on.engine.battle.view().ending?.won).toBe(false)
  // exe: 0x496815..0x496833 — whichever side is still in, no test of whose.
  for (const pig of on.game.players[1].pigs) {
    const { index, passes } = on.engine.anim.wornBy(pig)
    expect(index).toBeGreaterThanOrEqual(FIRST)
    expect(index).toBeLessThanOrEqual(LAST)
    expect(passes).toBe(FOR_EVER)
  }
  expect(on.game.players[0].pigs.every(isDead)).toBe(true)
})
