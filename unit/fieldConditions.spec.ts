// FIELD CONDITIONS, record 17, beside MULTI-PLAYER SELECT LEVEL's LEVEL SETUP,
// and what the battle makes of its six rows (issue #695). Every value asserted
// is the exe's, cited beside it: `frontend/custom-level-options.md` and
// `turns/sudden-death.md` in the disasm repo. lib/game/fieldConditions.ts,
// lib/game/levelSelect.ts, lib/game/battleSetup.ts, lib/game/suddenDeath.ts.

import { test, expect } from '@playwright/test'

import { createRoundLatch } from '../src/lib/game/strengthStrip'
import type { BattleCore } from '../src/lib/game/battle/core'
import { roundStrip } from '../src/lib/game/battle/roundStrip'
import { battleSetup } from '../src/lib/game/battleSetup'
import { FIRST_FAMILY } from '../src/lib/game/classRecords'
import { roundOf } from '../src/lib/game/deathMatch'
import {
  FIELD_LABEL_TEXT,
  FIELD_ROW_COUNT,
  FIELD_ROW_STATES,
  FIELD_VALUE_TEXT,
  FIRST_FIELD_STATES,
  FieldRow,
  newGameFields,
  stepField
} from '../src/lib/game/fieldConditions'
import type { FieldStates } from '../src/lib/game/fieldConditions'
import { Game } from '../src/lib/game/game'
import { DEFAULT_STATES } from '../src/lib/game/generated/customLevel'
import { HEALTH_FACTORS, HealthRow, NORMAL_HEALTH, maxHealthFor, startingHealth } from '../src/lib/game/health'
import { Focus, LevelItem, RowAlign, enterLevelList, leaveLevelList, listRows, stepLevelSelect } from '../src/lib/game/levelSelect'
import type { LevelSelect } from '../src/lib/game/levelSelect'
import { SelectPigRow } from '../src/lib/game/selectPigOption'
import { ONE_POINT, SUDDEN_DEATH_OFF, SUDDEN_DEATH_ROUNDS, strikeSuddenDeath, strikesAt, suddenDeathFor } from '../src/lib/game/suddenDeath'
import { Shade } from '../src/lib/game/textShade'
import { TURN_TIMES, battleTurnSeconds, turnSecondsFor } from '../src/lib/game/turns'

const on = (item: LevelItem, row = 0, focus = Focus.Items): LevelSelect => ({ item, row, focus, custom: false })
/** Record 17's rows as drawn, with the rows at `fields`. */
const rows = (state: LevelSelect, fields: FieldStates = FIRST_FIELD_STATES) => listRows(state, 2, DEFAULT_STATES, fields)
/** A row stepped `times` times by `by`. */
const stepped = (states: FieldStates, row: FieldRow, by: 1 | -1, times: number): FieldStates =>
  Array.from({ length: times }).reduce<FieldStates>((at) => stepField(at, row, by), states)

/** Every pig of every side. */
const pigsOf = (game: Game) => game.players.flatMap((player) => player.pigs)

/** Two sides of three grunts each. */
const twoSides = (players: number, config: Partial<ConstructorParameters<typeof Game>[0]> = {}): Game =>
  new Game(
    {
      players: [
        { name: 'A', pigNames: ['a0', 'a1', 'a2'] },
        { name: 'B', pigNames: ['b0', 'b1', 'b2'] }
      ],
      spawns: [0, 1, 2, 3, 4, 5].map((at) => ({ x: (at % 3) * 1500, z: at < 3 ? 0 : 6000, heading: 0 })),
      ...config
    },
    players
  )

test('R1 FIELD CONDITIONS stands beside LEVEL SETUP in grey, six rows of label and value', { tag: '@nodata' }, () => {
  // exe: 0x42823B..0x42825B — `{31, 31, 31, 31, 29, 17}[lit]`: record 17
  // beside item 5; 0x42D040 — its count `[rec]` = 6.
  const beside = rows(on(LevelItem.LevelSetup))
  expect(FIELD_ROW_COUNT).toBe(6)
  expect(beside).toHaveLength(6)
  // exe: 0x429964..0x429980 — (40, 40, 40) while record 17 is not the current
  // record: the dark atlas, every row.
  expect(new Set(beside.map((row) => row.shade))).toEqual(new Set([Shade.Dark]))
  // exe: 0x429B64..0x429BF2 — the label `297 + row`, a space, the value
  // `base + state`, with no colour set between them, left-aligned (0x431B90).
  expect(beside.map((row) => row.text)).toEqual([297, 298, 299, 300, 301, 302])
  expect(beside.map((row) => row.value?.text)).toEqual([315, 311, 323, 303, 317, 306])
  for (const row of beside) {
    expect(row.value?.shade).toBe(row.shade)
    expect(row.align).toBe(RowAlign.Left)
  }
})

test('R1 SELECT on LEVEL SETUP puts the cursor in it, the lit row brighter; up and down wrap over six', { tag: '@nodata' }, () => {
  // exe: 0x42C890..0x42C8A9 — action 24 makes the record beside the current
  // one, with the row carried (0x42822C..0x428235).
  const inside = enterLevelList(on(LevelItem.LevelSetup, 2), 2)
  expect(inside.focus).toBe(Focus.Field)
  expect(inside.row).toBe(2)
  // exe: 0x429982..0x4299A1 — (120, 120, 100) the lit row, (90, 90, 70) the rest.
  expect(rows(inside).map((row) => row.shade)).toEqual([
    Shade.Plain, Shade.Plain, Shade.Lit, Shade.Plain, Shade.Plain, Shade.Plain
  ])
  // exe: 0x42A739..0x42A746, 0x42A8A9..0x42A8BA — a step of one with wrap over
  // `[rec]`; the walk's table answers 0 for item 5 (0x428312..0x428341), so no
  // row is skipped.
  expect(stepLevelSelect({ ...inside, row: 5 }, 1, 2).row).toBe(0)
  expect(stepLevelSelect({ ...inside, row: 0 }, -1, 2).row).toBe(5)
  // exe: 0x42D9A2 — BACK hands the cursor back to record 28's items.
  expect(leaveLevelList(inside)).toEqual(on(LevelItem.LevelSetup, 2))
})

test('R2 the rows, their values in order and their first-time values', { tag: '@nodata' }, () => {
  // exe: 0x42BA07..0x42BA48 — the step's counts, matching each row's run of
  // value strings (0x429B99..0x429BE6: 314, 308, 321, 303, 317, 306 + state).
  expect(FIELD_LABEL_TEXT).toBe(297)
  expect(FIELD_ROW_STATES).toEqual([3, 6, 9, 3, 4, 2])
  expect(FIELD_VALUE_TEXT).toEqual([314, 308, 321, 303, 317, 306])
  // fetext 314..316 −1 NORMAL +1; 308..313 10 20 30 45 60 99; 321..329 3..10
  // 20; 303..305 NORMAL HALF DOUBLE; 317..320 OFF 10 20 30; 306..307 OFF ON.
  // exe: 0x41AB02, 0x41AAFB, 0x41AA7D, 0x41AAB7, 0x41AABC, 0x41AAC1 — PIGS
  // NORMAL, TURN TIME 45, DEATHMATCH LIMIT 5, HEALTH NORMAL, SUDDEN DEATH OFF,
  // SELECT PIG OFF.
  expect(FIRST_FIELD_STATES).toEqual([1, 3, 2, 0, 0, 0])
  expect(TURN_TIMES[FIRST_FIELD_STATES[FieldRow.TurnTime]]).toBe(45)
  expect(FIRST_FIELD_STATES[FieldRow.SelectPig]).toBe(SelectPigRow.Off)
})

test('R3 a row steps forward and back, wrapping both ways', { tag: '@nodata' }, () => {
  // exe: 0x42BA4D..0x42BA5D — −1 from 0 gives count − 1; 0x42BA5F..0x42BA6C —
  // reaching the count gives 0. SELECT (0x42CAD7 → 0x42C834) and RIGHT
  // (0x42AAD5..0x42AAE3) step +1, LEFT −1 (0x42AC70..0x42AC7E).
  const turn = stepField(FIRST_FIELD_STATES, FieldRow.TurnTime, 1)
  expect(turn).toEqual([1, 4, 2, 0, 0, 0])
  expect(stepField(turn, FieldRow.TurnTime, -1)).toEqual(FIRST_FIELD_STATES)
  expect(stepped(FIRST_FIELD_STATES, FieldRow.TurnTime, 1, 3)[FieldRow.TurnTime]).toBe(0)
  expect(stepField(FIRST_FIELD_STATES, FieldRow.Health, -1)[FieldRow.Health]).toBe(HealthRow.Double)
  expect(stepped(FIRST_FIELD_STATES, FieldRow.DeathMatchLimit, 1, 7)[FieldRow.DeathMatchLimit]).toBe(0)
  for (const [row, count] of FIELD_ROW_STATES.entries()) {
    expect(stepped(FIRST_FIELD_STATES, row, 1, count)).toEqual(FIRST_FIELD_STATES)
    expect(stepped(FIRST_FIELD_STATES, row, -1, count)).toEqual(FIRST_FIELD_STATES)
  }
  // The drawn value follows: TURN TIME 60 is fetext 312.
  expect(rows(on(LevelItem.LevelSetup), turn)[FieldRow.TurnTime].value?.text).toBe(312)
})

test('R4 nothing but the cold start writes the first-time values; NEW GAME puts HEALTH alone back', { tag: '@nodata' }, () => {
  // exe: 0x41AA70 is called by the front end's entry only in its modes 0 and
  // 3 (0x426EF6, 0x426F1A); 0x426CE0's callers are the cold start (0x47DFEA,
  // mode 0) and the return from a battle (0x47E82E), which pushes 3 only in
  // DEMO MODE (0x47E817..0x47E821) — a skirmish comes back in mode 2 and keeps
  // the rows. The state is the screen's own (ui/levelSelect.ts); here, that the
  // NEW GAME writer touches HEALTH and nothing else.
  const set = [2, 0, 8, HealthRow.Half, 3, SelectPigRow.On]
  // exe: 0x42CE5A — record 3's entry writes 0 into 0x52077C only.
  expect(newGameFields(set)).toEqual([2, 0, 8, HealthRow.Normal, 3, SelectPigRow.On])
})

test('R5 PIGS is read by the fielding; the setup reads the others', { tag: '@nodata' }, () => {
  // PIGS' own spec is unit/multiPlayerFielding.spec.ts (0x450ABB): 6 − sides at
  // NORMAL, one fewer at −1, one more at +1.
  expect(FIRST_FIELD_STATES[FieldRow.Pigs]).toBe(1)
})

test('R6 TURN TIME sets a multi-player turn; a game of one plays its level\'s', { tag: '@nodata' }, () => {
  // exe: 0x4309AD..0x4309D8 — `{10, 20, 30, 45, 60, 99}[byte 0x5207B1]`, times
  // 100 into `[game+0x488]` (0x4309F8..0x430A01).
  expect(TURN_TIMES).toEqual([10, 20, 30, 45, 60, 99])
  expect(battleTurnSeconds('BOOM', 2, 2)).toBe(30)
  expect(battleTurnSeconds('ICE', 4, 5)).toBe(99)
  // exe: 0x430862 → 0x4309DE..0x4309F1 — one side takes 0x4D1860's by its
  // campaign position, whatever the row: CAMP 99.
  expect(battleTurnSeconds('CAMP', 1, 0)).toBe(turnSecondsFor('CAMP'))
  expect(battleTurnSeconds('CAMP', 1, 0)).toBe(99)
  const thirty = stepped(FIRST_FIELD_STATES, FieldRow.TurnTime, -1, 1)
  expect(battleSetup(thirty, 2, 'BOOM').turnSeconds).toBe(30)
  const game = twoSides(2, { turnSeconds: battleSetup(thirty, 2, 'BOOM').turnSeconds })
  expect(game.turnSeconds).toBe(30)
  expect(game.timeLeft).toBe(30)
})

test('R7 HEALTH halves every pig\'s health, DOUBLE doubles it', { tag: '@nodata' }, () => {
  // exe: 0x430783..0x4307A6 — `[0x4D1008] = {2, 1, 4}[byte 0x52077C]`.
  expect(HEALTH_FACTORS).toEqual([2, 1, 4])
  expect(NORMAL_HEALTH).toBe(2)
  // exe: 0x466A6F..0x466AAB — `record hp × [0x4D1008] / 2` into `[pig+0x3B8]`
  // and the pig's health: the family grunt's 60 (0x466A8C, FIRST_FAMILY).
  expect(maxHealthFor(FIRST_FAMILY)).toBe(60)
  expect(startingHealth(FIRST_FAMILY, HEALTH_FACTORS[HealthRow.Normal])).toBe(60)
  expect(startingHealth(FIRST_FAMILY, HEALTH_FACTORS[HealthRow.Half])).toBe(30)
  expect(startingHealth(FIRST_FAMILY, HEALTH_FACTORS[HealthRow.Double])).toBe(120)
  // …the setup hands it to the battle, and every pig steps in on it.
  const half = stepField(FIRST_FIELD_STATES, FieldRow.Health, 1)
  const game = twoSides(2, { health: battleSetup(half, 2, 'BOOM').health })
  for (const pig of pigsOf(game)) expect(pig.health).toBe(maxHealthFor(pig.record) / 2)
  const double = stepField(FIRST_FIELD_STATES, FieldRow.Health, -1)
  for (const pig of pigsOf(twoSides(2, { health: battleSetup(double, 2, 'BOOM').health }))) {
    expect(pig.health).toBe(maxHealthFor(pig.record) * 2)
  }
})

test('R8 SUDDEN DEATH: at the first turn of its round every living pig drops to one point, once', { tag: '@nodata' }, () => {
  // exe: 0x430904..0x430933 — `{−1, 10, 20, 30}[byte 0x52077D]`, the round
  // into `[game+0x418]` with `[game+0x414]` = 1, only with more than one side
  // (0x430862..0x430869).
  expect(SUDDEN_DEATH_ROUNDS).toEqual([null, 10, 20, 30])
  expect(suddenDeathFor(0, 2)).toBe(SUDDEN_DEATH_OFF)
  expect(suddenDeathFor(1, 2)).toBe(10)
  expect(suddenDeathFor(3, 4)).toBe(30)
  expect(suddenDeathFor(1, 1)).toBe(SUDDEN_DEATH_OFF)
  // exe: 0x497329..0x497340 — an equality on the round, so once.
  expect(strikesAt(9, 10)).toBe(false)
  expect(strikesAt(10, 10)).toBe(true)
  expect(strikesAt(11, 10)).toBe(false)
  expect(strikesAt(10, SUDDEN_DEATH_OFF)).toBe(false)

  // The battle: two sides, SUDDEN DEATH 10, a pig hurt and one dead.
  const ten = stepField(FIRST_FIELD_STATES, FieldRow.SuddenDeath, 1)
  const game = twoSides(2, { suddenDeath: battleSetup(ten, 2, 'BOOM').suddenDeath })
  expect(game.suddenDeath).toBe(10)
  const [hurt, dead] = pigsOf(game)
  hurt.health = 7.5
  dead.health = 0
  const core = { game, roundLatch: createRoundLatch(), training: false, emit: () => undefined } as unknown as BattleCore
  const sides = game.players.length
  /** One handover: `NextPlayer` counts it (0x4965F9..0x496613), then the
   * turn's top (0x496E00). */
  const turn = (): void => {
    game.endTurn()
    core.roundLatch.handedOver(game.handovers, sides)
    roundStrip(core)
  }
  // exe: 0x48F81B..0x48F82A — the round is the handovers over the sides; up to
  // the last turn of round 9 nothing happens.
  for (let handovers = 1; handovers < 10 * sides; handovers++) turn()
  expect(roundOf(game.handovers, sides)).toBe(9)
  expect(hurt.health).toBe(7.5)
  // exe: 0x497344 → 0x496CD0 → 0x499270 — at round 10's first turn every pig
  // of every side with health above nothing is written 0x80.
  turn()
  expect(game.handovers).toBe(10 * sides)
  expect(hurt.health).toBe(ONE_POINT)
  expect(dead.health).toBe(0)
  for (const pig of pigsOf(game).slice(2)) expect(pig.health).toBe(ONE_POINT)
  // …once: a pig healed after it keeps what it was healed to.
  hurt.health = 40
  for (let handovers = 10 * sides + 1; handovers <= 12 * sides; handovers++) turn()
  expect(hurt.health).toBe(40)
  // The respawn's one point after it is unit/deathMatch.spec.ts's (0x46731D).
})

test('R8 the strike touches every pig with health left, whatever it is doing', { tag: '@nodata' }, () => {
  // exe: 0x49927F..0x499286 — `[pig+0x4C] > 0` → 0x80; nothing else tested.
  const game = twoSides(2)
  const [a, b] = pigsOf(game)
  a.health = 0.25
  b.health = -3
  strikeSuddenDeath(game)
  expect(a.health).toBe(ONE_POINT)
  expect(b.health).toBe(-3)
})

test('R9 the defect: HEALTH reaches a game of one, the campaign\'s, and only NEW GAME puts it back', { tag: '@nodata' }, () => {
  // exe: 0x430780 runs on every way into a battle (0x47E298), one side
  // included; the setup's arm for more than one side holds the rest
  // (0x430862..0x430869).
  const half = stepField(FIRST_FIELD_STATES, FieldRow.Health, 1)
  const campaign = battleSetup(half, 1, 'TRENCH')
  expect(campaign.health).toBe(HEALTH_FACTORS[HealthRow.Half])
  expect(campaign.suddenDeath).toBe(SUDDEN_DEATH_OFF)
  expect(campaign.selectPig).toBe(false)
  expect(campaign.turnSeconds).toBe(turnSecondsFor('TRENCH'))
  // exe: 0x42CE5A — NEW GAME's SELECT TEAM entry writes NORMAL; LOAD GAME
  // passes no writer of 0x52077C (frontend/custom-level-options.md § An exe
  // defect), so a loaded campaign keeps HALF.
  expect(battleSetup(newGameFields(half), 1, 'TRENCH').health).toBe(NORMAL_HEALTH)
})
