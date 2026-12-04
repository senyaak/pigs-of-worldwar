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
