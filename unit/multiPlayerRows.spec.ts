// MULTI-PLAYER's six rows — record 16, kind 2 (lib/game/multiPlayerRows.ts).
//
// Every number asserted here is read out of the exe; the comment beside each
// says where (`frontend/multi-player-rows.md` in the disasm repo, and the
// addresses).

import { test, expect } from '@playwright/test'

import {
  MULTI_PLAYER_TITLE,
  MultiPlayerRow,
  ROW_COUNT,
  ROW_TEXT,
  SLOT_TEXT,
  SlotState,
  fielded,
  multiPlayerRows,
  startable
} from '../src/lib/game/multiPlayerRows'
import type { Slots } from '../src/lib/game/multiPlayerRows'
import { Shade } from '../src/lib/game/textShade'

const { Player, Cpu, Off } = SlotState

test('the strings are record 16 own: title 59, six items 60..65, slot words 330+state', { tag: '@nodata' }, () => {
  // exe: frontend/menus.js, record 16 (kind 2): title 59 MULTI-PLAYER over
  // TEAM A..D 60..63, DONE 64, NETWORK 65 — six items.
  expect(MULTI_PLAYER_TITLE).toBe(59)
  expect(ROW_COUNT).toBe(6)
  expect(ROW_TEXT + MultiPlayerRow.TeamA).toBe(60)
  expect(ROW_TEXT + MultiPlayerRow.Done).toBe(64)
  expect(ROW_TEXT + MultiPlayerRow.Network).toBe(65)
  // exe: the row drawer adds 0x14A to the slot's state (0x429325).
  expect(SLOT_TEXT).toBe(0x14a)
})

test('a TEAM row prints its slot word and a running number per word, never its label', { tag: '@nodata' }, () => {
  // exe: frontend/multi-player-rows.md — 0x42931F..0x42935A copies fetext
  // 330 + state; PLAYER bumps one counter (0x42935E), CPU another
  // (0x42939D), OFF appends nothing (0x42939B). The exe's defaults, A and B
  // PLAYER, C CPU, D OFF (0x41AA70), read PLAYER 1, PLAYER 2, CPU 1, OFF.
  const rows = multiPlayerRows([Player, Player, Cpu, Off], MultiPlayerRow.TeamA)
  expect(rows.map((row) => [row.text, row.number])).toEqual([
    [330, 1],
    [330, 2],
    [331, 1],
    [332, null],
    [64, null],
    [65, null]
  ])
  // The counters run down the rows in order, each word its own.
  expect(
    multiPlayerRows([Cpu, Player, Cpu, Player], MultiPlayerRow.TeamA)
      .map((row) => row.number)
      .slice(0, 4)
  ).toEqual([1, 1, 2, 2])
})

test('the counters start afresh every frame', { tag: '@nodata' }, () => {
  // exe: DONE's and NETWORK's arm zeroes both counters (0x42947E..0x429485)
  // after the TEAM rows have printed, so a frame drawn twice reads the same.
  const slots: Slots = [Player, Player, Off, Off]
  expect(multiPlayerRows(slots, 0)).toEqual(multiPlayerRows(slots, 0))
  expect(multiPlayerRows(slots, 0)[1].number).toBe(2)
})

test('the lit row is light and the rest plain', { tag: '@nodata' }, () => {
  // exe: kind 2's row arm, 0x429191..0x4291CA — (120, 120, 75) lit, mean 105,
  // light; (80, 80, 45) unlit, mean 68, plain (0x4317ED's rule).
  const rows = multiPlayerRows([Player, Player, Off, Off], MultiPlayerRow.Done)
  expect(rows.map((row) => row.shade)).toEqual([
    Shade.Plain,
    Shade.Plain,
    Shade.Plain,
    Shade.Plain,
    Shade.Lit,
    Shade.Plain
  ])
})

test('the four TEAM rows go dark while NETWORK is lit', { tag: '@nodata' }, () => {
  // exe: 0x4292F2..0x429312 — the record's lit row 5 sets (30, 30, 25), mean
  // 28, the dark shade, on every TEAM row.
  const rows = multiPlayerRows([Player, Player, Off, Off], MultiPlayerRow.Network)
  expect(rows.map((row) => row.shade)).toEqual([Shade.Dark, Shade.Dark, Shade.Dark, Shade.Dark, Shade.Plain, Shade.Lit])
})

test('DONE and NETWORK go dark unless one PLAYER and two slots not OFF', { tag: '@nodata' }, () => {
  // exe: 0x429422..0x429466 counts the slots not OFF and the PLAYER slots and
  // asks (30, 30, 25) for either row when PLAYER < 1 or not-OFF < 2 — the
  // same two counts DONE's select refuses on (0x42BFCD).
  const shades = (slots: Slots): Shade[] =>
    multiPlayerRows(slots, MultiPlayerRow.TeamA)
      .slice(MultiPlayerRow.Done)
      .map((row) => row.shade)
  expect(shades([Player, Player, Off, Off])).toEqual([Shade.Plain, Shade.Plain])
  expect(shades([Player, Cpu, Off, Off])).toEqual([Shade.Plain, Shade.Plain])
  expect(shades([Player, Off, Off, Off])).toEqual([Shade.Dark, Shade.Dark])
  expect(shades([Cpu, Cpu, Cpu, Cpu])).toEqual([Shade.Dark, Shade.Dark])
  expect(startable([Player, Off, Off, Off])).toBe(false)
  expect(startable([Off, Off, Cpu, Player])).toBe(true)
})

test('the player count is every slot not OFF, a CPU slot included', { tag: '@nodata' }, () => {
  // exe: frontend/multi-player-slots.md — DONE adds one per slot not OFF
  // (0x42BFB6).
  expect(fielded([Player, Player, Off, Off])).toBe(2)
  expect(fielded([Player, Cpu, Cpu, Off])).toBe(3)
})
