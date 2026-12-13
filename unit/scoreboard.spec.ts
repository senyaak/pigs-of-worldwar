// PHASE 002 (domain) — WHAT EACH PIG HAS DONE TO THE OTHER SIDES: the damage
// dealt and the kills the computer's target pick reads (lib/game/scoreboard.ts).
// Pure, no Electron.

import { test, expect } from '@playwright/test'

import { Game } from '../src/lib/game/game'
import { createScoreboard } from '../src/lib/game/scoreboard'

const game = (): Game =>
  new Game({
    players: [
      { name: 'Tommy', pigNames: ['Nobby', 'Ginger'] },
      { name: 'Fritz', pigNames: ['Hans'] }
    ],
    spawns: [
      { x: 0, z: 0 },
      { x: 500, z: 0 },
      { x: 5000, z: 0 }
    ]
  })

test('a hurt of another side is credited to the ACTING pig, one of its own side is not', { tag: '@nodata' }, () => {
  const board = createScoreboard()
  const [nobby, ginger] = game().players[0].pigs
  // exe: damage/notes.md, 0x467C17..0x467C38 — the tally reads the acting
  // side's pig, [[game+0x4FC]+0x10], and adds to [pig+0x1C8] only when the
  // victim's side differs; its own side goes to [pig+0x1CC].
  board.hurt(nobby, 0, 1, 12)
  board.hurt(nobby, 0, 0, 30)
  expect(board.dealt(nobby.id)).toBe(12)
  expect(board.dealt(ginger.id)).toBe(0)
})

test('a death of another side adds a kill and the health it died with', { tag: '@nodata' }, () => {
  const board = createScoreboard()
  const [nobby] = game().players[0].pigs
  // exe: 0x467E11..0x467E38 — [pig+0x1D0] + 1, and the victim's [pig+0x4C]
  // as it stands after the blow added to [pig+0x1C8].
  board.hurt(nobby, 0, 1, 50)
  board.killed(nobby, 0, 1, -10)
  expect(board.kills(nobby.id)).toBe(1)
  expect(board.dealt(nobby.id)).toBe(40)
  // …and its own side's death is no kill of this tally (0x467DCE → 0x467DD2,
  // the friendly counters).
  board.killed(nobby, 0, 0, 0)
  expect(board.kills(nobby.id)).toBe(1)
})

test('a death of the acting pig’s own side is a friend killed, not a kill', { tag: '@nodata' }, () => {
  const board = createScoreboard()
  const [nobby] = game().players[0].pigs
  // exe: debrief/skirmish-table.md, 0x467DD2..0x467DE0 — the kill handler
  // adds one to the acting pig's [pig+0x1D1] when the dead pig is of its side.
  board.killed(nobby, 0, 0, 0)
  board.killed(nobby, 0, 0, 0)
  expect(board.friends(nobby.id)).toBe(2)
  expect(board.kills(nobby.id)).toBe(0)
})

test('the best turn is the most enemies killed in one turn handed on', { tag: '@nodata' }, () => {
  const board = createScoreboard()
  const [nobby] = game().players[0].pigs
  // exe: 0x467E25..0x467E2D — each enemy death adds one to the acting pig's
  // turn count [pig+0x1C7]; 0x48F6F7..0x48F717 — NextTurn keeps the larger of
  // [pig+0x1C6] and it, then zeroes it.
  board.killed(nobby, 0, 1, 0)
  board.killed(nobby, 0, 1, 0)
  expect(board.bestTurn(nobby.id), 'a turn not yet handed on is not folded').toBe(0)
  board.turnEnded()
  expect(board.bestTurn(nobby.id)).toBe(2)
  board.killed(nobby, 0, 1, 0)
  board.turnEnded()
  expect(board.bestTurn(nobby.id), 'a smaller turn does not lower it').toBe(2)
  board.killed(nobby, 0, 1, 0)
  board.killed(nobby, 0, 1, 0)
  board.killed(nobby, 0, 1, 0)
  board.turnEnded()
  expect(board.bestTurn(nobby.id)).toBe(3)
  // A friend's death is not in the count.
  board.killed(nobby, 0, 0, 0)
  board.turnEnded()
  expect(board.bestTurn(nobby.id)).toBe(3)
})

test('the score game: +2 to the acting side, −1 to the dead pig’s, never below 0', { tag: '@nodata' }, () => {
  const board = createScoreboard()
  const [nobby] = game().players[0].pigs
  // exe: debrief/death-match-page.md, 0x467E4C..0x467E5B — an enemy's death
  // gives the acting side 2 and takes 1 off the dead pig's side;
  // 0x467DFF..0x467E07 — one of its own side takes 1 off that side;
  // 0x499244..0x499254 — each change raised to 0 if below.
  board.killed(nobby, 0, 1, 0)
  expect(board.score(0)).toBe(2)
  expect(board.score(1)).toBe(0)
  board.killed(nobby, 0, 0, 0)
  expect(board.score(0)).toBe(1)
  board.killed(nobby, 0, 0, 0)
  board.killed(nobby, 0, 0, 0)
  expect(board.score(0), 'floored at 0').toBe(0)
  board.killed(nobby, 0, 1, 0)
  expect(board.score(0), 'the floor is applied each time, not at the end').toBe(2)
})
