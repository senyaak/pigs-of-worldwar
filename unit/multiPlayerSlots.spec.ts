// MULTI-PLAYER's four slots: who plays each, how a key steps one, and what DONE
// makes of them (lib/game/multiPlayerSlots.ts; issue #693 R1, R6). Every value
// asserted is the exe's, cited beside it (`frontend/multi-player-slots.md`,
// `frontend/multi-player-setup.md` in the disasm repo).

import { test, expect } from '@playwright/test'

import {
  DEFAULT_SLOTS,
  SlotState,
  fielded,
  packSlots,
  sidesOf,
  startable,
  stepSlot
} from '../src/lib/game/multiPlayerSlots'

const { Player, Cpu, Off } = SlotState

test('R1: the slots start A PLAYER, B PLAYER, C CPU, D OFF', { tag: '@nodata' }, () => {
  // exe: 0x41AA77..0x41AAAB writes 0, 0, 1, 2 into the dwords 0x520784..
  // 0x520790 (frontend/multi-player-slots.md).
  expect(DEFAULT_SLOTS).toEqual([Player, Player, Cpu, Off])
})

test('R1: a step goes PLAYER > CPU > OFF and round, and back the other way', { tag: '@nodata' }, () => {
  // exe: 0x42B738..0x42B757 — the slot becomes (state + n + 3) mod 3, n +1 for
  // SELECT and RIGHT (0x42C82E, 0x42AAE3), −1 for LEFT (0x42AC7E).
  expect(stepSlot(DEFAULT_SLOTS, 0, 1)).toEqual([Cpu, Player, Cpu, Off])
  expect(stepSlot(DEFAULT_SLOTS, 2, 1)).toEqual([Player, Player, Off, Off])
  expect(stepSlot(DEFAULT_SLOTS, 3, 1)).toEqual([Player, Player, Cpu, Player])
  expect(stepSlot(DEFAULT_SLOTS, 0, -1)).toEqual([Off, Player, Cpu, Off])
  expect(stepSlot(DEFAULT_SLOTS, 3, -1)).toEqual([Player, Player, Cpu, Cpu])
  // Nothing handed in is written to.
  expect(DEFAULT_SLOTS).toEqual([Player, Player, Cpu, Off])
})

test('R6: DONE refuses fewer than two slots not OFF, or no PLAYER', { tag: '@nodata' }, () => {
  // exe: 0x42BFCD..0x42BFD8 — the count of slots not OFF under 2, or of PLAYER
  // slots under 1, plays sound 0x15 and goes nowhere (0x42C08D).
  expect(startable([Player, Off, Off, Off])).toBe(false)
  expect(startable([Cpu, Cpu, Cpu, Cpu])).toBe(false)
  expect(startable([Off, Off, Off, Off])).toBe(false)
  expect(startable([Player, Cpu, Off, Off])).toBe(true)
  expect(startable([Off, Off, Cpu, Player])).toBe(true)
  expect(startable(DEFAULT_SLOTS)).toBe(true)
})

test('R6: the slots not OFF close up into A, B, … in their order', { tag: '@nodata' }, () => {
  // exe: 0x42BFE9..0x42C02D copies every slot not OFF down in order and fills
  // the rest with OFF.
  expect(packSlots([Off, Cpu, Off, Player])).toEqual([Cpu, Player, Off, Off])
  expect(packSlots([Player, Off, Player, Off])).toEqual([Player, Player, Off, Off])
  expect(sidesOf([Off, Cpu, Off, Player])).toEqual([Cpu, Player])
})

test('R6: the player count is every slot not OFF, a CPU slot included', { tag: '@nodata' }, () => {
  // exe: DONE adds one per slot not OFF (0x42BFB6).
  expect(fielded([Player, Player, Off, Off])).toBe(2)
  expect(fielded([Player, Cpu, Cpu, Off])).toBe(3)
})
