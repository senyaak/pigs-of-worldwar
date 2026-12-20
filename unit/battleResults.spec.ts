// PHASE 002 (domain) — WHAT A SURVIVAL GAME HANDS ITS RESULTS PAGE: each
// side's tally and the outcome the level runner pushes (lib/game/battleResults.ts,
// issue #639 R1). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import { ABORTED, NO_LEADER, battleResults, strictLeader } from '../src/lib/game/battleResults'
import { EndCode } from '../src/lib/game/endOfGame'
import { die } from '../src/lib/game/health'
import { createScoreboard } from '../src/lib/game/scoreboard'

const game = (): Game =>
  new Game({
    players: [
      { name: 'Tommy', pigNames: ['Nobby', 'Ginger'] },
      { name: 'Fritz', pigNames: ['Hans', 'Otto'] }
    ],
    spawns: [
      { x: 0, z: 0 },
      { x: 500, z: 0 },
      { x: 5000, z: 0 },
      { x: 5500, z: 0 }
    ]
  })

test('R1: the outcome is the side with strictly the most health left', { tag: '@nodata' }, () => {
  const battle = game()
  const [tommy, fritz] = battle.players
  // exe: debrief/skirmish-table.md, 0x45F26A..0x45F286 — strictly the largest
  // [side+0xE4], the health of its pigs still in (0x4991B9..0x4991CE).
  for (const pig of fritz.pigs) die(pig)
  tommy.pigs[0].health = 20
  const board = createScoreboard()
  expect(battleResults(battle.players, board, EndCode.Won).outcome).toBe(0)
  // turns/game-over-counters.md — with human sides only, the second side left
  // alone is an end code 3 too, and the outcome is it.
  for (const pig of tommy.pigs) die(pig)
  fritz.pigs[1].dead = false
  fritz.pigs[1].health = 7
  expect(battleResults(battle.players, board, EndCode.Won).outcome).toBe(1)
  // Nobody left: end code 1, the outcome −1 (0x47E531).
  die(fritz.pigs[1])
  expect(battleResults(battle.players, board, EndCode.Emptied).outcome).toBe(NO_LEADER)
})

test('R5 of #693: a computer side left alone leads nobody', { tag: '@nodata' }, () => {
  const battle = game()
  for (const pig of battle.players[0].pigs) die(pig)
  // exe: turns/game-over-counters.md, 0x49675F..0x49676E — one computer side
  // and no human's is end code 2; the page's outcome is the leader only on
  // code 3 (0x47E50D..0x47E523), −1 otherwise (0x47E531).
  expect(battleResults(battle.players, createScoreboard(), EndCode.Lost).outcome).toBe(NO_LEADER)
})

test('R1: the pause menu’s abort is −2, whatever the health', { tag: '@nodata' }, () => {
  // exe: 0x47E643 — the abort writes −2 into the outcome.
  expect(battleResults(game().players, createScoreboard(), ABORTED).outcome).toBe(ABORTED)
})

test('R1: a tie at the top leads nobody', { tag: '@nodata' }, () => {
  // exe: 0x45F276 — two sides level at the top give −1.
  expect(strictLeader([30, 30, 10])).toBe(NO_LEADER)
  expect(strictLeader([10, 30, 20])).toBe(1)
})

test('R1: each pig’s line is the scoreboard’s, first five of a side', { tag: '@nodata' }, () => {
  const battle = game()
  const [nobby] = battle.players[0].pigs
  const board = createScoreboard()
  // exe: 0x497992..0x4979D6 — the writeback copies [pig+0x1C6], +0x1C8,
  // +0x1D0, +0x1D1 into the slot's +0x0C, +0x10, +0x18, +0x19.
  board.hurt(nobby, 0, 1, 40)
  board.killed(nobby, 0, 1, -3)
  board.killed(nobby, 0, 0, 0)
  board.turnEnded()
  const sides = battleResults(battle.players, board, EndCode.Won).sides
  expect(sides[0]).toMatchObject({ name: 'Tommy', score: 1 })
  expect(sides[0].pigs[0]).toEqual({ name: 'Nobby', kills: 1, friends: 1, bestTurn: 1, dealt: 37 })
  expect(sides[1].score).toBe(0)
})
