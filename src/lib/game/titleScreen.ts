// THE TITLE SCREEN — 0x45CFD0, PRESS ANY KEY over `title.bmp`, between the
// opening films and the main menu (`frontend/title-screen.md`).
//
// The front end shows it as it opens at launch, and not again: it is called
// when the front end is entered with 0 — the launch, after the cold start
// whether it ran or ESC skipped it — or when a latch is up that the title
// itself clears (0x427270..0x427297, 0x45D0E0). A return from a battle enters
// with 1 or 2 (0x47E82E), and no other writer of that latch is known.
//
// The picture fills the screen at (0, 0). The three words stand on one line,
// placed off ANY: PRESS ends 10 pixels before it and KEY starts 10 pixels
// after it, by the words' own widths (0x45D14E..0x45D170). Each word bobs
// 5 pixels about its line on the sine of the clock, a turn every 819.2 ms,
// PRESS, ANY and KEY a quarter turn apart (0x45D1D4..0x45D20D). A coin flip
// sounds once as it opens (0x45D1C8). It is left the way the cold start's
// held picture is, on a bound control or a counted key, with no time limit
// (0x45D243..0x45D259).

import type { FilmExits, FilmMs } from './filmRun'

/** The four pictures, loose BMPs in `Language/Tims/Title`, in the order the
 * exe loads and draws them (0x4D0160, 0x4D0140, 0x4D0124, 0x4D0108). */
export enum TitlePicture {
  Title = 'title',
  Press = 'press',
  Any = 'any',
  Key = 'key'
}

/** The three words, left to right, in the order they are drawn. */
export const TITLE_WORDS = [TitlePicture.Press, TitlePicture.Any, TitlePicture.Key] as const

/** A length or a place in pixels of the 640×480 screen. */
export type ScreenPx = number

/** One of the three words, by its place in `TITLE_WORDS`. */
export type WordIndex = 0 | 1 | 2

/** The three words' widths, or their x, in `TITLE_WORDS`' order. */
export type WordRow = readonly [ScreenPx, ScreenPx, ScreenPx]

/** A word's top-left corner on the 640×480 screen. */
export interface WordPlace {
  x: ScreenPx
  y: ScreenPx
}

/** The words' line: `0x1BB` (0x45D044), stored for all three. */
export const WORDS_Y: ScreenPx = 443
/** ANY's x: `0x143` (0x45D08F), the one stored x the draw reads
 * (0x45D14E). A German install stores 0x201 (0x45D0CC); the remake does
 * not know the install's language yet. */
export const ANY_X: ScreenPx = 323
/** The gap either side of ANY (`sub ecx, 0xa` 0x45D165, `+ 0xa` 0x45D168). */
export const WORD_GAP: ScreenPx = 10

/** Where the three words stand before they bob, from their widths in
 * pixels: PRESS ends a gap before ANY, KEY starts a gap after it
 * (0x45D15D..0x45D170). */
export function wordXs(widths: WordRow): WordRow {
  const [press, any] = widths
  return [ANY_X - press - WORD_GAP, ANY_X, ANY_X + any + WORD_GAP]
}

/** Steps of the sine table in a turn: 4096 (`and ecx, 0xfff` 0x45D1E3;
 * the table, `scanner/map-view.md`). */
const TURN = 4096
/** The words' phases, a quarter turn apart: 0, 0x400, 0x800
 * (0x45D10B..0x45D111). */
const PHASES = [0, 0x400, 0x800] as const
/** Steps a millisecond: the elapsed time times 5 (0x45D1DE). */
const STEPS_PER_MS = 5
/** The bob's size: the double −5.0 at 0x4BC908 (0x45D1F0). */
const BOB = -5

/**
 * A word's y `elapsed` milliseconds in: its line less the sine of its phase
 * plus the time scaled by −5, made whole by truncation (`ftol` 0x4AE390,
 * 0x45D1F6, subtracted at 0x45D20D) — so it reaches 5 either way only at
 * the exact quarter turns.
 */
export function wordY(word: WordIndex, elapsed: FilmMs): ScreenPx {
  const step = (PHASES[word] + STEPS_PER_MS * elapsed) & (TURN - 1)
  return WORDS_Y - Math.trunc(BOB * Math.sin((2 * Math.PI * step) / TURN))
}

/** The three words' places `elapsed` milliseconds in, from their widths. */
export function wordPlaces(widths: WordRow, elapsed: FilmMs): WordPlace[] {
  const xs = wordXs(widths)
  return [
    { x: xs[0], y: wordY(0, elapsed) },
    { x: xs[1], y: wordY(1, elapsed) },
    { x: xs[2], y: wordY(2, elapsed) }
  ]
}

/**
 * The time a pass draws at. The exe stamps the millisecond clock as the
 * screen opens (0x45D17C..0x45D1AC) and again at the end of every pass that
 * did not leave (0x45D26E..0x45D290), and adds to the elapsed time the gap
 * between the two stamps before (0x45D261..0x45D26C) — so a pass draws at
 * the stamp of the pass before last less the first, and the first two draw
 * at 0.
 */
export class TitleClock {
  private elapsed: FilmMs = 0
  private last: FilmMs
  private stamp: FilmMs

  /** `now` in whole milliseconds: the clock the screen opens on. */
  constructor(now: FilmMs) {
    this.last = Math.floor(now)
    this.stamp = this.last
  }

  /** The time this pass draws the words at. */
  at(): FilmMs {
    return this.elapsed
  }

  /** A pass ended without leaving, at `now`. */
  pass(now: FilmMs): void {
    this.elapsed += this.stamp - this.last
    this.last = this.stamp
    this.stamp = Math.floor(now)
  }
}

/** Whether the title is left this pass: a bound control held (0x480870,
 * 0x45D243) or a key the window counted (`[0x520840]`, 0x45D259). Unlike the
 * cold start's hold it never ends on its time. */
export const titleOver = (exits: FilmExits): boolean => exits.controlHeld || exits.keyCounted

/** The sound it opens with: entry 23 of the front end's bank, `COINFLIP`
 * (`push 0x17` 0x45D1BC; `anim/unplaced-sounds.md`), at volume 100 of 100
 * (`push 0x64` 0x45D1BA), in the middle. */
export const TITLE_SOUND = { index: 23, gain: 1 } as const

/** How the front end is entered. */
export enum FrontendEntry {
  /** At launch, after the cold start: argument 0 (0x47DFEA). */
  Launch = 'launch',
  /** Back from a battle: argument 1 or 2 (0x47E82E). */
  AfterBattle = 'after-battle'
}

/** Whether the title shows as the front end is entered this way: at launch
 * only (0x427270..0x427297; the latch it clears, 0x45D0E0, has no other
 * writer known). */
export const titleShows = (entry: FrontendEntry): boolean => entry === FrontendEntry.Launch
