// CONTROLLER SETUP's rules — record 41, kind 15: twelve rows in a six-row
// window, a light that moves and blinks, and a capture SELECT arms
// (`frontend/controller-setup.md`). What the capture writes, and what the
// words hold, is `lib/game/controlBindings.ts`; the poster, the words' places
// and the pointer are `ui/controllerSetup.ts`.
//
// Pure: state in, state out. No canvas, no audio, no keyboard.

import { storeKey, storePad } from './controlBindings'
import type { BindingRow, Bindings, ButtonMask, FetextIndex, ScanCode } from './controlBindings'

/** fetext: the title, CONTROLLER SETUP (record 41's own), and the first
 * row's label, FORWARD — row `r` is 349 + r (0x42DF3F). */
export const SETUP_TITLE: FetextIndex = 145
export const ROW_LABEL_TEXT: FetextIndex = 349

/** Twelve rows, six shown (0x42A156, 0x428113). */
export const ROWS = 12
export const WINDOW = 6

/** The lit row's blink counter: stepped down a tick and put back to 10 below
 * −10 (0x42DF0E..0x42DF23); the lit label is hidden while it is 0 or more. */
const BLINK_TOP = 10
const BLINK_BOTTOM = -10

/** A sound out of the frontend bank: its name and its gain out of one. */
export interface SetupSound {
  name: string
  gain: number
}

/** `click1` (sound 4) and `Indu013` (17), both at 100 (0x42A163, 0x42A177). */
export const CLICK: SetupSound = { name: 'CLICK1', gain: 1 }
export const ROLL: SetupSound = { name: 'INDU013', gain: 1 }

export interface SetupState {
  /** The lit row, `[rec+0x0C]`. */
  lit: BindingRow
  /** The first row shown, `[rec+0x10]`. */
  top: BindingRow
  /** Whether SELECT has armed a capture, `[0x51AC50]`. */
  armed: boolean
  /** The capture's latch, `[0x4C1F88]`: 1 when the exe starts. */
  latch: boolean
  /** The blink counter, `[0x51AC4C]`. */
  blink: number
}

/** The screen as the exe starts it: the record's fields zeroed, the latch on. */
export function freshSetup(): SetupState {
  return { lit: 0, top: 0, armed: false, latch: true, blink: 0 }
}

/**
 * The navigation onto the record zeroes the lit row and not the window
 * (0x42DD97): coming back after scrolling shows the old window.
 */
export function enterSetup(state: SetupState): void {
  state.lit = 0
}

export enum SetupVerb {
  Up,
  Down,
  Left,
  Right
}

/**
 * UP, DOWN, LEFT and RIGHT — one routine, 0x42A140, with −1, +1, 0 and 0.
 * The light is CLAMPED to 0..11; `click1` plays on every press and `Indu013`
 * with it on UP and DOWN, the stops included. Then the window follows the
 * light (0x4280FA). Answers the sounds.
 */
export function setupMove(state: SetupState, verb: SetupVerb): SetupSound[] {
  const by = verb === SetupVerb.Up ? -1 : verb === SetupVerb.Down ? 1 : 0
  state.lit = Math.min(ROWS - 1, Math.max(0, state.lit + by))
  state.top = Math.min(state.top, state.lit)
  state.top = Math.max(state.top, state.lit - (WINDOW - 1))
  return by === 0 ? [CLICK] : [CLICK, ROLL]
}

/** SELECT arms the capture if it is not armed already (0x42CB02). */
export function setupSelect(state: SetupState): void {
  state.armed = true
}

/** One draw of the lit row: the counter steps, and answers whether the lit
 * label is SHOWN this tick (0x42DF28). */
export function blinkTick(state: SetupState): boolean {
  state.blink -= 1
  if (state.blink < BLINK_BOTTOM) state.blink = BLINK_TOP
  return state.blink < 0
}

/**
 * One read of the capture, 0x42E100: the keys down this frame and the pad's
 * buttons. While the latch is on it waits for a frame with no key down. Then
 * keys alone store the LOWEST code down, buttons alone the whole mask, both or
 * neither nothing. A store disarms and sets the latch; the pad store refuses
 * rows 0..3 and leaves the capture armed. Answers whether a binding changed.
 */
export function captureRead(
  state: SetupState,
  bindings: Bindings,
  keysDown: readonly ScanCode[],
  buttons: ButtonMask
): boolean {
  if (!state.armed) return false
  const anyKey = keysDown.length > 0
  if (state.latch) {
    state.latch = anyKey
    return false
  }
  if (anyKey === (buttons !== 0)) {
    state.latch = anyKey
    return false
  }
  if (anyKey) {
    storeKey(bindings, state.lit, Math.min(...keysDown))
    state.armed = false
    state.latch = true
    return true
  }
  if (!storePad(bindings, state.lit, buttons)) return false
  state.armed = false
  state.latch = true
  return true
}

/** The rows shown, top to bottom. */
export function shownRows(state: SetupState): BindingRow[] {
  return Array.from({ length: WINDOW }, (_, i) => state.top + i)
}
