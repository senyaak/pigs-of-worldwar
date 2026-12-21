// A NETWORK game's own army on the PLAYER screen (lib/game/network/side.ts;
// issue #701 R5, R6). Every value asserted is the exe's, cited beside it
// (`frontend/network-lobby.md` § The PLAYER screen in a network game, in the
// disasm repo).

import { test, expect } from '@playwright/test'

import { changeOwnTeam, freshSide, keepApart, openOwnSide } from '../src/lib/game/network/side'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import type { Team } from '../src/lib/game/teams'

/** Six nations of nine pigs each, named for the nation and the row. */
const TEAMS: Team[] = Array.from({ length: 6 }, (_, nation) => ({
  name: `TEAM ${nation}`,
  pigNames: Array.from({ length: 9 }, (_, row) => `N${nation}P${row}`)
}))

/** A roll that answers `rand() % n` with each of `values` in turn, then a
 * seeded stream. */
const rolls = (n: number, values: number[]): Random => {
  const rest = seeded(7)
  return () => {
    const next = values.shift()
    return next === undefined ? rest() : (next + 0.5) / n
  }
}

test('R5: the first nation is any of the six, drawn at once with nothing marked taken', { tag: '@nodata' }, () => {
  // exe: 0x42D1CC..0x42D216 — with a session held the entry only refreshes the
  // player list and takes rand() % 6 at once (0x42D1F8..0x42D216).
  for (const nation of [0, 3, 5]) {
    const side = openOwnSide(freshSide(TEAMS, seeded(1)), TEAMS, rolls(6, [nation]))
    expect(side.nation).toBe(nation)
    expect(side.picked).toBe(nation)
    expect(side.name).toBe(`TEAM ${nation}`)
    expect(side.visited).toBe(true)
  }
  // A later visit leaves it as it was (0x42D11D).
  const once = openOwnSide(freshSide(TEAMS, seeded(1)), TEAMS, rolls(6, [2]))
  expect(openOwnSide(once, TEAMS, rolls(6, [4]))).toBe(once)
})

test("R5: CHANGE TEAM skips the nations the other players' teams hold", { tag: '@nodata' }, () => {
  // exe: 0x42B8BF..0x42B912 marks the nation byte +0x28E of each other
  // player's data (GetPlayerData, 0x460DC0); 0x42B935..0x42B958 steps
  // (nation + 1) mod 6 to the first not marked.
  const side = openOwnSide(freshSide(TEAMS, seeded(1)), TEAMS, rolls(6, [1]))
  expect(changeOwnTeam(side, [], TEAMS, seeded(2)).picked).toBe(2)
  expect(changeOwnTeam(side, [2, 3], TEAMS, seeded(2)).picked).toBe(4)
  const fifth = openOwnSide(freshSide(TEAMS, seeded(1)), TEAMS, rolls(6, [5]))
  expect(changeOwnTeam(fifth, [0], TEAMS, seeded(2)).nation).toBe(1)
})

test('R6: on NETWORK: PLAYERS a nation another player has moves on, the kept one left', { tag: '@nodata' }, () => {
  // exe: 0x42EF4D..0x42EFE8 — (nation + 1) mod 6 through 0x42A080, which names
  // the team for it and leaves the kept nation `[0x4C1F58]` alone.
  const side = openOwnSide(freshSide(TEAMS, seeded(1)), TEAMS, rolls(6, [3]))
  expect(keepApart(side, [0, 1], TEAMS, seeded(3))).toBe(side)
  const moved = keepApart(side, [3, 4], TEAMS, seeded(3))
  expect(moved.nation).toBe(5)
  expect(moved.name).toBe('TEAM 5')
  expect(moved.picked).toBe(3)
})
