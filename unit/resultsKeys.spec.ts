// PHASE 002 (domain) — HOW THE PAGES AFTER A SKIRMISH ARE CLOSED, and where
// each way out leads (lib/game/resultsKeys.ts, issue #639 R6). Pure, no
// Electron. The exe's: `debrief/close-keys.md` in the disasm repo.

import { test, expect } from '@playwright/test'

import { wordHeld } from '../src/lib/game/boundControls'
import { defaultBindings } from '../src/lib/game/controlBindings'
import {
  ACTION_WORD,
  FIRE_WORD,
  PageExit,
  PageKey,
  keyDown,
  openPage,
  pageExit,
  pollControls
} from '../src/lib/game/resultsKeys'

test('R6: SPACE goes to the level select and ESC plays the same level again', { tag: '@nodata' }, () => {
  // exe: 0x47ED98..0x47EDDC — SPACE and ESC close the page and store their
  // codes; 0x4845AB..0x4845D9 — the page returns 0 for ESC off the network,
  // else 2; 0x47E70E — 0 replays the level, 2 goes to the level select.
  const space = keyDown(openPage(), PageKey.Space)
  expect(space).toEqual({ open: false, key: PageKey.Space })
  expect(pageExit(space.key, false)).toBe(PageExit.LevelSelect)
  const escape = keyDown(openPage(), PageKey.Escape)
  expect(escape).toEqual({ open: false, key: PageKey.Escape })
  expect(pageExit(escape.key, false)).toBe(PageExit.Replay)
  // On the network every way out continues (0x4845AB..0x4845D9).
  expect(pageExit(PageKey.Escape, true)).toBe(PageExit.LevelSelect)
})

test('R6: FIRE held closes as SPACE, ACTION held as ESC', { tag: '@nodata' }, () => {
  // exe: 0x48526D..0x485284 — bit 0x20 FIRE // SELECT closes as SPACE;
  // 0x485291..0x4852AB — else bit 0x10 ACTION closes as ESC.
  expect(pollControls(openPage(), true, true)).toEqual({ open: false, key: PageKey.Space })
  expect(pollControls(openPage(), false, true)).toEqual({ open: false, key: PageKey.Escape })
  expect(pollControls(openPage(), false, false)).toEqual(openPage())
})

test('R6: BACKSPACE does nothing, and refuses the pad’s ACTION after it', { tag: '@nodata' }, () => {
  // exe: 0x47EDF1..0x47EDFF — BACKSPACE stores 8 and leaves the page open;
  // 0x485295 — the poll refuses ACTION while 8 is stored. FIRE still closes.
  const backspace = keyDown(openPage(), PageKey.Backspace)
  expect(backspace).toEqual({ open: true, key: PageKey.Backspace })
  expect(pollControls(backspace, false, true)).toEqual(backspace)
  expect(pollControls(backspace, true, false)).toEqual({ open: false, key: PageKey.Space })
  // …and ESC's key-down still closes it.
  expect(keyDown(backspace, PageKey.Escape)).toEqual({ open: false, key: PageKey.Escape })
})

test('R6: a closed page takes nothing more', { tag: '@nodata' }, () => {
  // exe: 0x47ED88..0x47ED98, 0x485243 — both need [game+0x479] set.
  const closed = keyDown(openPage(), PageKey.Space)
  expect(keyDown(closed, PageKey.Escape)).toBe(closed)
  expect(pollControls(closed, false, true)).toBe(closed)
})

test('R6: the poll reads FIRE and ACTION through the bindings, SPACE and BACKSPACE and the pad’s 1 and 5 by default', { tag: '@nodata' }, () => {
  // exe: frontend/control-bindings.md, 0x482345..0x482432 — word 5 FIRE is
  // SPACE (0x39) and JOY BUTTON 1 (mask 1), word 4 ACTION is BACKSPACE (0x0E)
  // and JOY BUTTON 5 (mask 0x10); 0x45D74C..0x45DB55 — a word's bit is its
  // key down or its pad mask sharing a bit with the buttons.
  const bindings = defaultBindings()
  expect(wordHeld(bindings, FIRE_WORD, new Set([0x39]), 0)).toBe(true)
  expect(wordHeld(bindings, FIRE_WORD, new Set(), 0x01)).toBe(true)
  expect(wordHeld(bindings, ACTION_WORD, new Set([0x0e]), 0)).toBe(true)
  expect(wordHeld(bindings, ACTION_WORD, new Set(), 0x10)).toBe(true)
  expect(wordHeld(bindings, ACTION_WORD, new Set([0x39]), 0x01)).toBe(false)
})
