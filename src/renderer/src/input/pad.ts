// THE PAD — the browser's gamepad standing in for the exe's DirectInput
// joystick (`frontend/analog-input.md` § The pad).
//
// The exe asks DirectInput for X and Y over −0x8000..0x7FFF with a dead zone
// of 5000 (0x44C79B..0x44C842), and its controller turns those into the
// stick's bytes (lib/game/stick.ts). The browser gives −1..1 with no dead zone
// of its own, so this file is DirectInput's half: the range and the dead zone.
// Which pad: the first that answers, probed on every visit to the main menu
// (0x426D4E..0x426D70) — nothing chooses it.
//
// The browser shows no pad until a button of one is pressed, which is its own
// rule. DirectInput has a plugged-in pad from the start, so the first pads the
// browser shows are probed at once, as the visit to the main menu before the
// press would have found them (`watchFirstPad`). After that a pad that has not
// answered by the main menu is not used until the next visit, as in the exe.

import type { ButtonMask } from '../../../lib/game/controlBindings'
import type { StickAxis } from '../../../lib/game/stick'

/** DirectInput's range for X and Y (0x44C79B, 0x44C7C2). */
const AXIS_MIN = -0x8000
const AXIS_MAX = 0x7fff

/** DirectInput's dead zone, 5000 of 10000 (0x44C81B, 0x44C842): the middle
 * half of the travel reads as the centre, and DirectInput spreads the rest
 * over the whole range. */
const DEAD_ZONE = 5000 / 10000

/** The indices the exe probes, 0..7 (0x426D4E..0x426D62). */
const PROBED = 8

/** A browser axis, −1..1. */
export type BrowserAxis = number

/** One browser axis as DirectInput would report it. */
export function directInputAxis(value: BrowserAxis): StickAxis {
  const size = Math.abs(value)
  if (size <= DEAD_ZONE) return 0
  const past = Math.min(1, (size - DEAD_ZONE) / (1 - DEAD_ZONE))
  return Math.round(value < 0 ? past * AXIS_MIN : past * AXIS_MAX)
}

/** What the probe sees of one slot: whether a pad is there and answering. */
export interface PadSlot {
  connected: boolean
}

/** The first index 0..7 whose pad answers, or null when none does. */
export function firstPad(slots: readonly (PadSlot | null)[]): number | null {
  for (let index = 0; index < Math.min(PROBED, slots.length); index++) {
    const slot = slots[index]
    if (slot !== null && slot.connected) return index
  }
  return null
}

/** The pad chosen at the last visit to the main menu. */
let chosen: number | null = null

/** Pick the pad, as every entry to the main menu does. */
export function probePad(): void {
  chosen = firstPad(navigator.getGamepads())
}

/** Probe once more when the browser first shows a pad: see the head. */
export function watchFirstPad(): void {
  window.addEventListener('gamepadconnected', probePad, { once: true })
}

/** The chosen pad's X and Y, DirectInput's way — or null when there is none
 * or it does not answer, which the controller reads as a stick at rest. */
export function readPad(): { x: StickAxis; y: StickAxis } | null {
  if (chosen === null) return null
  const pad = navigator.getGamepads()[chosen]
  if (pad === null || !pad.connected || pad.axes.length < 2) return null
  return { x: directInputAxis(pad.axes[0]), y: directInputAxis(pad.axes[1]) }
}

/** DirectInput's joystick state carries 32 buttons (`state+0x18`,
 * `frontend/control-bindings.md`). */
const BUTTONS = 32

/**
 * The chosen pad's buttons down, as the mask DirectInput's state holds: bit
 * `n` for button `n` (0x44CA30..0x44CA3C). The browser's button index stands
 * in for DirectInput's, as its stick does for X and Y. 0 with no pad.
 */
export function readButtons(): ButtonMask {
  if (chosen === null) return 0
  const pad = navigator.getGamepads()[chosen]
  if (pad === null || !pad.connected) return 0
  let mask = 0
  pad.buttons.slice(0, BUTTONS).forEach((button, index) => {
    if (button.pressed) mask = (mask | (1 << index)) >>> 0
  })
  return mask
}
