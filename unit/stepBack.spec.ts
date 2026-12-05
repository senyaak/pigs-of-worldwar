// PHASE 002 (domain) — the computer's step back, 0x44A9E0
// (lib/game/stepBack.ts). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { BEHIND, TurnBit, stepBack, turnCoin } from '../src/lib/game/stepBack'
import type { MapCells } from '../src/lib/game/mapCells'
import { tileOf } from '../src/lib/game/mapCells'

/** Every tile open, unless a test shuts one. */
const cellsWith = (shut: (tx: number, tz: number) => number): MapCells => ({ flags: shut, height: () => 0 })

/** A coin that must not be tossed. */
const untossed = (): TurnBit => {
  throw new Error('the coin was asked with the tile behind open')
}

test('#505 R2: the step back looks 768 straight behind the pig', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — 0x300 along the yaw
  // turned round (0x44AAF2..0x44AB16): BACK, 2, when that tile is open
  // (0x44AB80), BACK with `[ai+0x504]` when it is shut (0x44ABFE..0x44AC04).
  expect(BEHIND).toBe(0x300)
  // Facing +z at the origin, 768 behind is z −768, row 30 (tile 32 is z 0..511).
  const row = tileOf(-768)
  expect(row).toBe(30)
  const shutRow = cellsWith((_tx, tz) => (tz === row ? 0x80 : 0))
  expect(stepBack(cellsWith(() => 0), { x: 0, z: 0, heading: 0 }, true, untossed)).toEqual({ kind: 'back', turn: null })
  expect(stepBack(shutRow, { x: 0, z: 0, heading: 0 }, true, () => TurnBit.Right)).toEqual({ kind: 'back', turn: TurnBit.Right })
  // Facing +x, behind is −x: the same row is no longer in the way, column 30 is.
  expect(stepBack(shutRow, { x: 0, z: 0, heading: Math.PI / 2 }, true, untossed)).toEqual({ kind: 'back', turn: null })
  const shutColumn = cellsWith((tx) => (tx === 30 ? 0x40 : 0))
  expect(stepBack(shutColumn, { x: 0, z: 0, heading: Math.PI / 2 }, true, () => TurnBit.Left)).toEqual({
    kind: 'back',
    turn: TurnBit.Left
  })
})

test('#505 R2: water, a wall or a mine of its own and the step back re-thinks instead', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — with its second
  // argument 0, the pig's own tile water (types 4 and 0xB), a wall (bit 7) or
  // a mine (bit 6): a re-think with 2 (0x44A9F5..0x44AACC). With 1 it is not
  // tested (0x44A9EF).
  for (const flags of [0x04, 0x0b, 0x80, 0x40]) {
    const own = cellsWith((tx, tz) => (tx === 32 && tz === 32 ? flags : 0))
    expect(stepBack(own, { x: 10, z: 10, heading: 0 }, true, untossed)).toEqual({ kind: 'rethink' })
    expect(stepBack(own, { x: 10, z: 10, heading: 0 }, false, untossed)).toEqual({ kind: 'back', turn: null })
  }
})

test('#505 R2: the turn bit is a coin, 8 on an odd roll and 4 on an even one', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, the step back — `[ai+0x504]` from
  // `rand % 2` at each reset: 8 when not 0 (0x444494), 4 when 0 (0x4444A0).
  // Bit 4 is the LEFT key and bit 8 the RIGHT (ai/fire.md, 0x492BEF..0x492C8D).
  expect(TurnBit.Left).toBe(4)
  expect(TurnBit.Right).toBe(8)
  expect(turnCoin(0)).toBe(TurnBit.Left)
  expect(turnCoin(0.49)).toBe(TurnBit.Left)
  expect(turnCoin(0.5)).toBe(TurnBit.Right)
  expect(turnCoin(1)).toBe(TurnBit.Right)
})
