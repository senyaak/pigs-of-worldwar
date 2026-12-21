// THE SKILL MENU'S SLIDE: the weapon slot's counter, picture by picture, and
// how far in the menu stands at each.
//
// `[exe]` `library/aim-dial.md` § When it runs and `skills/menu-draw.md` in the
// disasm repo. The HUD's routine 0x4591F0 keeps three words, `[HUD+0xCA4]`,
// `[HUD+0xCA8]` and the counter `[HUD+0xCAC]`; its panel 0x459550 settles the
// first from the second at the end of every picture (0x459AA1..0x459AAC). The
// counter drops by 4 a picture while the menu comes in and climbs by 4 while
// it goes, and both routines slide the skill menu by it. The aim dial makes its
// band choice off the same words (lib/game/aimDial.ts).
//
// Pure, like the rest of lib/game: one call a picture, the menu's state handed
// in, what the picture drew left in the slot.

/** The counter from the HUD's constructor (0x4547D4), its step (0x45927D,
 * 0x459500) and the top it is reset at (0x459527..0x459536). */
const COUNTER_START = 0x13
const COUNTER_STEP = 4
const COUNTER_TOP = 0x14
/** `[HUD+0xCA8]`'s "leave the slot as it is" (0x459234, 0x459AA7). */
const KEEP = 5

export interface MenuSlide {
  /** `[HUD+0xCA4]`: the open page the slot is with, 0 for none. */
  held: number
  /** `[HUD+0xCA8]`: what the panel settles `held` to, or `KEEP`. */
  next: number
  /** `[HUD+0xCAC]`. */
  counter: number
  /** The counter the menu was drawn at this picture, or null when it was not
   * drawn: 0x4591F0 draws while `held` is set after its own update
   * (0x4592B7..0x4592BF). */
  drawn: number | null
}

export const newMenuSlide = (): MenuSlide => ({ held: 0, next: 0, counter: COUNTER_START, drawn: null })

/** What 0x4591F0's pass did that the dial cares about. */
export enum SlideTurn {
  /** Another side's turn, or the menu shut and the slot clear: nothing ran. */
  Idle = 'idle',
  /** The menu is up. */
  Open = 'open',
  /** The menu has shut and the slot is still with it. */
  Shut = 'shut',
  /** The same, on the pass the counter was at 0: the call at 0x4594EF. */
  ShutAtRest = 'shutAtRest'
}

/**
 * 0x4591F0's counter, one picture. `local` is the acting side's kind answering
 * 0 (0x45920B): any other side's pass leaves the slot alone and draws nothing.
 */
export function slidePass(slide: MenuSlide, local: boolean, menuUp: boolean): SlideTurn {
  slide.drawn = null
  if (!local) return SlideTurn.Idle
  slide.next = KEEP
  const menu = menuUp ? 1 : 0
  if (menu === 0) {
    // 0x459250..0x459256: shut, and the slot clear.
    if (slide.held === 0) return SlideTurn.Idle
    // 0x4594CF..0x459540: the menu has shut, and it slides out.
    slide.next = slide.held
    const atRest = slide.counter === 0
    slide.counter += COUNTER_STEP
    if (slide.counter >= COUNTER_TOP) {
      slide.next = 0
      slide.counter = COUNTER_START
    }
    slide.drawn = slide.counter
    return atRest ? SlideTurn.ShutAtRest : SlideTurn.Shut
  }
  if (slide.held === 0) {
    // 0x459270..0x4592A5: the menu is up and the slot not yet with it.
    slide.counter -= COUNTER_STEP
    slide.next = 0
    if (slide.counter < 0) {
      slide.counter = 0
      slide.next = menu
    }
  }
  // 0x4592A5..0x4592B1, and 0x4594C7 for a slot already with it.
  slide.held = menu
  slide.drawn = slide.counter
  return SlideTurn.Open
}

/**
 * How far in the menu is at a counter, in percent: the table 0x4D1954 read
 * backwards, `[0x4D1954 − 4·counter]` (0x4592C5..0x4592DE, 0x459656..0x45966E).
 * Only the counters 0, 3, 7, 11, 15 on the way in and 4, 8, 12, 16, 19 on the
 * way out are ever met (`skills/menu-draw.md` § The slide).
 */
const SLIDE_PERCENT = [100, 100, 95, 90, 87, 85, 78, 70, 65, 60, 30, 10, 5, 0, 3, 5, 2, 0, 0, 0]

export const slidePercent = (counter: number): number => SLIDE_PERCENT[counter]

/** How far from the screen's right edge each half stands when the menu is all
 * the way in: the frame `312·v/100` (0x4592E0..0x45930E), the cells `309·v/100`
 * (0x459670..0x4596A1), each a signed division by 100. */
export enum Travel {
  Frame = 312,
  Cells = 309
}

/** How far in from the right edge `travel` is at `percent`. */
export const slidIn = (travel: Travel, percent: number): number => Math.trunc((travel * percent) / 100)

/** The panel's settle at the end of the picture (0x459AA1..0x459AAC), for the
 * local side only: another side's panel leaves at once (0x4595AE). */
export function settleSlide(slide: MenuSlide): void {
  if (slide.next !== KEEP) slide.held = slide.next
}
