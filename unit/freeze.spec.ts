// PHASE 002 (domain) — the FREEZE bit, the card of a missed turn, and the blue
// heart. Pure, no Electron.
//
// The exe's shape (`weapons/gas.md` § FREEZE in the disasm repo): bit 2 of the
// status word, NO timer; its one reader that decides anything is
// `Pig::CanTakeTurn`, and a pig that cannot act makes its side miss the turn —
// mode 3, ">S MISSES A TURN!", up to 498 hundredths, cut by a key past 200.
// The per-turn pass thaws it, and so does any heal. The wiring through a whole
// battle is e2e/002/freeze.spec.ts.

import { test, expect } from '@playwright/test'

import { createFreeze } from '../src/lib/game/freeze'
import {
  MISSED_TURN_FLOOR_SECONDS,
  MISSED_TURN_SECONDS,
  cutMissedTurn,
  missTurn,
  missedTurnOver
} from '../src/lib/game/missedTurn'
import { HeartTint, heartTintOf } from '../src/lib/game/heartTint'
import { NO_PAIRS, modeOf, readControls, verbOf } from '../src/lib/game/controls'
import type { Held, Situation } from '../src/lib/game/controls'
import { STILL_STICK } from '../src/lib/game/stick'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'

const pigAt = (id = 1): Pig =>
  ({
    id,
    name: 'SCOUT',
    index: 0,
    health: 75,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

test('the bit goes on once, and a refresh is silent', { tag: '@nodata' }, () => {
  const heard: BattleEvent[] = []
  const freeze = createFreeze((event) => heard.push(event), () => 0, false)
  const pig = pigAt()
  expect(freeze.frozen(pig)).toBe(false)
  freeze.afflict(pig)
  freeze.afflict(pig)
  // exe: weapons/gas.md § FREEZE, 0x4779FA — every touch ORs bit 2 in; it is
  // one bit, so a second touch changes nothing.
  expect(freeze.frozen(pig)).toBe(true)
  expect(heard.filter((one) => one.kind === 'frozen')).toEqual([{ kind: 'frozen', pig: pig.id }])
  // …and the bit costs nothing by itself: no points, no clip (0x46A7C0 is its
  // one deciding reader, and it touches neither).
  expect(pig.health).toBe(75)
})

test('the per-turn pass thaws it on its first go; a heal thaws it too', { tag: '@nodata' }, () => {
  const freeze = createFreeze(() => {}, () => 0, false)
  const pig = pigAt()
  freeze.afflict(pig)
  // exe: weapons/gas.md § FREEZE, 0x4703D2..0x470403 — the pass clears the bit
  // the first time it reaches the pig: there is no timer.
  freeze.turnStarted(pig)
  expect(freeze.frozen(pig)).toBe(false)
  // A pass over a pig that was never frozen leaves it as it was.
  freeze.turnStarted(pig)
  expect(freeze.frozen(pig)).toBe(false)
  // exe: 0x4680A6 — `Pig::Heal`'s tail zeroes the whole status word.
  freeze.afflict(pig)
  freeze.thaw(pig.id)
  expect(freeze.frozen(pig)).toBe(false)
  // …and another pig's bit is its own.
  const other = pigAt(2)
  freeze.afflict(other)
  freeze.thaw(pig.id)
  expect(freeze.frozen(other)).toBe(true)
})

test('R3 #495: under SELECT PIG the pass leaves the bit, and the round\'s thaw takes it off from the last touch', { tag: '@nodata' }, () => {
  let count = 7
  const freeze = createFreeze(() => {}, () => count, true)
  const pig = pigAt()
  freeze.afflict(pig)
  // exe: weapons/gas.md § What ends it, 0x4703C8..0x4703D0 — `[game+0x321]`
  // set jumps the pass's freeze arm.
  freeze.turnStarted(pig)
  expect(freeze.frozen(pig)).toBe(true)
  // exe: 0x496DCA — off once `[game+0x40C] >= [pig+0x3A8] + [game+0x344]`,
  // two sides here: not at the stamp plus one.
  count = 8
  freeze.roundThaw(count, 2)
  expect(freeze.frozen(pig)).toBe(true)
  // exe: 0x477A0D..0x477A1A — every touch stamps the count again, a refresh
  // included, so the round counts from the last one.
  freeze.afflict(pig)
  count = 9
  freeze.roundThaw(count, 2)
  expect(freeze.frozen(pig)).toBe(true)
  count = 10
  freeze.roundThaw(count, 2)
  expect(freeze.frozen(pig)).toBe(false)
  // The ordinary game's pass still thaws (0x4703D2..0x470403).
  const plain = createFreeze(() => {}, () => 0, false)
  plain.afflict(pig)
  plain.turnStarted(pig)
  expect(plain.frozen(pig)).toBe(false)
})

test('the card stays up 498 hundredths, and no key cuts it in its first 200', { tag: '@nodata' }, () => {
  // exe: weapons/gas.md § FREEZE, the arm 0x491004 — `cmp ecx,0xc8` at
  // 0x491079 gates the input, `[game+0x480]` = 498 the limit (0x491093).
  expect(MISSED_TURN_FLOOR_SECONDS).toBe(2)
  expect(MISSED_TURN_SECONDS).toBe(4.98)

  // Left alone it runs the full 498 hundredths and no frame less.
  const alone = missTurn(1)
  let frames = 0
  while (!missedTurnOver(alone, FRAME_SECONDS)) frames++
  expect(frames * FRAME_SECONDS).toBeLessThanOrEqual(MISSED_TURN_SECONDS)
  expect((frames + 1) * FRAME_SECONDS).toBeGreaterThan(MISSED_TURN_SECONDS)

  // A key at 1.96 s is turned away; one past two seconds ends it on the next step.
  const pressed = missTurn(1)
  for (let at = 0; at < 49; at++) expect(missedTurnOver(pressed, FRAME_SECONDS)).toBe(false)
  expect(cutMissedTurn(pressed)).toBe(false)
  expect(missedTurnOver(pressed, FRAME_SECONDS)).toBe(false)
  expect(missedTurnOver(pressed, FRAME_SECONDS)).toBe(false)
  expect(cutMissedTurn(pressed)).toBe(true)
  expect(missedTurnOver(pressed, FRAME_SECONDS)).toBe(true)
})

test('the heart: blue for the freeze, over the poison\'s green', { tag: '@nodata' }, () => {
  // exe: weapons/gas.md § FREEZE, 0x45A6C1..0x45A6DB — bit 2 is tested before
  // bit 8, index 2 (100,100,230) blue against index 3 green.
  expect(heartTintOf(true, false)).toBe(HeartTint.Frozen)
  expect(heartTintOf(true, true)).toBe(HeartTint.Frozen)
  expect(heartTintOf(false, true)).toBe(HeartTint.Poisoned)
  expect(heartTintOf(false, false)).toBe(HeartTint.Plain)
})

const still: Held = {
  walk: 0,
  turn: 0,
  walkKeys: false,
  pairs: NO_PAIRS,
  stick: STILL_STICK,
  aim: 0,
  sighting: false,
  idle: false,
  firing: false,
  fired: false
}

const at = (over: Partial<Situation> = {}): Situation => ({
  ending: false,
  pregame: false,
  dropping: false,
  missing: false,
  watching: false,
  starting: false,
  selecting: false,
  inventory: false,
  locked: false,
  charging: false,
  steering: false,
  armed: false,
  looking: false,
  sighting: false,
  downBarrel: false,
  ...over
})

test('while the card is up nothing drives, and any key offers to cut it', { tag: '@nodata' }, () => {
  // exe: 0x491085 — mode 3 takes any input but the pause bit; it drives nothing.
  const mode = modeOf(at({ missing: true, starting: true }))
  expect(mode).toBe('missing')
  expect(readControls(mode, { ...still, walk: 1, turn: 1, firing: true, fired: true })).toMatchObject({
    walk: 0,
    turn: 0,
    firing: false,
    fired: false
  })
  for (const action of ['jump', 'fire', 'skills', 'walkForward']) expect(verbOf(mode, action)).toBe('cutMissedTurn')
  // …and the mission's end is still over everything.
  expect(modeOf(at({ missing: true, ending: true }))).toBe('ending')
})
