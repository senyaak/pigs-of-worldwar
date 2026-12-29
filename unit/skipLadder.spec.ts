// THE SKIP-TURN LADDER: a computer pig that keeps passing is handed crates.
//
// `skills/crate-makers.md` § The skip-turn ladder (0x496E00, 0x496EB7..0x4972F9)
// and `army/team-kind.md` (the gate at 0x496ED6 is the computer's side). The
// numbers below are the exe's literals; the remake's module is
// lib/game/skipLadder.ts and the crate it makes goes down through
// lib/game/scenery.ts, `handOut`.

import { test, expect } from '@playwright/test'

import { NO_BODY } from '../src/lib/game/body'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { amountOf, UNLIMITED } from '../src/lib/game/inventory'
import type { Slot } from '../src/lib/game/inventory'
import { createScenery } from '../src/lib/game/scenery'
import { createSkipLadder, pickupCap } from '../src/lib/game/skipLadder'
import type { LadderTurn, Rung, SkipLadder } from '../src/lib/game/skipLadder'

const SKIP_TURN = 65
const RIFLE = 7

const pigAt = (x: number, y: number, z: number): Pig =>
  ({ id: 3, health: 50, carrying: [], holding: null, body: NO_BODY, position: { x, y, z } }) as unknown as Pig

/** The computer's turn, an empty field, one player, the survival game. */
const OPEN: LadderTurn = { computer: true, pickups: 0, cap: pickupCap(1), scoreGame: false }

/** `passes` turns ended with SKIP TURN, then the next turn's start. */
const pass = (ladder: SkipLadder, pig: Pig, passes: number, turn: LadderTurn = OPEN): (Rung | null)[] => {
  const starts: (Rung | null)[] = []
  for (let i = 0; i < passes; i++) {
    ladder.used(pig.id, SKIP_TURN)
    starts.push(ladder.turnStarted(pig, turn))
  }
  return starts
}

test('four rungs: 4, 3, 3 and 2 passes in a row, and nothing past the fourth', { tag: '@nodata' }, () => {
  const ladder = createSkipLadder()
  const pig = pigAt(0, 0, 0)

  const first = pass(ladder, pig, 4)
  // exe: 0x496F1D — rung 0 and `[pig+0x1DA] == 4`; nothing before the fourth.
  expect(first.slice(0, 3)).toEqual([null, null, null])
  // exe: 0x496FD3..0x496FD9 — model 0x14, skill 0x1D (29 BAZOOKA), amount −1.
  expect(first[3]).toEqual({ skips: 4, skill: 29, amount: UNLIMITED })

  const second = pass(ladder, pig, 3)
  // exe: 0x49700B — rung 1 and a count of 3, the count zeroed by the rung before
  // (0x4971F1); 0x4970C5..0x4970C6 — skill 0x39 (57 SPECIAL OPS), amount `ebp` = 2.
  expect(second).toEqual([null, null, { skips: 3, skill: 57, amount: 2 }])

  const third = pass(ladder, pig, 3)
  // exe: 0x497109 — rung 2 and 3; 0x4971BF..0x4971C1 — 0x32 (50 JETPACK), −1.
  expect(third).toEqual([null, null, { skips: 3, skill: 50, amount: UNLIMITED }])

  const fourth = pass(ladder, pig, 2)
  // exe: 0x497207 — rung 3 and `ebp` = 2; 0x4972C0..0x4972C2 — 0x3A (58 AIR STRIKE), 5.
  expect(fourth).toEqual([null, { skips: 2, skill: 58, amount: 5 }])

  // exe: 0x4971FD..0x497201 — rung 4 has no test: however long it passes,
  // nothing more.
  expect(pass(ladder, pig, 20).every((one) => one === null)).toBe(true)
})

test('any other skill used puts the count back to nought', { tag: '@nodata' }, () => {
  const ladder = createSkipLadder()
  const pig = pigAt(0, 0, 0)
  expect(pass(ladder, pig, 3)).toEqual([null, null, null])
  // exe: 0x46964E — the attack routine zeroes `[pig+0x1DA]` for any skill but 65.
  ladder.used(pig.id, RIFLE)
  expect(ladder.turnStarted(pig, OPEN)).toBeNull()
  // …so four MORE passes are what the bazooka takes, counted from nothing.
  const again = pass(ladder, pig, 4)
  expect(again.slice(0, 3)).toEqual([null, null, null])
  expect(again[3]?.skill).toBe(29)
})

test('a pig of a side that is not the computer gets no crate however often it passes', { tag: '@nodata' }, () => {
  const ladder = createSkipLadder()
  const pig = pigAt(0, 0, 0)
  // exe: 0x496ED6 — the side's vtbl+0x18 against 2; `army/team-kind.md` reads
  // 2 as the computer and 0 / 1 as a human here or at another machine.
  const human: LadderTurn = { ...OPEN, computer: false }
  expect(pass(ladder, pig, 30, human).every((one) => one === null)).toBe(true)
})

test('in the score game the ladder is shut: no crate however often the computer passes', { tag: '@nodata' }, () => {
  const ladder = createSkipLadder()
  const pig = pigAt(0, 0, 0)
  // exe: 0x496EB7..0x496EBF — `[game+0x33D]` set jumps past the ladder to 0x497302
  // (`damage/respawn.md` § When it runs; a death match is the score game).
  const deathMatch: LadderTurn = { ...OPEN, cap: pickupCap(2), scoreGame: true }
  expect(pass(ladder, pig, 30, deathMatch).every((one) => one === null)).toBe(true)
})

test('the tests are equalities: a count that went past its mark while a gate was shut never matches', { tag: '@nodata' }, () => {
  const ladder = createSkipLadder()
  const pig = pigAt(0, 0, 0)
  // exe: 0x496EFD — fewer live pickups than `[game+0x42C]`; a full field shuts it.
  const full: LadderTurn = { ...OPEN, pickups: pickupCap(1) }
  expect(pass(ladder, pig, 4, full).every((one) => one === null)).toBe(true)
  // exe: 0x496F1D is `cmp …, 4; jne` — at five the rung-0 test fails for good.
  expect(pass(ladder, pig, 10).every((one) => one === null)).toBe(true)
})

test('a full hand or a full field shuts the ladder', { tag: '@nodata' }, () => {
  // exe: 0x496EEA — `cmp byte [pig+0x2E8], 0xF; jge`: fifteen slots and no crate.
  const ladder = createSkipLadder()
  const pig = pigAt(0, 0, 0)
  pig.carrying.push(...Array.from({ length: 15 }, (_, i): Slot => ({ skill: i + 1, amount: 1 })))
  expect(pass(ladder, pig, 4)[3]).toBeNull()
  pig.carrying.pop()
  // …and fourteen let the very next match through: four passes again from a
  // count the shut gate left at four (the count is only zeroed by a rung).
  const fresh = createSkipLadder()
  expect(pass(fresh, pig, 4)[3]?.skill).toBe(29)

  // exe: 0x48F168 — the game's constructor writes `[game+0x42C]` = 20; the
  // battle's setup writes 10 on its more-than-one-player branch (0x430862,
  // 0x430895).
  expect(pickupCap(1)).toBe(20)
  expect(pickupCap(2)).toBe(10)
  const crowded = createSkipLadder()
  expect(pass(crowded, pig, 4, { ...OPEN, pickups: 19 })[3]?.skill).toBe(29)
  const crowdedPair = createSkipLadder()
  expect(pass(crowdedPair, pig, 4, { ...OPEN, pickups: 10, cap: pickupCap(2) })[3]).toBeNull()
})

test("#1666 R6: the crate is made held, 2560 over the pig's body centre, and let go it comes down for the pig", { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const sent: { id: number; fromY: number; lift: number }[] = []
  const pig = pigAt(1200, -300, -800)
  const scenery = createScenery(
    [],
    false,
    false,
    () => pig,
    (id, fromY, lift) => sent.push({ id, fromY, lift }),
    () => -300,
    () => 0,
    (event) => heard.push(event),
    () => false
  )
  expect(scenery.alive()).toBe(0)
  scenery.handDown(29, UNLIMITED, pig.position, 8)

  // exe: 0x496FD9 — model 0x14, the art of CRATE1 (`skills/crate-makers.md`).
  const made = heard.find((event) => event.kind === 'crateMade')
  if (made?.kind !== 'crateMade') throw new Error('no crate was made')
  expect(made.name).toBe('CRATE1')
  // exe: 0x496F65..0x496FC3 — the constructor is handed the pig's body centre, 160
  // over its soles (0x479878); with a count (0x496FC8) it goes 0xA00 higher, not
  // drawn and out of the physics (0x46450D..0x464559).
  expect(scenery.heldAt(made.id)).toEqual({ x: 1200, y: -300 - 160 - 0xa00, z: -800 })
  expect(heard).toContainEqual({ kind: 'shown', id: made.id, visible: false })
  expect(scenery.remaining()).toEqual([])
  // exe: 0x464393 — a made pickup counts among the live ones.
  expect(scenery.alive()).toBe(1)
  expect(scenery.collect(pig)).toBeNull()

  // exe: 0x497353..0x497394 — the count it was given is the handovers' own.
  expect(scenery.handedOver(8)).toEqual([made.id])
  expect(sent).toEqual([{ id: made.id, fromY: -300 - 160, lift: 0xa00 }])
  // …and the touch hands over the skill as pushed, not through the crate table: 29,
  // unlimited.
  expect(scenery.metInPassing(pig, made.id, { descending: true, computer: true })).toBe(true)
  expect(amountOf(pig.carrying, 29)).toBe(UNLIMITED)
  expect(scenery.alive()).toBe(0)
})
