// MULTI-PLAYER's four plates, tick by tick (ui/slotPlates.ts).
//
// Every table below is a line of what `frontend/multi-player-pieces.py` (disasm
// repo) prints: that script runs the exe's own spring 0x41FD30 and the draw
// block's arithmetic (`frontend/multi-player-pieces.md`). What the canvas shows
// is e2e/001/slot-plates.spec.ts.
import { test, expect } from '@playwright/test'

import { PlateArt, pictureTurn, plateBlits, slotPlates } from '../src/renderer/src/ui/slotPlates'
import type { Plate, SlotPlates } from '../src/renderer/src/ui/slotPlates'
import { DEFAULT_SLOTS, SlotState } from '../src/lib/game/multiPlayerSlots'
import type { SlotIndex, Slots } from '../src/lib/game/multiPlayerSlots'

const { Player, Cpu, Off } = SlotState
const { Chip, Pad } = PlateArt

/** Slot `at`'s plate after each of `ticks` ticks of `step`. */
function follow(plates: SlotPlates, at: SlotIndex, ticks: number, step: () => void): Plate[] {
  return Array.from({ length: ticks }, () => {
    step()
    return plates.plates()[at]
  })
}

/** The plates in place, as the screen stands. */
function atRest(slots: Slots): SlotPlates {
  const plates = slotPlates()
  plates.enter()
  for (let tick = 0; tick < 50; tick++) plates.tick(slots)
  return plates
}

const places = (plates: Plate[]): number[] => plates.map(({ x }) => x)

test('R4 the plates come in at once: a chip is home on tick 6, a gamepad on tick 7', { tag: '@nodata' }, () => {
  const arrival = (at: SlotIndex): Plate[] => {
    const plates = slotPlates()
    plates.enter()
    return follow(plates, at, 7, () => plates.tick(DEFAULT_SLOTS))
  }
  // exe: 0x41B954..0x41B989 — every plate starts at −250 with a chip on
  // (0x41B391), so a PLAYER's first tick changes the picture (0x424304).
  expect(arrival(0)).toEqual([-250, -150, -84, -44, -20, -6, 0].map((x) => ({ x, picture: Pad })))
  expect(arrival(1)).toEqual(arrival(0))
  expect(arrival(2)).toEqual([-150, -84, -44, -20, -6, 0, 0].map((x) => ({ x, picture: Chip })))
  // exe: 0x4242BD, 0x424309 — OFF asks for no picture: the plate stays out.
  expect(places(arrival(3))).toEqual(Array(7).fill(-250))
})

test('R5 a slot stepped to another picture goes out, changes it there and is back on tick 14', { tag: '@nodata' }, () => {
  const plates = atRest([Player, Player, Cpu, Cpu])
  const others = (): Plate[] => plates.plates().slice(1)
  const before = others()
  const asCpu = follow(plates, 0, 14, () => {
    plates.tick([Cpu, Player, Cpu, Cpu])
    // The other plates do not move.
    expect(others()).toEqual(before)
  })
  // exe: 0x4242AD..0x42432F — out to −250, a tick for the change, and home.
  expect(places(asCpu)).toEqual([-100, -166, -206, -230, -244, -250, -250, -152, -86, -46, -22, -8, -2, 0])
  expect(asCpu.map(({ picture }) => picture)).toEqual([...Array(6).fill(Pad), ...Array(8).fill(Chip)])
})

test('R5 a slot stepped to OFF goes out and stays, its last picture on it', { tag: '@nodata' }, () => {
  const plates = atRest([Cpu, Player, Cpu, Off])
  const gone = follow(plates, 0, 20, () => plates.tick([Off, Player, Cpu, Off]))
  // exe: 0x424309..0x42431A.
  expect(places(gone)).toEqual([-100, -166, -206, -230, -244, ...Array(15).fill(-250)])
  expect(gone.every(({ picture }) => picture === Chip)).toBe(true)
  // …and back as a PLAYER: the change first, then home on tick 7.
  const back = follow(plates, 0, 7, () => plates.tick([Player, Player, Cpu, Off]))
  expect(back).toEqual([-250, -150, -84, -44, -20, -6, 0].map((x) => ({ x, picture: Pad })))
})

test('R6 stepped back before it is out, the plate turns round where it is', { tag: '@nodata' }, () => {
  const plates = atRest(DEFAULT_SLOTS)
  const out = follow(plates, 0, 2, () => plates.tick([Cpu, Player, Cpu, Off]))
  expect(places(out)).toEqual([-100, -166])
  const back = follow(plates, 0, 8, () => plates.tick(DEFAULT_SLOTS))
  // exe: 0x4242DB..0x4242F3 — the picture is still the wanted one, so the
  // spring goes home with the speed it has: the script's Slot, stepped so.
  expect(back).toEqual([-108, -60, -30, -12, -2, 2, 1, 0].map((x) => ({ x, picture: Pad })))
})

test('R7 the leave takes every plate off the screen by tick 3, the pictures still', { tag: '@nodata' }, () => {
  const plates = atRest([Player, Player, Cpu, Cpu])
  const turned = plates.blits().filter(({ art }) => art !== PlateArt.Plate)
  for (const x of [-120, -198, -244, -272, -288, -298, -302, -301, -300, -300]) {
    plates.leave()
    // exe: 0x42570A — all four to −300.
    expect(places(plates.plates())).toEqual([x, x, x, x])
    // exe: 0x4256ED..0x42571A — neither the pictures nor their turn change.
    const pictures = plates.blits().filter(({ art }) => art !== PlateArt.Plate)
    expect(pictures).toEqual(turned.map((blit) => ({ ...blit, x: blit.x + x })))
    // On tick 3, −244, nothing reaches the screen.
    if (x <= -244) expect(plates.blits().every((blit) => blit.x + blit.width <= 0)).toBe(true)
  }
})

test('coming in again starts from off the screen', { tag: '@nodata' }, () => {
  const plates = atRest(DEFAULT_SLOTS)
  plates.enter()
  // exe: 0x41B391..0x41B3A3, 0x41B954..0x41B989; the phase is cleared too.
  expect(plates.plates()).toEqual(Array(4).fill({ x: -250, picture: Chip }))
  expect(plates.blits()[2]).toEqual({ art: Chip, inset: 2, x: -250 + 109, y: 128, width: 62, height: 50 })
})

test('R3 the pictures turn: 62 wide to 53 and back, twice in a round', { tag: '@nodata' }, () => {
  // exe: 0x41D0AE..0x41D1CA at 70 a tick of 4096 (0x424331..0x42435E), ticks
  // 1..59 as the script prints them: left edge, width, the top's pixel.
  const widths = [
    61, 61, 61, 60, 59, 58, 57, 56, 55, 55, 54, 53, 53, 53, 53, 53, 53, 54, 54, 55, 56, 57, 58, 59, 60, 60, 61, 61, 61, 61,
    61, 61, 60, 59, 58, 58, 57, 56, 55, 54, 54, 53, 53, 53, 53, 53, 54, 54, 55, 56, 57, 58, 59, 60, 60, 61, 61, 61, 61
  ]
  const lefts = [
    110, 110, 110, 110, 111, 111, 112, 112, 113, 113, 113, 114, 114, 114, 114, 114, 114, 113, 113, 113, 112, 112, 111, 111, 110, 110, 110, 110, 110, 110,
    110, 110, 110, 111, 111, 111, 112, 112, 113, 113, 113, 114, 114, 114, 114, 114, 113, 113, 113, 112, 112, 111, 111, 110, 110, 110, 110, 110, 110
  ]
  const tops = [
    0, 1, 0, 1, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0,
    -1, 0, -1, 0, -1, -1, 0, -1, -1, -1, 0, 0, 0, 0, 0, 0, 0, -1, -1, 0, 0, -1, -1, 0, -1, 0, -1, 0, 0
  ]
  expect(pictureTurn(0)).toEqual({ left: 109, width: 62, top: 0 })
  const plates = slotPlates()
  plates.enter()
  for (let tick = 1; tick <= 59; tick++) {
    plates.tick(DEFAULT_SLOTS)
    const turn = { left: lefts[tick - 1], width: widths[tick - 1], top: tops[tick - 1] }
    expect(pictureTurn((70 * tick) % 4096), `tick ${tick}`).toEqual(turn)
    // All together, off the one phase; the plates' own boxes keep their size.
    const drawn = plates.blits()
    for (const slot of [0, 1, 2, 3]) {
      const [squeezed, plate, picture] = drawn.slice(3 * slot)
      expect([squeezed.width, plate.width, picture.width]).toEqual([40, 203, turn.width])
    }
  }
})

test('R1 R2 at rest each plate is at x 8 with its picture in the window', { tag: '@nodata' }, () => {
  const plates = ([Pad, Pad, Chip, Chip] as const).map((picture): Plate => ({ x: 0, picture }))
  const drawn = plateBlits(plates, pictureTurn(0))
  for (const [slot, y] of [114, 192, 270, 348].entries()) {
    expect(drawn.slice(3 * slot, 3 * slot + 3)).toEqual([
      // exe: 0x41D256 — the whole plate squeezed to 40, at x −32.
      { art: PlateArt.Plate, inset: 0, x: -32, y, width: 40, height: 78 },
      // exe: 0x41D1ED — the plate itself, 203 × 78.
      { art: PlateArt.Plate, inset: 0, x: 8, y, width: 203, height: 78 },
      // exe: 0x41D1D3 — the picture from its (2, 2) on, about x 140, 14 under
      // the plate's top, 50 tall, and on top of it (0x418489).
      { art: plates[slot].picture, inset: 2, x: 109, y: y + 14, width: 62, height: 50 }
    ])
  }
})
