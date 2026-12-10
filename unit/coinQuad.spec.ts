// The frontend's COIN quad held to the exe's numbers (ui/particles/coin.ts).
// Every number is read in `frontend/coins.md` § The quad (disasm repo, the
// 2026-12-09 re-read of the draw 0x419950 and of `_d3d.dll`'s path for
// flags 0x51) at the address beside it.
import { test, expect } from '@playwright/test'

import { COIN_SIZE, coinQuad } from '../src/renderer/src/ui/particles/coin'

test('the coin is a 40 px square: 0x28 is its whole width', { tag: '@nodata' }, () => {
  // exe: 0x419980 loads 0x28, stored as the record's width (+0x08, 0x419985)
  // and height (+0x0C, 0x419989); _d3d.dll 0x1000F292..0x1000F2B6 halves
  // each under flag 0x10 to put the corners at x - 20 and x + 20.
  expect(COIN_SIZE).toBe(40)
})

test('a coin at the pile stands centred at (313, 358)', { tag: '@nodata' }, () => {
  // exe: the centre is (x - 10, 2(y - 10)) (0x419953..0x419972, the added
  // [0x51AC58]/[0x51AC5C] never written, so 0); the pile (323, 189) puts it
  // at (313, 358) (frontend/coins.md § The quad, "Its places"); the corners
  // 20 either side (0x1000F292..0x1000F2B6).
  expect(coinQuad(323, 189)).toEqual({ left: 293, top: 338, size: 40 })
})

test("an award's coin is born above the screen's top", { tag: '@nodata' }, () => {
  // exe: an award starts at (320 + rand%200, -20), centre y -60
  // (frontend/coins.md § The quad, "Its places"): its bottom edge at -40.
  const quad = coinQuad(320, -20)
  expect(quad.left + quad.size / 2).toBe(310)
  expect(quad.top + quad.size / 2).toBe(-60)
  expect(quad.top + quad.size).toBe(-40)
})
