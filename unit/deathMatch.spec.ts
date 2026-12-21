// PHASE 002 (domain) — THE SCORE GAME's rules: the target DEATHMATCH LIMIT
// sets, the end the target brings, the health a pig comes back on, and the
// sergeant's win or lose value on score (#542).
//
// `damage/respawn.md` § When it runs, `turns/notes.md` § The game ends at the
// handover, `frontend/custom-level-options.md` row 2, `turns/sudden-death.md`
// and `turns/win-or-lose.md` in the disasm repo. lib/game/deathMatch.ts.

import { test, expect } from '@playwright/test'

import { FIRST_FAMILY, recordFor } from '../src/lib/game/classRecords'
import {
  DEATH_MATCH_LIMITS,
  deathMatchTarget,
  respawnHealth,
  roundOf,
  scoreGameFor,
  scoreWinOrLose,
  targetReached
} from '../src/lib/game/deathMatch'
import { FIRST_FIELD_STATES, FieldRow } from '../src/lib/game/fieldConditions'
import { HEALTH_FACTORS, HealthRow, NORMAL_HEALTH, maxHealthFor } from '../src/lib/game/health'
import { ONE_POINT, SUDDEN_DEATH_OFF } from '../src/lib/game/suddenDeath'

const GRUNT = 0

test('R1: DEATHMATCH LIMIT sets the target 3 to 10 or 20, 5 at the row the game starts on', { tag: '@nodata' }, () => {
  // exe: 0x43095A..0x4309A6 — `{3, 4, 5, 6, 7, 8, 9, 10, 20}[byte 0x5207B3]`
  // into `[game+0x33E]`: the stack table's last two from `ecx` = 10
  // (0x430874) and `edi` = 0x14 (0x43090B).
  expect(DEATH_MATCH_LIMITS).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 20])
  expect(deathMatchTarget(0)).toBe(3)
  expect(deathMatchTarget(7)).toBe(10)
  expect(deathMatchTarget(8)).toBe(20)
  // exe: 0x41AA70..0x41AA7D — the frontend's reset writes 2 into 0x5207B3.
  expect(FIRST_FIELD_STATES[FieldRow.DeathMatchLimit]).toBe(2)
  expect(deathMatchTarget(FIRST_FIELD_STATES[FieldRow.DeathMatchLimit])).toBe(5)
})

test('R1: the score game is a death match of two players or more, never a game of one', { tag: '@nodata' }, () => {
  // exe: 0x430862 → 0x4309DE — the setup returns at once for `[0x5206F0] <= 1`;
  // with more, 0x43094A..0x430953 set `[game+0x33D]` when the death match
  // `[0x5207A9]` is set.
  expect(scoreGameFor(1, true, 2)).toBeNull()
  expect(scoreGameFor(2, false, 2)).toBeNull()
  expect(scoreGameFor(2, true, 2)).toEqual({ target: 5 })
  expect(scoreGameFor(4, true, 8)).toEqual({ target: 20 })
})

test('R3: the score game ends once the best side\'s score has reached the target, equal or past', { tag: '@nodata' }, () => {
  // exe: 0x496704..0x49672C — the best `[side+0x100]` from 0xFFFFC180, then
  // `setge` against the target.
  expect(targetReached([0, 0], 5)).toBe(false)
  expect(targetReached([4, 3], 5)).toBe(false)
  expect(targetReached([4, 5], 5)).toBe(true)
  expect(targetReached([2, 0, 7, 1], 5)).toBe(true)
})

test('R2: a pig comes back on its record\'s full health, one point once SUDDEN DEATH\'s round has come', { tag: '@nodata' }, () => {
  // exe: 0x4672D7 — `record hp × [0x4D1008] / 2`, the constructor's own
  // (0x466A6F..0x466AAB); with more than one player the record is the
  // class's family (17..22, 0x4669DE..0x466A65).
  const family = recordFor(GRUNT, 2)
  expect(family).toBe(FIRST_FAMILY)
  expect(respawnHealth(family, NORMAL_HEALTH, 12, SUDDEN_DEATH_OFF)).toBe(maxHealthFor(family))
  // exe: 0x4672E6..0x467309 — the same `[0x4D1008]`, so HEALTH HALF brings a
  // pig back on half its record and DOUBLE on double (0x430783..0x4307A6).
  expect(respawnHealth(family, HEALTH_FACTORS[HealthRow.Half], 12, SUDDEN_DEATH_OFF)).toBe(maxHealthFor(family) / 2)
  expect(respawnHealth(family, HEALTH_FACTORS[HealthRow.Double], 12, SUDDEN_DEATH_OFF)).toBe(maxHealthFor(family) * 2)
  // exe: 0x46731D..0x46732A — `[game+0x410] >= [game+0x418]` and
  // `[game+0x414] == 1` give 0x80, one point; before the round, full.
  expect(respawnHealth(family, NORMAL_HEALTH, 9, 10)).toBe(maxHealthFor(family))
  expect(respawnHealth(family, NORMAL_HEALTH, 10, 10)).toBe(ONE_POINT)
  expect(respawnHealth(family, HEALTH_FACTORS[HealthRow.Double], 25, 20)).toBe(ONE_POINT)
  expect(ONE_POINT).toBe(0x80 / 128)
})

test('the round is the handovers over the sides', { tag: '@nodata' }, () => {
  // exe: 0x48F81B..0x48F82A — `[game+0x410]` = `[game+0x40C]` / `[game+0x344]`.
  expect(roundOf(0, 2)).toBe(0)
  expect(roundOf(5, 2)).toBe(2)
  expect(roundOf(9, 3)).toBe(3)
})

test('the win or lose value in the score game: score first, health only to settle a tie at its end', { tag: '@nodata' }, () => {
  const side = (score: number, health: number) => ({ score, health })
  // exe: 0x498779..0x4987AD — level with neither end: ahead of every other on
  // score is 1, behind every other −1, whatever the health.
  expect(scoreWinOrLose(side(6, 10), [side(2, 300), side(4, 300)])).toBe(1)
  expect(scoreWinOrLose(side(0, 900), [side(2, 30), side(4, 30)])).toBe(-1)
  expect(scoreWinOrLose(side(3, 900), [side(2, 30), side(4, 30)])).toBe(0)
  // exe: 0x498821..0x49885F — level with both ends: by health, 2 level with
  // both, 1 the most, −1 the least.
  expect(scoreWinOrLose(side(2, 50), [side(2, 50)])).toBe(2)
  expect(scoreWinOrLose(side(2, 60), [side(2, 50)])).toBe(1)
  expect(scoreWinOrLose(side(2, 40), [side(2, 50)])).toBe(-1)
  // exe: 0x498843..0x49884D — level with the most only: 1 with strictly the
  // most health, else 0, never −1.
  expect(scoreWinOrLose(side(4, 90), [side(4, 50), side(1, 50)])).toBe(1)
  expect(scoreWinOrLose(side(4, 10), [side(4, 50), side(1, 50)])).toBe(0)
  // exe: 0x498852..0x49885F — level with the least only: −1 with strictly the
  // least health, else 0, never 1.
  expect(scoreWinOrLose(side(1, 10), [side(4, 50), side(1, 50)])).toBe(-1)
  expect(scoreWinOrLose(side(1, 90), [side(4, 50), side(1, 50)])).toBe(0)
})
