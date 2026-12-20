// MULTI-PLAYER's four slots: who plays each, how a key steps one, and what
// DONE makes of them (`frontend/multi-player-slots.md` in the disasm repo).
//
// The exe keeps four dwords at 0x520784, one per TEAM row. They stand from one
// visit to the next: their defaults are set by the program's start and by the
// quit back to the menu alone (0x426EF6, 0x426F1A), which the remake has no
// call to repeat, having no quit that starts the front end over.
//
// Pure: slots in, slots or counts out.

import type { Game } from './game'

/** A slot's state, the dword the TEAM row's select steps (0x42B738..0x42B757). */
export enum SlotState {
  Player = 0,
  Cpu = 1,
  Off = 2
}
/** Who plays a slot that is in the game. */
export type SidePlayedBy = SlotState.Player | SlotState.Cpu

/** The four TEAM rows' slots, A..D. */
export type Slots = readonly [SlotState, SlotState, SlotState, SlotState]
/** Which of the four: the TEAM row's own number. */
export type SlotIndex = 0 | 1 | 2 | 3

/** As the program starts: A and B PLAYER, C CPU, D OFF (0x41AA77..0x41AAAB). */
export const DEFAULT_SLOTS: Slots = [SlotState.Player, SlotState.Player, SlotState.Cpu, SlotState.Off]

/** PLAYER, CPU, OFF. */
const STATES = 3

/** Slot `at` stepped on (+1: PLAYER, CPU, OFF, and round) or back (−1), the
 * exe's `(state + by + 3) mod 3` (0x42B747..0x42B757). */
export function stepSlot(slots: Slots, at: SlotIndex, by: 1 | -1): Slots {
  const next: [SlotState, SlotState, SlotState, SlotState] = [...slots]
  next[at] = (slots[at] + by + STATES) % STATES
  return next
}

/** How many slots are not OFF — the battle's player count, a CPU slot
 * included (0x42BFB6). */
export const fielded = (slots: Slots): Game['playerCount'] => slots.filter((slot) => slot !== SlotState.Off).length

/**
 * Whether the slots make a game: at least one PLAYER and at least two not
 * OFF. The row drawer darkens DONE and NETWORK on the same two counts
 * (0x429422..0x42944A) that DONE's select refuses on (0x42BFCD..0x42BFD8).
 */
export const startable = (slots: Slots): boolean =>
  slots.some((slot) => slot === SlotState.Player) && fielded(slots) >= 2

/** The sides the slots make, in their order: every slot not OFF. */
export const sidesOf = (slots: Slots): SidePlayedBy[] =>
  slots.filter((slot): slot is SidePlayedBy => slot !== SlotState.Off)

/** The slots closed up as an accepted DONE leaves them: the ones not OFF are
 * A, B, … in the order they had, the OFF ones after them (0x42BFE9..0x42C02D). */
export function packSlots(slots: Slots): Slots {
  const [a = SlotState.Off, b = SlotState.Off, c = SlotState.Off, d = SlotState.Off] = sidesOf(slots)
  return [a, b, c, d]
}
