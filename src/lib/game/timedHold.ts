// THE TIMED HOLD — 0x45D540(ms), which keeps what is on the screen up for at
// most `ms` (`pigmap/films.md` § 1, step 3). Its one caller is the cold
// start, 3000 ms for the `bruno1` picture (0x47DF5C).
//
// It draws nothing: the picture shown before it stays. Each round it ends on
// one of the player's bound controls held (0x480870, 0x45D58B), the quit
// latch (0x45D59A), a key the window's key-up latch counted (it clears the
// front-end flag, so the key sets `[0x520840]`, 0x45D555..0x45D562,
// 0x47ED8B; tested at 0x45D5A1) — or, those failing, the time since it began
// reaching `ms` (`jae`, 0x45D5B2). So the picture is left the way a film is.

import type { FilmExits, FilmMs } from './filmRun'

/** How long the cold start holds `bruno1` (`push 0xBB8`, 0x47DF5C). */
export const BRUNO1_HOLD_MS: FilmMs = 3000

/** Whether the hold of `ms` is over `elapsed` after it began, with this
 * round's `exits`. */
export const holdOver = (ms: FilmMs, elapsed: FilmMs, exits: FilmExits): boolean =>
  exits.controlHeld || exits.keyCounted || elapsed >= ms
