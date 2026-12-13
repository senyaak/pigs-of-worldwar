// PHASE 002 (domain) — THE DEATH MATCH PAGE after a death match
// (lib/game/deathMatchPage.ts, issue #639 R5). Pure, no Electron. The exe's:
// `debrief/death-match-page.md` in the disasm repo, 0x484F70.

import { test, expect } from '@playwright/test'

import type { BattleResults } from '../src/lib/game/battleResults'
import { ABORTED, NO_LEADER } from '../src/lib/game/battleResults'
import { deathMatchPage } from '../src/lib/game/deathMatchPage'

const results = (scores: number[], outcome: number): BattleResults => ({
  sides: scores.map((score, at) => ({ name: `TEAM ${at}`, nation: at, pigs: [], score })),
  outcome
})

test('R5: each team by name with its score', { tag: '@nodata' }, () => {
  // exe: 0x4850D3, 0x485104 — the team's name and its +0x2A4, one row a side.
  expect(deathMatchPage(results([4, 0, 7], 2)).rows).toEqual([
    { name: 'TEAM 0', score: 4 },
    { name: 'TEAM 1', score: 0 },
    { name: 'TEAM 2', score: 7 }
  ])
})

test('R5: the box names the highest, the first listed on a tie', { tag: '@nodata' }, () => {
  // exe: 0x485032..0x48503A — strict > from −1, so the first side keeps a tie.
  expect(deathMatchPage(results([4, 0, 7], 2)).winner).toBe(2)
  expect(deathMatchPage(results([5, 5], 1)).winner).toBe(0)
  // The name is the page's own leader by score, whatever side the outcome
  // named (0x48515C).
  expect(deathMatchPage(results([1, 6], 0)).winner).toBe(1)
})

test('R5: no winner after an abort or a level end', { tag: '@nodata' }, () => {
  // exe: 0x485122 — the box only when the outcome is a side, not −1 or −2.
  expect(deathMatchPage(results([4, 2], NO_LEADER)).winner).toBeNull()
  expect(deathMatchPage(results([4, 2], ABORTED)).winner).toBeNull()
})
