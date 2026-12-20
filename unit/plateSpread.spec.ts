// PHASE 002 — where the name plates stand: over the pig, or beside it with an
// arrow back where they would cover another pig or another plate.
//
// `scanner/plate-spread.md` in the disasm repo, every number below from it.
// lib/game/plateSpread.ts. Pure, no Electron.

import { test, expect } from '@playwright/test'

import { PlatePlace, placePlates } from '../src/lib/game/plateSpread'
import type { PlacedPlate, PlatedPig } from '../src/lib/game/plateSpread'

const SCREEN = { width: 640, height: 480 }
/** exe: 0x459D6D — a pig is a square of 0x2C880 over its depth: 40 here. */
const FAR = 0x2c880 / 40
const pig = (x: number, y: number, depth = FAR): PlatedPig => ({ x, y, depth })

/** Every plate by the pig it is of. */
const byPig = (pigs: PlatedPig[], spread = true): PlacedPlate[] =>
  placePlates(pigs, SCREEN, spread).sort((a, b) => a.pig - b.pig)

test('a plate alone stands centred over its pig, 70 wide and 48 tall, and is never moved', { tag: '@nodata' }, () => {
  // exe: 0x459D9F..0x459DCC — x less 35, the bottom on the top of the square.
  expect(byPig([pig(320, 240)])).toEqual([
    { pig: 0, place: PlatePlace.Home, x: 285, y: 240 - 20 - 48, pointer: null }
  ])
  // The nearer the pig, the bigger its square and the higher its plate.
  expect(byPig([pig(320, 240, FAR / 2)])[0].y).toBe(240 - 40 - 48)
  // exe: 0x459E35..0x45A029 — both tests sit inside the walk over the others: one
  // half off the screen stays there.
  expect(byPig([pig(10, 30)])[0]).toMatchObject({ place: PlatePlace.Home, x: -25, y: -38 })
})

test('a plate over another pig goes to the first clear place beside its own, with the arrow on that side', { tag: '@nodata' }, () => {
  // The second pig stands just over the first, under the first one's plate.
  const [moved, still] = byPig([pig(320, 300), pig(320, 240, FAR + 1)])
  // exe: 0x459ED2..0x459EF5 — word 1, right and up: half the square and 5 over,
  // 73 up, the two lines in the top 48 of the 78.
  expect(moved).toEqual({
    pig: 0,
    place: PlatePlace.RightUp,
    x: 320 + 20 + 5,
    y: 300 - 73,
    // exe: 0x45A34D..0x45A36E — under the lines, at the box's left, as it ships.
    pointer: { x: 345, y: 300 - 73 + 48, mirrored: false, flipped: false }
  })
  expect(still.place).toBe(PlatePlace.Home)
})

test('the four places are tried right up, left up, left down, right down', { tag: '@nodata' }, () => {
  // One pig over the first takes its home, and each further one the place it
  // would have gone to next.
  const over = pig(320, 240, FAR + 1)
  const rightUp = pig(400, 260, FAR + 2)
  const leftUp = pig(240, 260, FAR + 3)
  const leftDown = pig(240, 350, FAR + 4)
  const rightDown = pig(400, 350, FAR + 5)
  const one = pig(320, 300)
  // exe: 0x459EFA..0x459F18 — left and up, the arrow mirrored at the right end.
  expect(byPig([one, over, rightUp])[0]).toMatchObject({
    place: PlatePlace.LeftUp,
    x: 320 - 20 - 75,
    y: 300 - 73,
    pointer: { x: 225 + 70 - 44, y: 275, mirrored: true, flipped: false }
  })
  // exe: 0x459F20..0x459F3E and 0x45A3A1..0x45A3DF — left and down: the arrow in
  // the box's top 30, turned both ways, the lines 30 down.
  expect(byPig([one, over, rightUp, leftUp])[0]).toMatchObject({
    place: PlatePlace.LeftDown,
    x: 225,
    y: 300 - 5 + 30,
    pointer: { x: 251, y: 295, mirrored: true, flipped: true }
  })
  // exe: 0x459F46..0x459F63 and 0x45A3C3 — right and down.
  expect(byPig([one, over, rightUp, leftUp, leftDown])[0]).toMatchObject({
    place: PlatePlace.RightDown,
    x: 345,
    y: 325,
    pointer: { x: 345, y: 295, mirrored: false, flipped: true }
  })
  // exe: 0x459F6B..0x459F97 — none clear: home, over the pig in the way, with no
  // arrow. The second pass finds no PLATE there and leaves it.
  expect(byPig([one, over, rightUp, leftUp, leftDown, rightDown])[0]).toMatchObject({ place: PlatePlace.Home, pointer: null })
})

test('two plates on each other come apart, the farther pig\'s moving first', { tag: '@nodata' }, () => {
  // Shoulder to shoulder: the plates overlap, the pigs' squares do not reach
  // either plate.
  const [near, far] = byPig([pig(300, 240), pig(360, 240, FAR + 1)])
  // exe: 0x459D3E the farthest is the first record; 0x45A098..0x45A2C4 the first
  // of home, right up, … that covers nothing.
  expect(far.place).toBe(PlatePlace.RightUp)
  expect(near.place).toBe(PlatePlace.Home)
})

test('with nothing clear a plate takes the place that covers least', { tag: '@nodata' }, () => {
  // A pig close to the camera, 440 across, has both places on the left and half
  // of home. One on the right has both places there, and its plate home's edge.
  const close = pig(80, 300, FAR / 11)
  const right = pig(365, 300, FAR - 1)
  const placed = byPig([pig(300, 300), close, right])[0]
  // exe: 0x45A10B..0x45A131 — covered: home 35 × 48 and 5 × 48, right up 40 × 25
  // and 65 × 48, the left two whole, right down only 40 × 25 of the pig.
  expect(placed.place).toBe(PlatePlace.RightDown)
})

test('the least covered place is taken without asking whether it is on the screen', { tag: '@nodata' }, () => {
  // exe: 0x45A10B..0x45A131 — home covers nothing but is off the top, and that
  // nothing is the least there is. The places beside it are off the top too or on
  // the pig close by.
  const placed = byPig([pig(500, 50), pig(320, 300, FAR / 11)])[0]
  expect(placed).toMatchObject({ place: PlatePlace.Home, y: 50 - 20 - 48 })
})

test('in MAP VIEW and the targeting view no plate moves and none has an arrow', { tag: '@nodata' }, () => {
  // exe: 0x459DFD..0x459E14 → 0x45A30D.
  const placed = byPig([pig(320, 300), pig(320, 250, FAR + 1), pig(325, 300, FAR + 2)], false)
  expect(placed.map((one) => [one.place, one.pointer])).toEqual([
    [PlatePlace.Home, null],
    [PlatePlace.Home, null],
    [PlatePlace.Home, null]
  ])
})

test('the nearest pig\'s plate is painted first and the farthest\'s last', { tag: '@nodata' }, () => {
  // exe: 0x45A30D..0x45A450 — from the last record to the first, farthest first.
  expect(placePlates([pig(100, 240, 900), pig(300, 240, 3000), pig(500, 240, 1500)], SCREEN, true).map((one) => one.pig)).toEqual([0, 2, 1])
})
