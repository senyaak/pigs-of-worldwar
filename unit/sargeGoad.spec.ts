// THE SERGEANT'S GOAD at the top of a turn, files 02 and 04, as the battle
// asks for it.
//
// `turns/sarge-turn-start.md` in the disasm repo, 0x497F80: at the start of the
// player's own turn in a one-player battle, file 04 when the player leads on
// health and the computer's first side is down to two pigs or fewer with one
// gone, file 02 when the player trails with three of its own gone, one turn in
// four. Every gate is tried here one short, exact and one over, through
// `announceTurn`, the moment itself. The hints that come first are
// unit/sargeHints.spec.ts.

import { test, expect } from '@playwright/test'

import type { BattleCore } from '../src/lib/game/battle/core'
import { announceTurn } from '../src/lib/game/battle/handover'
import { createState } from '../src/lib/game/battle/state'
import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { sargeFile } from '../src/lib/game/sergeant'
import { terrain } from './fixture'

const GOAD_LEADING = 'Speech/Sku1/Sarge/SGEN04'
const GOAD_TRAILING = 'Speech/Sku1/Sarge/SGEN02'

/** A side as a turn finds it: the pigs whose death has played out (state 8),
 * the dead still dying, the living off the field, and the health the living
 * on the field hold between them. Five pigs, the rest standing. */
interface Side {
  gone?: number
  dying?: number
  waiting?: number
  health: number
}

interface Setup {
  ours: Side
  /** The other sides, in the team list's order. */
  others: Side[]
  players?: number
  training?: boolean
  /** Which sides are the computer's: every one but ours, unless said. */
  computer?: (side: number) => boolean
  computerTurn?: boolean
  roll?: () => number
}

interface Bench {
  core: BattleCore
  /** The files he has said, by name. */
  said: () => string[]
  /** How many times the battle's stream was drawn from. */
  draws: () => number
  sides: Pig[][]
}

const PIGS = 5

const bench = (setup: Setup): Bench => {
  const sides = [setup.ours, ...setup.others]
  const game = new Game(
    {
      players: sides.map((_, side) => ({
        name: `side ${side}`,
        pigNames: Array.from({ length: PIGS }, (_unused, n) => `${side}.${n}`)
      })),
      spawns: sides.flatMap((side, at) =>
        Array.from({ length: PIGS }, (_unused, n) => ({
          x: 4000 * at,
          z: 600 * n,
          y: 0,
          heading: 0,
          body: NO_BODY,
          // The waiting stand just behind the first, so the acting pig is on
          // the field.
          offField: n > 0 && n <= (side.waiting ?? 0) ? { arrives: 9 } : undefined
        }))
      )
    },
    setup.players ?? 1
  )
  const squads = game.players.map((player) => [...player.pigs])
  squads.forEach((pigs, at) => {
    const { gone = 0, dying = 0, health } = sides[at]
    const out = pigs.slice(PIGS - gone)
    const down = pigs.slice(PIGS - gone - dying, PIGS - gone)
    for (const pig of pigs) pig.health = 0
    for (const pig of out) pig.gone = true
    // The first pig holds the side's health but for a point each of the other
    // living; one off the field holds plenty, which counts for nothing.
    const living = pigs.filter((pig) => !out.includes(pig) && !down.includes(pig))
    const fielded = living.filter((pig) => !game.waiting(pig))
    for (const pig of living) pig.health = game.waiting(pig) ? 500 : 1
    if (fielded.length > 0) fielded[0].health = health - (fielded.length - 1)
  })
  const heard: BattleEvent[] = []
  let drawn = 0
  const computer = setup.computer ?? ((side: number): boolean => side > 0)
  const core = {
    game,
    emit: (event: BattleEvent): void => {
      heard.push(event)
    },
    computer,
    computerTurn: () => setup.computerTurn ?? false,
    everyone: () => squads.flat(),
    training: setup.training ?? false,
    random: () => {
      drawn++
      return (setup.roll ?? ((): number => 0))()
    },
    state: createState(game, terrain(() => 0), computer),
    poison: { poisoned: () => false },
    indoors: { inside: () => null },
    anim: { replay: () => undefined },
    // No medal to be had, so no hint is ever said ahead of the goad.
    scenery: { medalCommands: () => [], remaining: () => [] }
  } as unknown as BattleCore
  return {
    core,
    said: () => heard.flatMap((event) => (event.kind === 'sergeant' ? [sargeFile(event.section, event.line)] : [])),
    draws: () => drawn,
    sides: squads
  }
}

/** What one turn's start says, and the draws it took. */
const turn = (setup: Setup): { said: string[]; draws: number } => {
  const battle = bench(setup)
  announceTurn(battle.core)
  return { said: battle.said(), draws: battle.draws() }
}

const SILENT = { said: [], draws: 0 }

test('R1: ahead, file 04 once the enemy is at two pigs or fewer with one gone', { tag: '@nodata' }, () => {
  const ahead = (enemy: Omit<Side, 'health'>): { said: string[]; draws: number } =>
    turn({ ours: { health: 400 }, others: [{ ...enemy, health: 100 }] })

  // exe: turns/sarge-turn-start.md, 0x498190 — three still on the map is one
  // too many, and nothing is rolled. This is the issue's repro.
  expect(ahead({ gone: 2 })).toEqual(SILENT)
  // exe: 0x4981B0..0x4981CC — two, exactly: section 3, file 04, on one roll.
  expect(ahead({ gone: 3 })).toEqual({ said: [`${GOAD_LEADING}01.wav`], draws: 1 })
  // exe: 0x498043 → 0x498129, then 0x4981A9 — one left passes too; the hints'
  // own roll is spent first, for they look at an enemy down to its last pig.
  expect(ahead({ gone: 4 })).toEqual({ said: [`${GOAD_LEADING}01.wav`], draws: 2 })

  // exe: 0x499070 counts every pig not in state 8: a corpse whose death has
  // not played out (damage/remains.md, 0x468232) is still on the map…
  expect(ahead({ gone: 2, dying: 1 })).toEqual(SILENT)
  // …and so is a pig off the field, state 1, though its health is not counted
  // (0x4991BB).
  expect(ahead({ gone: 2, waiting: 1 })).toEqual(SILENT)
})

test('R1: a side of two that has lost nobody is no ground for file 04', { tag: '@nodata' }, () => {
  // exe: 0x4981A0 — at least one gone, besides the two or fewer standing.
  const battle = bench({ ours: { health: 400 }, others: [{ gone: 3, health: 100 }] })
  const enemy = battle.core.game.players[1].pigs
  // Two on the map, one gone…
  enemy.splice(3, 2)
  announceTurn(battle.core)
  expect(battle.said()).toEqual([`${GOAD_LEADING}01.wav`])
  // …and two on the map, none gone.
  enemy.splice(2, 1)
  announceTurn(battle.core)
  expect(battle.said().length).toBe(1)
  expect(battle.draws()).toBe(1)
})

test('R2: behind, file 02 once three of the side\'s own pigs are gone', { tag: '@nodata' }, () => {
  const behind = (own: Omit<Side, 'health'>): { said: string[]; draws: number } =>
    turn({ ours: { ...own, health: 50 }, others: [{ health: 400 }] })

  // exe: turns/sarge-turn-start.md, 0x498215 — two gone is one short, and
  // nothing is rolled.
  expect(behind({ gone: 2 })).toEqual(SILENT)
  // exe: 0x498225..0x498241 — three, exactly: section 1, file 02.
  expect(behind({ gone: 3 })).toEqual({ said: [`${GOAD_TRAILING}01.wav`], draws: 1 })
  expect(behind({ gone: 4 })).toEqual({ said: [`${GOAD_TRAILING}01.wav`], draws: 1 })
  // exe: 0x4990A0 counts state 8 alone — one still dying is not gone yet, nor
  // is one off the field.
  expect(behind({ gone: 2, dying: 1 })).toEqual(SILENT)
  expect(behind({ gone: 2, waiting: 1 })).toEqual(SILENT)
})

test('R1, R2: ahead and behind are strict, and pick the file when both counts hold', { tag: '@nodata' }, () => {
  // The enemy at two with three gone and three of ours gone: both files'
  // counts hold, so the health alone decides.
  const at = (health: number): { said: string[]; draws: number } =>
    turn({ ours: { gone: 3, health }, others: [{ gone: 3, health: 100 }] })
  // exe: turns/win-or-lose.md, 0x4986AC and 0x4986BE — 1 above the most, −1
  // below the least; 0x498174 and 0x498201 take each its own arm.
  expect(at(101)).toEqual({ said: [`${GOAD_LEADING}01.wav`], draws: 1 })
  expect(at(99)).toEqual({ said: [`${GOAD_TRAILING}01.wav`], draws: 1 })
  // exe: 0x4986D0 → 0x498204 — level is 2, which is neither: nothing rolled.
  expect(at(100)).toEqual(SILENT)

  // Each file's count is its own: ahead with three of ours gone but the enemy
  // whole, or behind with the enemy nearly gone but ours whole, says nothing.
  expect(turn({ ours: { gone: 3, health: 400 }, others: [{ health: 100 }] })).toEqual(SILENT)
  expect(turn({ ours: { health: 50 }, others: [{ gone: 3, health: 400 }] })).toEqual(SILENT)
})

test('R1, R2: with more sides, the first computer side is the one counted', { tag: '@nodata' }, () => {
  // exe: turns/sarge-turn-start.md, 0x49800F..0x498032 — the walk stops at the
  // first side of kind 2, the computer (army/team-kind.md)…
  const ours = { health: 400 }
  expect(turn({ ours, others: [{ gone: 3, health: 100 }, { health: 100 }] }).said).toEqual([`${GOAD_LEADING}01.wav`])
  expect(turn({ ours, others: [{ health: 100 }, { gone: 3, health: 100 }] })).toEqual(SILENT)
  // …and ahead is ahead of every side, behind is behind every side: between
  // the two is 0 (0x498938).
  const between = [{ gone: 3, health: 100 }, { health: 500 }]
  expect(turn({ ours: { gone: 3, health: 400 }, others: between })).toEqual(SILENT)

  // exe: 0x498183 — no computer side at all, no file 04; the arm of file 02
  // never asks for one (0x498201..0x498215).
  const nobody = (): boolean => false
  expect(turn({ ours, others: [{ gone: 3, health: 100 }], computer: nobody })).toEqual(SILENT)
  expect(turn({ ours: { gone: 3, health: 50 }, others: [{ health: 400 }], computer: nobody }).said).toEqual([
    `${GOAD_TRAILING}01.wav`
  ])
})

test('one turn in four, and each file\'s eight lines in turn', { tag: '@nodata' }, () => {
  const leading: Setup = { ours: { health: 400 }, others: [{ gone: 3, health: 100 }] }
  // exe: turns/sarge-turn-start.md, 0x4981AE and 0x498223 — `rand() & 3`,
  // spoken on nought: the first quarter, not the second.
  expect(turn({ ...leading, roll: () => 0.249 }).said).toEqual([`${GOAD_LEADING}01.wav`])
  expect(turn({ ...leading, roll: () => 0.25 })).toEqual({ said: [], draws: 1 })

  // exe: 0x4981D1..0x4981F2 and 0x498246..0x49825A — a byte for each file,
  // stepped after the line and back to 1 past eight.
  const battle = bench({ ours: { gone: 3, health: 101 }, others: [{ gone: 3, health: 100 }] })
  for (let i = 0; i < 9; i++) announceTurn(battle.core)
  battle.sides[0][0].health -= 2
  announceTurn(battle.core)
  announceTurn(battle.core)
  expect(battle.said()).toEqual([
    ...[1, 2, 3, 4, 5, 6, 7, 8, 1].map((line) => `${GOAD_LEADING}0${line}.wav`),
    `${GOAD_TRAILING}01.wav`,
    `${GOAD_TRAILING}02.wav`
  ])
})

test('R3: no goad on the training ground, nor in a game of more than one player', { tag: '@nodata' }, () => {
  const leading: Setup = { ours: { health: 400 }, others: [{ gone: 3, health: 100 }] }
  const trailing: Setup = { ours: { gone: 3, health: 50 }, others: [{ health: 400 }] }
  // Both speak in a campaign battle…
  expect(turn(leading).said).toEqual([`${GOAD_LEADING}01.wav`])
  expect(turn(trailing).said).toEqual([`${GOAD_TRAILING}01.wav`])
  // exe: turns/sarge-turn-start.md, 0x497F96 — `[game+0x329]`, the training
  // ground: nothing, and nothing rolled.
  expect(turn({ ...leading, training: true })).toEqual(SILENT)
  expect(turn({ ...trailing, training: true })).toEqual(SILENT)
  // exe: 0x497FF6 → 0x498276 — two players take the other arm: the side ahead
  // has its nation's praise (file 15 and on), the side behind nothing.
  expect(turn({ ...leading, players: 2 }).said).toEqual(['Speech/Sku1/Sarge/SGEN1501.wav'])
  expect(turn({ ...trailing, players: 2 })).toEqual(SILENT)
})

test('…nor over the computer\'s turn, nor for a side with no pig on the map', { tag: '@nodata' }, () => {
  const trailing: Setup = { ours: { gone: 3, health: 50 }, others: [{ health: 400 }] }
  // exe: turns/sarge-turn-start.md, 0x498009 — the acting side's kind must be
  // 0, the human at this machine (army/team-kind.md); 2 is the computer.
  expect(turn({ ...trailing, computerTurn: true })).toEqual(SILENT)
  // exe: 0x497FBD — the acting side with nobody on the map leaves the whole
  // arm, though all five gone is more than the three file 02 asks for.
  expect(turn({ ours: { gone: 5, health: 0 }, others: [{ health: 400 }] })).toEqual(SILENT)
})
