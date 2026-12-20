// Where a frontend screen's items are printed at rest (ui/itemBox.ts): the
// records of the one table at 0x4C1728 and the items' own origin, which the
// update writes per kind (`frontend/title-origin.md` § Who writes the origin,
// in the disasm repo).
import { test, expect } from '@playwright/test'

import { ItemKind, itemBoxes } from '../src/renderer/src/ui/itemBox'

test('SELECT TEAM and MULTI-PLAYER: eight rows from x 379', { tag: '@nodata' }, () => {
  // exe: 0x424131 — kind 2 takes the whole stretch, 80 units, off the items'
  // origin. Records 5..12 (0x4C1778): x 687, y 369..647, w 180 + 80, so
  // 429 − 50 = 379, and the tops as frontend/single-player-chain.md folds them.
  expect(itemBoxes(ItemKind.Team)).toEqual(
    [216, 238, 261, 286, 308, 331, 355, 378].map((y) => ({ x: 379, y, width: 162 }))
  )
})

test('a confirm box: YES at 325 and NO at 393', { tag: '@nodata' }, () => {
  // exe: 0x42477E — kind 12 takes the whole stretch off too. Records 59 and 60
  // (0x4C1AD8): (600, 658) and (710, 658), w 10 + 80.
  expect(itemBoxes(ItemKind.Confirm)).toEqual([
    { x: 325, y: 385, width: 56 },
    { x: 393, y: 385, width: 56 }
  ])
})

test('CAREER PATH: the four names share one box, (209, 373) 237 wide', { tag: '@nodata' }, () => {
  // exe: 0x423E97 — the update's head leaves kind 13's share at 0. Records
  // 61..64 (0x4C1AF8), all (335, 638), w 300 + 80: the title's own column.
  expect(itemBoxes(ItemKind.Career)).toEqual(
    Array.from({ length: 4 }, () => ({ x: 209, y: 373, width: 237 }))
  )
})

test('CONTROLLER SETUP: labels at 175 and keys at 331, with no −25', { tag: '@nodata' }, () => {
  // exe: 0x423E97 — kind 15's share is the same 0. Records 66..71 at x 280 and
  // 72..77 at x 530 (0x4C1B48), y 250 stepping 85, w 270 + 80.
  const tops = [146, 196, 245, 295, 345, 395]
  expect(itemBoxes(ItemKind.Controls)).toEqual([
    ...tops.map((y) => ({ x: 175, y, width: 218 })),
    ...tops.map((y) => ({ x: 331, y, width: 218 }))
  ])
})

test('VOLUME CONTROL: the rows start at x 208, with no −25', { tag: '@nodata' }, () => {
  // exe: 0x425048 — kind 7's update writes the items' x as 0 itself. Records
  // 35..38 (0x4C1958): x 334, y 542 / 587 / 637 / 687, w 250 + 80.
  expect(itemBoxes(ItemKind.Volume)).toEqual([317, 343, 372, 402].map((y) => ({ x: 208, y, width: 206 })))
})

test('the machine alone keeps the −25', { tag: '@nodata' }, () => {
  // exe: 0x423EB2 — kind 1 takes half the stretch, 40 units. Records 1..4
  // (0x4C1738): x 528, y 329 / 398 / 468 / 537, w 205 + 80, folded in
  // frontend/words-and-boxes.md.
  expect(itemBoxes(ItemKind.Machine)).toEqual([192, 232, 273, 314].map((y) => ({ x: 305, y, width: 178 })))
})
