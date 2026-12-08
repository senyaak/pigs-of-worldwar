// MULTI-PLAYER's six rows — record 16, kind 2, SELECT TEAM's layout.
//
// The record is title 59 over six items, fetext 60..65: TEAM A..D (action
// 19), DONE (action 11) and NETWORK (action 1 to record 47)
// (`frontend/fifty-two-menus.md`, printed by `frontend/menus.js`). What each
// row PRINTS is kind 2's row drawer, record 16's own arm
// (`frontend/multi-player-rows.md`, 0x4292DA..0x429494):
//
// - a TEAM row prints its slot's word and never its label: fetext 330 + the
//   slot's state — PLAYER, CPU, OFF — and a PLAYER or a CPU slot gets its own
//   running number after it, counted down the rows (PLAYER 1, PLAYER 2, CPU 1);
// - DONE and NETWORK print their own items, 64 and 65.
//
// Which shade a row wears is the colour the drawer asks for, through the
// frontend's one rule (`lib/game/textShade.ts`).
//
// Pure: slots in, words out. No canvas, no fonts, no Electron.

import { shadeOf } from './textShade'
import type { Shade, TextColour } from './textShade'

/** fetext: MULTI-PLAYER, the record's title. */
export const MULTI_PLAYER_TITLE = 59

/** The six rows, top to bottom — record 16's items in their own order. */
export enum MultiPlayerRow {
  TeamA = 0,
  TeamB = 1,
  TeamC = 2,
  TeamD = 3,
  Done = 4,
  Network = 5
}
export const ROW_COUNT = 6

/** fetext: the record's first item, TEAM A; the rest follow it, 60..65. */
export const ROW_TEXT = 60

/** A slot's state, the dword the TEAM row's select steps (0x42B738..0x42B757). */
export enum SlotState {
  Player = 0,
  Cpu = 1,
  Off = 2
}
/** The four TEAM rows' slots, A..D — the four dwords at 0x520784. */
export type Slots = readonly [SlotState, SlotState, SlotState, SlotState]

/** fetext: a slot's word is 330 + its state — PLAYER, CPU, OFF (0x429325). */
export const SLOT_TEXT = 330

/** The colours kind 2's row drawer asks for: an unlit row, the lit one
 * (0x429191..0x4291CA), and the dark one record 16's arm asks for
 * (0x429300, 0x429454). */
export const UNLIT_COLOUR: TextColour = [80, 80, 45]
export const LIT_COLOUR: TextColour = [120, 120, 75]
export const DARK_COLOUR: TextColour = [30, 30, 25]

/** One row as the drawer prints it: a fetext id, the running number after it
 * (null for none), and the shade. */
export interface RowWords {
  text: number
  number: number | null
  shade: Shade
}

/** How many slots are not OFF — the battle's player count, a CPU slot
 * included (`frontend/multi-player-slots.md`, 0x42BFB6). */
export const fielded = (slots: Slots): number => slots.filter((slot) => slot !== SlotState.Off).length

/**
 * Whether the slots make a game: at least one PLAYER and at least two not
 * OFF. The drawer darkens DONE and NETWORK on the same two counts
 * (0x429422..0x42944A) that DONE's select refuses on (0x42BFCD).
 */
export const startable = (slots: Slots): boolean =>
  slots.some((slot) => slot === SlotState.Player) && fielded(slots) >= 2

/**
 * What the six rows print, with `lit` the lit row.
 *
 * The colours are the drawer's: an unlit row (80, 80, 45), mean 68, plain;
 * the lit one (120, 120, 75), mean 105, light (0x429191..0x4291CA); and
 * (30, 30, 25), mean 28, dark, for a TEAM row while NETWORK is lit
 * (0x4292F2..0x429312) and for DONE and NETWORK while the slots make no game
 * (0x429442..0x429466). The TEAM rows' test comes after the lit colour is
 * set, so it darkens every one of them.
 *
 * The numbers are two counters the TEAM rows bump before they print — one
 * for PLAYER (0x42935E), one for CPU (0x42939D) — and DONE's and NETWORK's
 * rows put back to nought (0x42947E), so every frame counts afresh from the
 * top. OFF carries none (0x42939B).
 */
export function multiPlayerRows(slots: Slots, lit: MultiPlayerRow): RowWords[] {
  const base: Shade[] = Array.from({ length: ROW_COUNT }, (_, row) => shadeOf(row === lit ? LIT_COLOUR : UNLIT_COLOUR))
  const dark = shadeOf(DARK_COLOUR)
  const counted = { [SlotState.Player]: 0, [SlotState.Cpu]: 0 }
  const rows: RowWords[] = []
  slots.forEach((slot, row) => {
    const number = slot === SlotState.Off ? null : ++counted[slot]
    rows.push({
      text: SLOT_TEXT + slot,
      number,
      shade: lit === MultiPlayerRow.Network ? dark : base[row]
    })
  })
  const game = startable(slots)
  for (const row of [MultiPlayerRow.Done, MultiPlayerRow.Network]) {
    rows.push({
      text: ROW_TEXT + row,
      number: null,
      shade: game ? base[row] : dark
    })
  }
  return rows
}
