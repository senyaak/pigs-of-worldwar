// CREDITS' rules — record 45, kind 16: name and role pairs scrolled up by the
// WALL CLOCK over the bare backdrop (`frontend/credits.md`). Where the words
// are drawn, in which letters, and the pointer are `ui/credits.ts`.
//
// Pure: state in, state out. The clock is handed in, never read here.

import type { FetextIndex } from './controlBindings'

/** A row of the list, 0 the top. */
export type CreditRowIndex = number
/** A y in the frontend's 1024×820 units, before the squeeze to 640×480. */
export type FrontendUnits = number
/** The wall clock, in ms — `timeGetTime` in the exe. */
export type WallMs = number

/** How many rows the PC build draws: record 45's item count, `[0x4C0EE8 +
 * 4·45]` = 18 (0x4C0F9C), which the per-frame item loop walks
 * (0x427B4C..0x427B8B). The strings run on to 652; nothing reads them. */
export const CREDIT_ROWS = 18

/** fetext: row `i`'s NAME is 503 + 2i (0x42911B), its ROLE 504 + 2i
 * (0x42914E). */
export const NAME_TEXT: FetextIndex = 503
export const ROLE_TEXT: FetextIndex = 504

/** The scroll's y, in the frontend's 1024×820 units: 1000 on entry, the
 * start pair `[0x4C0A18 + 4·16]` = `[0x4C0A58]` (0x41B3DC..0x41B3F1); put
 * back to it once under −9440 (0x424AD8). */
export const START_Y = 1000
export const WRAP_UNDER = -9440

/** One unit every 10 ms of `timeGetTime` (0x424AFD..0x424B1A). */
export const MS_PER_UNIT = 10

/** A row is 80 units under the one before (0x4290E0), and is drawn only while
 * its y is −50..900 (0x4290E8, 0x4290EF). */
export const ROW_PITCH = 80
export const DRAWN_FROM = -50
export const DRAWN_TO = 900

/** The two boxes' x, the name's and the role's (0x429131, 0x429160). */
export const NAME_X = 100
export const ROLE_X = 500

/** Widget 0's frame steps 10 a tick up to 100 on the way in, and down to 0 on
 * the way out (0x424B1F..0x424B2C, 0x425E36..0x425E46). */
const FRAME_STEP = 10
const FRAME_TOP = 100

export interface CreditsState {
  /** The scroll, `[0x512950]`. */
  y: FrontendUnits
  /** When the clock was last restarted, `[0x512ECC]`. */
  startedAt: WallMs
  /** Widget 0's frame, `[0x512C18]`. */
  frame: number
  /** Whether the words are up: `[0x512EA0]` below 60 (0x4318AB). */
  wordsShown: boolean
}

/** The screen as the enter preamble leaves it: the y on its start, every
 * widget's frame 0, the words hidden (0x41B36C, 0x41B391..0x41B3F1). */
export function freshCredits(): CreditsState {
  return { y: START_Y, startedAt: 0, frame: 0, wordsShown: false }
}

/** One tick of the update arm, in its order (0x424ACD..0x424B33). `now` is
 * the wall clock in ms. */
export function creditsTick(state: CreditsState, now: WallMs): void {
  if (state.y < WRAP_UNDER) state.y = START_Y
  if (state.y === START_Y) state.startedAt = now
  state.y = START_Y - Math.floor((now - state.startedAt) / MS_PER_UNIT) - 1
  // The words are unhidden on the tick the frame is FOUND at the top, one
  // after it gets there.
  if (state.frame < FRAME_TOP) state.frame += FRAME_STEP
  else state.wordsShown = true
}

/** One tick of the leave (0x425E27): the words go at once, the frame steps
 * down, and the screen is gone on the tick it is found at 0. */
export function creditsLeaveTick(state: CreditsState): boolean {
  state.wordsShown = false
  if (state.frame <= 0) return true
  state.frame -= FRAME_STEP
  return false
}

/** A row the arm prints: which, and its y in the frontend's units. */
export interface CreditRow {
  row: CreditRowIndex
  y: FrontendUnits
}

/** Row `row`'s two strings. */
export const nameText = (row: CreditRowIndex): FetextIndex => NAME_TEXT + 2 * row
export const roleText = (row: CreditRowIndex): FetextIndex => ROLE_TEXT + 2 * row

/** The rows drawn this frame (0x4290DD..0x4290F2), top to bottom. */
export function drawnRows(state: CreditsState): CreditRow[] {
  const rows: CreditRow[] = []
  if (!state.wordsShown) return rows
  for (let row = 0; row < CREDIT_ROWS; row++) {
    const y = state.y + ROW_PITCH * row
    if (y >= DRAWN_FROM && y <= DRAWN_TO) rows.push({ row, y })
  }
  return rows
}
