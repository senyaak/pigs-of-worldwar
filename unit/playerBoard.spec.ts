// Where the PLAYER screen's board writes its lines (ui/playerBoard.ts): every
// top the exe's, walked by the title printer's kind-5 arm from its own box
// (`frontend/player-screen.md` § The BOARD's words, in the disasm repo).
import { test, expect } from '@playwright/test'

import {
  BOARD_BOX,
  BOARD_LINE,
  BOARD_NUDGE,
  ICON_RISE,
  boardBox,
  boardCentre,
  missionRows,
  pigRows,
  sidePigRows
} from '../src/renderer/src/ui/playerBoard'

test('the board is its own box, top 334, centred on 332', { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md § The BOARD's words, 0x4288F4..0x42890A —
  // `0x430E00(344, 572, 375, 300)`, nothing added to the width; through the
  // scalers 0x41ADB0/0x41ADD0 that is x 215, y 334, 234 wide.
  expect(BOARD_BOX).toEqual({ x: 344, y: 572, width: 375, height: 300 })
  expect(boardBox()).toEqual({ left: 215, top: 334, width: 234 })
  // exe: mode 2 (0x428911) centres across the box.
  expect(boardCentre()).toBe(332)
})

test('the pen walks 17 a line and 2 a /S, and an icon stands 2 up', { tag: '@nodata' }, () => {
  // exe: 0x431AC0 adds CHARS2's 16 and its spacing of 1 (text/notes.md);
  // 0x431C10 adds 2 per /S; 0x431D2A blits an icon at the line's y − 2.
  expect(BOARD_LINE).toBe(17)
  expect(BOARD_NUDGE).toBe(2)
  expect(ICON_RISE).toBe(2)
})

test("a lit pig's lines stand at 336, 361, 378, 397 and 418", { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md § The BOARD's words, the table — the
  // tokens `/S/0 %d/N/S/S` (0x428924), `/S/S` and the name (0x428978,
  // 0x4289A7), the class (0x4289E7), `/S%s/0 %u/N/S` (0x428A1A..0x428A54),
  // `/S/1 %d   /2 %d/N` (0x428A59..0x428A8B): pens 2, 27, 44, 63, 84.
  expect(pigRows(true)).toEqual({ tokens: 336, name: 361, rank: 378, promote: 397, counts: 418 })
})

test('a pig with no way out has no PROMOTE line, and its counts move up into it', { tag: '@nodata' }, () => {
  // exe: 0x428A0F..0x428A17 skips the promote string when the class's way
  // count `[0x4D29A8 + class]` is zero, so the counts' `/S` lands at pen 63.
  expect(pigRows(false)).toEqual({ tokens: 336, name: 361, rank: 378, promote: null, counts: 397 })
})

test('START MISSION lit: a blank line, NEXT MISSION = at 374 and the name at 391', { tag: '@nodata' }, () => {
  // exe: 0x428AB7 a line with nothing on it, fetext 247 (0x428AC7), a line
  // (0x428ACE), then the name (0x428B6E): pens 40 and 57; a `/N` inside the
  // name is one more line, 74.
  expect(missionRows(1)).toEqual({ tokens: 336, caption: 374, name: [391] })
  expect(missionRows(2)).toEqual({ tokens: 336, caption: 374, name: [391, 408] })
})

test("#693: a MULTI-PLAYER side's lit pig: its name at 338, its class at 355, its counts at 374", { tag: '@nodata' }, () => {
  // exe: frontend/player-screen.md § The BOARD's words — with more teams than
  // one no tokens are printed (0x428916) and no price (0x4289F3): `/S/S` and
  // the name (0x428978), a line, the class, a line, the counts' `/S`
  // (0x428A59): pens 4, 21, 40.
  expect(sidePigRows()).toEqual({ name: 338, rank: 355, counts: 374 })
})
