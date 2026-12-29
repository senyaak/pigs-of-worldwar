// PHASE 002 (domain) — a joystick's main stick as the exe's two analogue
// bytes. Pure, no Electron: the device half (`renderer/src/input/pad.ts`) and
// the controller's step (`lib/game/stick.ts`).
//
// Every number is the exe's, read in `frontend/analog-input.md` (the disasm
// repo), and cited beside its assertion.

import { test, expect } from '@playwright/test'

import {
  PadBit,
  STILL_STICK,
  passStick,
  readStick,
  stickByte,
  stickIsDpad,
  stillPair
} from '../src/lib/game/stick'
import type { ControlMode } from '../src/lib/game/controls'
import { directInputAxis, firstPad } from '../src/renderer/src/input/pad'

/** A browser axis all the way through the exe's two steps. */
const byteOf = (axis: number): number => stickByte(directInputAxis(axis))

test('R1: the stick at rest in its dead centre gives two zero bytes', { tag: '@nodata' }, () => {
  // exe: frontend/analog-input.md, 0x44C81B, 0x44C842 — DirectInput's dead
  // zone of 5000: the middle half of the travel reads as the centre.
  for (const axis of [0, 0.25, -0.25, 0.5, -0.5]) {
    expect(directInputAxis(axis)).toBe(0)
    expect(byteOf(axis)).toBe(0)
  }
  // exe: 0x45D953..0x45D981 — strictly inside ±2048 of what DirectInput
  // reports is 0 too.
  expect(stickByte(2047)).toBe(0)
  expect(stickByte(-2047)).toBe(0)
  // …so a stick just past DirectInput's dead zone is still at rest:
  // 0.52 is 4% of the remaining travel, about 1300 of 32767.
  expect(byteOf(0.52)).toBe(0)
  expect(readStick(0, 0, false)).toEqual({ bytes: [0, 0, 0, 0], bits: 0 })
})

test('R1: a full push is 127, just past the dead centre is 8', { tag: '@nodata' }, () => {
  // exe: 0x45D985..0x45D9F5 — clamped to ±30000, scaled v × 127 / 30000
  // toward zero: full right 127, full left −127.
  expect(byteOf(1)).toBe(127)
  expect(byteOf(-1)).toBe(-127)
  // exe: 0x45D985..0x45D9BF — the last few per cent of DirectInput's range
  // (30000 of 32767) are already full.
  expect(stickByte(30000)).toBe(127)
  expect(stickByte(32767)).toBe(127)
  expect(stickByte(-32768)).toBe(-127)
  // exe: 0x45D9C3..0x45D9F5 — 2048 × 127 / 30000 = 8.67, toward zero 8: a
  // byte is 0 or 8..127 in size.
  expect(stickByte(2048)).toBe(8)
  expect(stickByte(-2048)).toBe(-8)
  // exe: 0x45D9C3..0x45D9F5 — half of the clamp, 15000 × 127 / 30000 = 63.5 → 63.
  expect(stickByte(15000)).toBe(63)
  expect(stickByte(-15000)).toBe(-63)
})

test('R1: byte 0 is X, byte 1 is Y, bytes 2 and 3 are always 0', { tag: '@nodata' }, () => {
  // exe: 0x45D9F0..0x45DA02 — X in byte 0, Y in byte 1, 0 above.
  expect(readStick(32767, -32768, false).bytes).toEqual([127, -127, 0, 0])
  expect(readStick(-32768, 32767, true).bytes).toEqual([-127, 127, 0, 0])
  expect(readStick(15000, 2048, false).bytes).toEqual([63, 8, 0, 0])
  expect(STILL_STICK).toEqual([0, 0, 0, 0])
})

test('R1: last pass\'s bytes are kept beside this pass\'s', { tag: '@nodata' }, () => {
  // exe: frontend/analog-input.md § The answer in one table — `[game+0x44C]`
  // is `[game+0x444]` one pass late; both cleared on a new battle
  // (0x48F196, 0x48F1A2).
  const pair = stillPair()
  expect(pair).toEqual({ now: [0, 0, 0, 0], last: [0, 0, 0, 0] })
  passStick(pair, [127, 0, 0, 0])
  expect(pair).toEqual({ now: [127, 0, 0, 0], last: [0, 0, 0, 0] })
  passStick(pair, [8, -63, 0, 0])
  expect(pair).toEqual({ now: [8, -63, 0, 0], last: [127, 0, 0, 0] })
})

test('R2: with flag 0 a push is the direction key\'s bit', { tag: '@nodata' }, () => {
  // exe: 0x45DA0B..0x45DA43 — X < 0 sets bit 4, X > 0 bit 8, Y < 0 bit 1,
  // Y > 0 bit 2: the walk keys' own bits.
  expect(PadBit).toMatchObject({ Up: 1, Down: 2, Left: 4, Right: 8 })
  expect(readStick(-32768, 0, true).bits).toBe(4)
  expect(readStick(32767, 0, true).bits).toBe(8)
  expect(readStick(0, -32768, true).bits).toBe(1)
  expect(readStick(0, 32767, true).bits).toBe(2)
  expect(readStick(-32768, -32768, true).bits).toBe(4 | 1)
  // exe: 0x45D953..0x45D981 — the dead centre sets no bit either.
  expect(readStick(2047, -2047, true).bits).toBe(0)
  // exe: 0x45DA0B — with flag 1 the stick sets no bit.
  expect(readStick(-32768, 32767, false).bits).toBe(0)
})

test('R2: the modes the exe passes flag 0 are the ones the stick is the d-pad in', { tag: '@nodata' }, () => {
  // exe: 0x490498..0x490547 — flag 0 in modes 1 START OF GAME (the opening
  // drop), 2 END OF GAME, 4 START OF TURN, 8 PAUSE MODE and 10 MENU MODE (the
  // skill menu, 0x492A7B); 1 in every other, NORMAL and PIG SELECTION included.
  const dpad: ControlMode[] = ['dropping', 'ending', 'starting', 'inventory']
  const play: ControlMode[] = ['battle', 'sights', 'throwView', 'charging', 'steering', 'armed', 'locked']
  for (const mode of dpad) expect(stickIsDpad(mode, false), mode).toBe(true)
  for (const mode of play) expect(stickIsDpad(mode, false), mode).toBe(false)
  // The pause is mode 8, whatever set it froze.
  for (const mode of play) expect(stickIsDpad(mode, true), mode).toBe(true)
})

test('R3: the first pad that answers is the one used', { tag: '@nodata' }, () => {
  // exe: 0x426D4E..0x426D70 — indices 0..7 probed in order, the first that
  // answers stored; none answering stores −1.
  expect(firstPad([null, { connected: true }, { connected: true }])).toBe(1)
  expect(firstPad([{ connected: false }, null, { connected: true }])).toBe(2)
  expect(firstPad([{ connected: true }, { connected: true }])).toBe(0)
  expect(firstPad([null, null, null, null])).toBe(null)
  // exe: 0x426D4E..0x426D62 — nothing past index 7 is probed.
  const nine = [...Array(8).fill(null), { connected: true }]
  expect(firstPad(nine)).toBe(null)
})
