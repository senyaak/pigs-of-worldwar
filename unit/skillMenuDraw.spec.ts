// The skill menu on the screen: where it stands picture by picture as it
// slides in and out, its frame of twenty pieces, its cells and its caption.
//
// `skills/menu-draw.md` in the disasm repo; every number below is cited beside
// its assertion. lib/game/menuSlide.ts steps the weapon slot's counter, the
// aim dial's picture runs it (lib/game/aimDial.ts), ui/skillMenuLayout.ts
// places the pieces. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { DialPlace, dialPicture, newAimDial } from '../src/lib/game/aimDial'
import type { AimDial, DialFeed } from '../src/lib/game/aimDial'
import { UNLIMITED } from '../src/lib/game/inventory'
import { SKILL } from '../src/lib/game/skills'
import {
  captionOf,
  captionPoint,
  cellPoint,
  cellShown,
  countDigit,
  countPoint,
  framePieces,
  halfToned,
  highlightPoint,
  menuPlace,
  shownAmount
} from '../src/renderer/src/ui/skillMenuLayout'

const W = 640
const H = 480

/** The local player's pig on foot, the menu up or shut. */
const feed = (menu: boolean): DialFeed => ({ skill: null, place: DialPlace.Foot, aim: 0, local: true, menu })

/** The frame's left edge on each of `n` pictures, or null where nothing drew. */
const frameLefts = (dial: AimDial, n: number, menu: boolean): Array<number | null> => {
  const out: Array<number | null> = []
  for (let k = 0; k < n; k++) {
    dialPicture(dial, feed(menu))
    const counter = dial.slot.drawn
    out.push(counter === null ? null : menuPlace(W, H, counter).frameLeft)
  }
  return out
}

test('R1: the menu slides in over five pictures through the table 0x4D1954, and out over five', { tag: '@nodata' }, () => {
  const dial = newAimDial()
  // Shut and never opened: nothing is drawn (0x459250..0x459256).
  expect(frameLefts(dial, 2, false)).toEqual([null, null])

  // exe: skills/menu-draw.md § The slide — the counter from 0x13 drops 4 a
  // picture (0x45927D) to 15, 11, 7, 3 and then 0 (0x45928E); the table read
  // backwards, [0x4D1954 − 4·counter], gives 5, 10, 70, 90, 100 %, and the
  // frame stands trunc(312·v/100) in from the right edge (0x4592E0..0x45930E).
  expect(frameLefts(dial, 7, true)).toEqual([W - 15, W - 31, W - 218, W - 280, W - 312, W - 312, W - 312])

  // exe: shut, the counter climbs 4 a picture from 0 (0x459500) to 4, 8, 12,
  // 16, and at 0x14 is set to 0x13 (0x459536): 87, 65, 5, 2, 0 %. Then the
  // panel clears the slot (0x459AA1) and nothing more is drawn.
  expect(frameLefts(dial, 7, false)).toEqual([W - 271, W - 202, W - 15, W - 6, W, null, null])
})

test('R1: a menu shut before it came all the way in vanishes at once and resumes from there', { tag: '@nodata' }, () => {
  const dial = newAimDial()
  expect(frameLefts(dial, 2, true)).toEqual([W - 15, W - 31])
  // exe: shut with the slot clear — the panel put 0 back into [HUD+0xCA4]
  // until the counter reached 0 (0x459280, 0x459AA1) — draws nothing and
  // keeps the counter (0x459250..0x459256).
  expect(frameLefts(dial, 3, false)).toEqual([null, null, null])
  // exe: open again, the counter goes on from 11: 7, 3, 0.
  expect(frameLefts(dial, 3, true)).toEqual([W - 218, W - 280, W - 312])
})

test('R1: another side\'s pass draws no menu', { tag: '@nodata' }, () => {
  const dial = newAimDial()
  // exe: 0x45920B — only the local player's side reaches the draw.
  dialPicture(dial, { ...feed(true), local: false })
  expect(dial.slot.drawn).toBeNull()
})

test('R3: the frame is 5 × 4 FACETIMS pieces of 64 px at W − 312, 107 above the middle', { tag: '@nodata' }, () => {
  const place = menuPlace(W, H, 0)
  // exe: top = [g+0x458] − 0x6B (0x459316..0x459323), 240 − 107.
  expect(place.top).toBe(133)
  const pieces = framePieces(place, W)
  // exe: four rows of five (0x4594AC, 0x4594B6) at left + 64·column,
  // top + 64·row (0x459430..0x45945D), texture [g+0x404] + 5·(row + 1) +
  // column: FACETIMS entries 5..24, wepn01..wepn20.
  expect(pieces).toHaveLength(20)
  expect(pieces[0]).toEqual({ name: 'wepn01', x: 328, y: 133 })
  expect(pieces[4]).toEqual({ name: 'wepn05', x: 584, y: 133 })
  expect(pieces[6]).toEqual({ name: 'wepn07', x: 392, y: 197 })
  expect(pieces[19]).toEqual({ name: 'wepn20', x: 584, y: 325 })
})

test('R3: a piece at the right edge or past it is not drawn, nor a frame whose left edge is there', { tag: '@nodata' }, () => {
  // exe: 0x459443..0x45944B skips a piece whose x is at W or more; at 15 % in
  // (counter 15) only the first column, x W − 15, is short of it.
  expect(framePieces(menuPlace(W, H, 15), W).map((piece) => piece.name)).toEqual(['wepn01', 'wepn06', 'wepn11', 'wepn16'])
  // exe: 0x45941B — at 0 % (counter 19) the left edge is W: no frame.
  expect(framePieces(menuPlace(W, H, 19), W)).toEqual([])
})

test('R3: the icons stand four by four from W − 309, the highlight 15 left and 11 up of its icon', { tag: '@nodata' }, () => {
  const place = menuPlace(W, H, 0)
  // exe: the cells' left edge is W − trunc(309·v/100) (0x459670..0x4596A1).
  expect(place.cellsLeft).toBe(331)
  // exe: columns +0x10, +0x58, +0x9D, +0xE5 and rows +0x19, +0x47, +0x75,
  // +0xA4 (0x459567..0x4595A1); a cell is row·4 + column (0x4596E5..0x459707).
  expect(cellPoint(place, 0)).toEqual({ x: 347, y: 158 })
  expect(cellPoint(place, 3)).toEqual({ x: 560, y: 158 })
  expect(cellPoint(place, 4)).toEqual({ x: 347, y: 204 })
  expect(cellPoint(place, 15)).toEqual({ x: 560, y: 297 })
  // exe: the highlight at column x − 15, row y − 11 (0x4599FA..0x459A16).
  expect(highlightPoint(place, 5)).toEqual({ x: 331 + 0x58 - 15, y: 133 + 0x47 - 11 })
  // exe: a count at x − 2 of its icon (0x459851).
  expect(countPoint(place, 0)).toEqual({ x: 345, y: 158 })
  // exe: nothing for skill 0 or 0x43 and up, nor at x W or more (0x459714..0x45972B).
  expect(cellShown(place, 0, 0, W)).toBe(false)
  expect(cellShown(place, 0, 0x43, W)).toBe(false)
  expect(cellShown(place, 0, SKILL.GRENADE, W)).toBe(true)
  expect(cellShown(menuPlace(W, H, 15), 0, SKILL.GRENADE, W)).toBe(false)
})

test('#1444 R1 WHEN a cell has a count THEN it is that digit of smlfont.bmp, 9 for more, and none for unlimited', { tag: '@nodata' }, () => {
  // exe: the rectangle (6·d, 0, 6·d + 6, 10) of the strip (0x45989E..0x4598B6).
  expect(countDigit(3)).toEqual({ x: 18, y: 0, width: 6, height: 10 })
  // exe: 0x45982A skips an amount below 0 and no other: none left is a 0.
  expect(countDigit(0)).toEqual({ x: 0, y: 0, width: 6, height: 10 })
  expect(countDigit(UNLIMITED)).toBeNull()
  // exe: 0x4597E5..0x4597F2 — over 9 is 9.
  expect(countDigit(12)).toEqual({ x: 54, y: 0, width: 6, height: 10 })
  expect(countDigit(12)).toEqual(countDigit(9))
})

test('#1444 R2 WHEN a cell has none left THEN its icon is half-toned, and no other', { tag: '@nodata' }, () => {
  // exe: 0x4597FD..0x45980B — the amount as shown 0, or 0x15F.
  expect(halfToned(0)).toBe(true)
  expect(halfToned(0x15f)).toBe(true)
  for (const amount of [1, 9, 12, UNLIMITED]) expect(halfToned(amount), `${amount}`).toBe(false)
})

test('R2: the caption reads the name and X with the amount, 9 for more, the name alone for unlimited', { tag: '@nodata' }, () => {
  // exe: "%u X%d" (0x4CF9E8) with the amount as shown (0x459386..0x45939B).
  expect(captionOf({ skill: SKILL.GRENADE, amount: 3 }, 'GRENADE')).toEqual({ text: 'GRENADE X3', grey: false })
  // exe: an amount over 9 shows as 9 (0x459334..0x459348).
  expect(captionOf({ skill: SKILL.GRENADE, amount: 12 }, 'GRENADE')).toEqual({ text: 'GRENADE X9', grey: false })
  // exe: "%u" (0x4CF9F0) for −1, and white: −1 is neither 0 nor 0x15F (0x4593A3..0x4593C5).
  expect(captionOf({ skill: SKILL.SKIP_TURN, amount: UNLIMITED }, 'SKIP TURN')).toEqual({ text: 'SKIP TURN', grey: false })
  // exe: grey (128, 128, 128) for 0 (0x4593C7..0x4593DA).
  expect(captionOf({ skill: SKILL.GRENADE, amount: 0 }, 'GRENADE')).toEqual({ text: 'GRENADE X0', grey: true })
  // exe: 0x15F is kept as it stands, and greyed (0x459340, 0x4593A7).
  expect(shownAmount(0x15f)).toBe(0x15f)
  expect(captionOf({ skill: SKILL.GRENADE, amount: 0x15f }, 'GRENADE')).toEqual({ text: 'GRENADE X351', grey: true })
  // exe: no caption for a cell with no skill (0x45934D).
  expect(captionOf({ skill: 0, amount: 0 }, 'NONE')).toBeNull()
})

test('R2: the caption starts 25 in from the frame and 215 below its top, and slides with it', { tag: '@nodata' }, () => {
  // exe: origin left + 0x19, top + 0xD7 (0x4593E1..0x4593FB), left-aligned.
  expect(captionPoint(menuPlace(W, H, 0))).toEqual({ x: 353, y: 348 })
  expect(captionPoint(menuPlace(W, H, 7))).toEqual({ x: W - 218 + 25, y: 348 })
})
