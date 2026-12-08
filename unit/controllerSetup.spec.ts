// CONTROLLER SETUP's rules (lib/game/controllerSetup.ts).
//
// Every number asserted here is read out of the exe; the comment beside each
// says where (`frontend/controller-setup.md` in the disasm repo, and the
// addresses).

import { test, expect } from '@playwright/test'

import {
  CLICK,
  ROLL,
  ROWS,
  ROW_LABEL_TEXT,
  SETUP_TITLE,
  SetupVerb,
  WINDOW,
  blinkTick,
  captureRead,
  enterSetup,
  freshSetup,
  setupMove,
  setupSelect,
  shownRows
} from '../src/lib/game/controllerSetup'
import { defaultBindings } from '../src/lib/game/controlBindings'

test('the strings are record 41 own: title 145, rows 349..360', { tag: '@nodata' }, () => {
  // exe: frontend/menus.js, record 41 — title 145 CONTROLLER SETUP; the drawer
  // prints row r as 0x15D + r (0x42DF3F).
  expect(SETUP_TITLE).toBe(145)
  expect(ROW_LABEL_TEXT).toBe(0x15d)
  // exe: twelve rows (0x42A15C clamps to 11), six shown (0x428113, lit − 5).
  expect(ROWS).toBe(12)
  expect(WINDOW).toBe(6)
})

test('UP and DOWN clamp, click1 and Indu013 on each; LEFT and RIGHT click alone', { tag: '@nodata' }, () => {
  const state = freshSetup()
  // exe: 0x42A140(−1) at the top: clamped to 0 (0x42A14F), both sounds still
  // play (0x42A163, 0x42A177), sounds 4 and 17 at 100.
  expect(setupMove(state, SetupVerb.Up)).toEqual([CLICK, ROLL])
  expect(state.lit).toBe(0)
  expect(CLICK).toEqual({ name: 'CLICK1', gain: 1 })
  expect(ROLL).toEqual({ name: 'INDU013', gain: 1 })
  // exe: LEFT and RIGHT pass 0 (0x42AA17, 0x42ABB7): no move, click1 only.
  expect(setupMove(state, SetupVerb.Right)).toEqual([CLICK])
  expect(setupMove(state, SetupVerb.Left)).toEqual([CLICK])
  expect(state.lit).toBe(0)
  for (let i = 0; i < 20; i++) setupMove(state, SetupVerb.Down)
  // exe: clamped to 11, no wrap (0x42A15C).
  expect(state.lit).toBe(11)
})

test('the window keeps the light: top = min(top, lit), then at least lit − 5', { tag: '@nodata' }, () => {
  const state = freshSetup()
  for (let i = 0; i < 5; i++) setupMove(state, SetupVerb.Down)
  // exe: 0x4280FA..0x42811E — row 5 still fits under top 0.
  expect(shownRows(state)).toEqual([0, 1, 2, 3, 4, 5])
  setupMove(state, SetupVerb.Down)
  expect(shownRows(state)).toEqual([1, 2, 3, 4, 5, 6])
  for (let i = 0; i < 10; i++) setupMove(state, SetupVerb.Down)
  expect(shownRows(state)).toEqual([6, 7, 8, 9, 10, 11])
  setupMove(state, SetupVerb.Up)
  expect(state.top).toBe(6)
  // exe: the navigation zeroes the lit row and not the window (0x42DD97): back
  // on the screen, row 0 is lit above the window until the first move.
  enterSetup(state)
  expect(state.lit).toBe(0)
  expect(shownRows(state)).toEqual([6, 7, 8, 9, 10, 11])
  setupMove(state, SetupVerb.Down)
  expect(shownRows(state)).toEqual([1, 2, 3, 4, 5, 6])
})

test('the lit label blinks: hidden 11 ticks, shown 10', { tag: '@nodata' }, () => {
  const state = freshSetup()
  // exe: 0x42DF0E..0x42DF2A — down one a draw, back to 10 below −10, the label
  // printed only while the counter is below 0.
  const shown = Array.from({ length: 42 }, () => blinkTick(state))
  expect(shown.slice(0, 10).every(Boolean)).toBe(true) // −1 .. −10
  expect(shown.slice(10, 21).some(Boolean)).toBe(false) // 10 .. 0
  expect(shown.slice(21, 31).every(Boolean)).toBe(true)
})

test('the capture: the latch waits for no key down, then the lowest code is stored', { tag: '@nodata' }, () => {
  const state = freshSetup()
  const bindings = defaultBindings()
  // exe: nothing is read until SELECT arms it (0x42CB02, 0x418381).
  expect(captureRead(state, bindings, [0x2d], 0)).toBe(false)
  setupMove(state, SetupVerb.Down) // BACK, row 1
  setupSelect(state)
  expect(state.armed).toBe(true)
  // exe: the latch is 1 when the exe starts (0x4C1F88 in .data): the RETURN
  // that armed it, still down, is swallowed (0x42E150 → 0x42E1B7).
  expect(captureRead(state, bindings, [0x1c], 0)).toBe(false)
  expect(bindings.keys[1]).toBe(0xd0)
  // A read with no key down lets it go…
  expect(captureRead(state, bindings, [], 0)).toBe(false)
  // …and a key with a button stores nothing (0x42E165..0x42E16B).
  expect(captureRead(state, bindings, [0x2d], 0x01)).toBe(false)
  expect(captureRead(state, bindings, [], 0)).toBe(false)
  // exe: the lowest-numbered key down is the one stored (0x42E177..0x42E187),
  // and the store disarms (0x42E1D6) and sets the latch (0x42E1E0).
  expect(captureRead(state, bindings, [0x2e, 0x2d], 0)).toBe(true)
  expect(bindings.keys[1]).toBe(0x2d)
  expect(state.armed).toBe(false)
  expect(state.latch).toBe(true)
})

test('a button on FORWARD..RIGHT is refused and the capture stays armed', { tag: '@nodata' }, () => {
  const state = freshSetup()
  const bindings = defaultBindings()
  setupSelect(state)
  captureRead(state, bindings, [], 0)
  // exe: 0x42E270 returns before it disarms: the next key is still taken.
  expect(captureRead(state, bindings, [], 0x04)).toBe(false)
  expect(state.armed).toBe(true)
  expect(captureRead(state, bindings, [0x11], 0)).toBe(true)
  expect(bindings.keys[0]).toBe(0x11)
  // …and on ACTION a button is taken (0x42E2B3).
  for (let i = 0; i < 4; i++) setupMove(state, SetupVerb.Down)
  setupSelect(state)
  captureRead(state, bindings, [], 0)
  expect(captureRead(state, bindings, [], 0x04)).toBe(true)
  expect(bindings.pad[4]).toBe(0x04)
  expect(state.armed).toBe(false)
})
