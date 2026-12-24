// PHASE 002 (domain) — WHAT ENDS THE CARD AT THE TOP OF A TURN (#1768): a key
// once half a second is past, or the time-out, and neither while a line of the
// sergeant's plays. A whole headless engine on flat ground; no installation.
//
// `turns/start-waits.md` § Mode 4, START OF TURN in the disasm repo, read whole
// (0x4910AB..0x4913B0). Two machines of a network battle under one line are
// `unit/networkLink.spec.ts`; the pass that follows the card is
// `unit/turnPass.spec.ts`.

import { test, expect } from '@playwright/test'

import { STEP_SECONDS } from '../src/lib/game/engine'
import { field, handOverTo } from './sargeField'
import type { Field } from './sargeField'

/** exe: 0x4912D7 — `cmp eax, 0x32`, hundredths since the turn was handed over
 * (0x48F688, `[game+0x4B8]`). */
const FLOOR = 0.5
/** exe: 0x4912EE — `[game+0x484]`, 998 hundredths. */
const TIME_OUT = 9.98
/** exe: turns/start-waits.md § What the computer answers in them, 0x44159F. */
const COMPUTER_ANSWERS = 1.5

/** The other side's turn just handed over: its card is up, and nothing of it is
 * past yet. */
const card = (options: Parameters<typeof field>[2] = {}): Field => {
  const on = field(1, 1, options)
  handOverTo(on, 1)
  expect(on.game.starting, 'START OF TURN stands').toBe(true)
  return on
}

/** Steps until `seconds` of battle are past, `each` called after every one. */
const run = (on: Field, seconds: number, each: () => void = () => {}): void => {
  for (let at = 1; at * STEP_SECONDS <= seconds; at++) {
    on.engine.update(STEP_SECONDS)
    each()
  }
}

/** The seconds the card stood from here, stepped to its end; `each` before every
 * step, as the controls are read. */
const stoodFor = (on: Field, each: () => void = () => {}): number => {
  let steps = 0
  while (on.game.starting) {
    if (steps * STEP_SECONDS > 30) throw new Error('the card never ended')
    each()
    if (!on.game.starting) break
    on.engine.update(STEP_SECONDS)
    steps++
  }
  return steps * STEP_SECONDS
}

test('R1 a key ends the card on the first step past half a second', { tag: '@nodata' }, () => {
  const on = card()
  const stood = stoodFor(on, () => on.engine.battle.beginTurn())
  // exe: 0x4912D7, 0x4912DA — `jbe`: not at 50 hundredths, but past them.
  expect(stood).toBeGreaterThan(FLOOR)
  expect(stood - STEP_SECONDS).toBeLessThanOrEqual(FLOOR + 1e-9)
})

test('R1 a key pressed and let go before that is dropped, not kept', { tag: '@nodata' }, () => {
  const on = card()
  run(on, 0.4)
  on.engine.battle.beginTurn()
  // exe: 0x4912DA → 0x491383 — under the floor the word is not looked at, and
  // the next step asks its own word (0x4912E0, `[game+0x440]`).
  run(on, 3)
  expect(on.game.starting).toBe(true)
})

test("R2 no key ends the card while the sergeant's line plays, and a key does once it is over", { tag: '@nodata' }, () => {
  const on = card()
  const full = on.game.timeLeft
  on.engine.battle.setSargeSpeaking(true)
  // exe: 0x4912FA..0x491308 — `0x43BB10()` = 3 leaves the mode as it is.
  run(on, 4, () => {
    on.engine.battle.beginTurn()
    expect(on.game.starting).toBe(true)
  })
  expect(on.game.timeLeft, 'the turn clock stands').toBe(full)
  on.engine.battle.setSargeSpeaking(false)
  // Nothing of those presses is kept: it takes a key of its own.
  run(on, 1)
  expect(on.game.starting).toBe(true)
  on.engine.battle.beginTurn()
  expect(on.game.starting).toBe(false)
})

test("R2 the time-out does not end it under his line, and ends it with no key as the line is over", { tag: '@nodata' }, () => {
  const on = card()
  on.engine.battle.setSargeSpeaking(true)
  // exe: 0x4912EE — past `[game+0x484]` the arm still comes to 0x491300.
  run(on, TIME_OUT + 2, () => expect(on.game.starting).toBe(true))
  on.engine.battle.setSargeSpeaking(false)
  on.engine.update(STEP_SECONDS)
  // exe: 0x4912EE..0x491366 — the elapsed time is over the time-out already.
  expect(on.game.starting).toBe(false)
})

test("R2 the computer's word waits for his line too", { tag: '@nodata' }, () => {
  const on = card({ computer: true })
  on.engine.battle.setSargeSpeaking(true)
  // exe: turns/start-waits.md § The sergeant's hold — on any side's turn: the
  // computer's 0x2000 is the same word `[game+0x440]`.
  run(on, COMPUTER_ANSWERS + 1, () => expect(on.game.starting).toBe(true))
  on.engine.battle.setSargeSpeaking(false)
  on.engine.update(STEP_SECONDS)
  expect(on.game.starting).toBe(false)
})

test("a pig's own line does not hold the card", { tag: '@nodata' }, () => {
  const on = card()
  // exe: speech/sarge-builder.md § What 0x43BB10 answers while it plays — 1 for a
  // pig's line (0x43BB75), 2 for the training instructor's (0x43BB67); the card
  // asks for 3 (0x491305).
  on.engine.battle.setSpeaking(true)
  expect(stoodFor(on, () => on.engine.battle.beginTurn())).toBeLessThan(FLOOR + 2 * STEP_SECONDS)
})

test('UNCHANGED with no key the card runs out at 998 hundredths', { tag: '@nodata' }, () => {
  const stood = stoodFor(card())
  // exe: 0x4912EE..0x4912F4.
  expect(stood).toBeGreaterThan(TIME_OUT)
  expect(stood - STEP_SECONDS).toBeLessThanOrEqual(TIME_OUT)
})

test("UNCHANGED the computer's card stands for a second and a half", { tag: '@nodata' }, () => {
  const stood = stoodFor(card({ computer: true }))
  expect(Math.abs(stood - COMPUTER_ANSWERS)).toBeLessThanOrEqual(2 * STEP_SECONDS)
})

test('UNCHANGED under SELECT PIG the selection opens once the card is over', { tag: '@nodata' }, () => {
  const on = card({ selectPig: true })
  expect(on.engine.battle.situation().selecting).toBe(false)
  run(on, FLOOR + 0.6)
  on.engine.battle.beginTurn()
  on.engine.update(STEP_SECONDS)
  // exe: 0x48FE4B..0x48FE61 — mode 5 in NORMAL's place.
  expect(on.game.starting).toBe(false)
  expect(on.engine.battle.situation().selecting).toBe(true)
})
