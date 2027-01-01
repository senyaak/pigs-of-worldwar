// THE LOADING PAGE — the briefing page a battle loads under, and its bar
// (`[exe]` pigmap/loading-page.md and pigmap/notes.md § The briefing page,
// in the disasm repo).
//
// Pure: the number of sides and the load's stages in, the page's choices out.
// The drawing is ui/briefing.ts.

/** The campaign's battles have one side; a MULTI-PLAYER battle more, and a level
 * started after the campaign's stop none (lib/game/campaignStop.ts). */
const ONE_SIDE = 1

/**
 * Which picture the battle loads under (0x47E095..0x47E0EF, 0x47E905 →
 * 0x47E981). The runner asks the side count: one side is the campaign's
 * mission page, `level<position>` (mode 2, or mode 5 on the training
 * ground, whose position is 0); any other count is mode 1, the multi-player
 * picture, `loadmult` (0x45CBED, the name at 0x4CFB18), whatever the position.
 */
export function pageArt(sides: number, position: number): string {
  return sides === ONE_SIDE ? `level${position}` : MULTI_PLAYER_PAGE
}

/** Mode 1's picture, `language\tims\loadmult.bmp`: loose in `Language/Tims`
 * itself, not in its `Briefing` folder (0x4CFB68). */
export const MULTI_PLAYER_PAGE = 'loadmult'

/**
 * Whether the loaded page waits for a key — the hold 0x45D2E0 with PRESS ANY
 * KEY. Only a battle of one side (0x47E2BC..0x47E2D2): one of more sides
 * starts the moment its load is done.
 */
export function holdsForKey(sides: number): boolean {
  return sides === ONE_SIDE
}

/**
 * The bar the load fills, in the page's own 640×480 (0x45CD5C..0x45CDD5 for
 * mode 1, 0x45C5DD..0x45C65C for mode 2, the same constants): drawn from
 * `briefing\loadbar.bmp`'s top `sourceHeight` rows onto (`x`, `y`), `height`
 * high — the destination's bottom is the top less `trunc(-15)`, plus one —
 * and as wide as `barFill` says, in `steps` steps.
 */
export const LOAD_BAR = { x: 152, y: 451, width: 328, sourceHeight: 15, height: 16, steps: 17 }

/**
 * Where the HOLD's PRESS ANY KEY stands, in the page's 640×480: centred, two
 * pixels above the bar's top (`pigmap/notes.md` § The pre-mission chain,
 * step 6: `trunc(sy·451)` at 0x45D3D9..0x45D3E1, less 2 at 0x45D469). Taken
 * once before the hold's loop, so the line does not move; and the loop blits
 * the page alone over the whole screen (0x45D488), so the hold draws no bar.
 */
export const HOLD_TEXT_Y = LOAD_BAR.y - 2

/**
 * One stage of the level load done: the step 0x45CF90, which each of the
 * load's 17 progress stages calls, counts `[g+0x444]` up by one and caps it at
 * 17 (0x45CFA4, 0x45CFB0..0x45CFBD) before the page and its bar are drawn
 * again. The bar moves on the load's stages and on nothing else: no clock.
 */
export function stepLoad(steps: number): number {
  return Math.min(LOAD_BAR.steps, steps + 1)
}

/** 1/17 as the exe holds it, a single-precision float (0x4BC8E0). */
const PER_STEP = Math.fround(1 / LOAD_BAR.steps)

/**
 * How wide the bar is filled after `steps` of the load's stages: the step
 * count times the float 1/17 times 328 (0x4BC8E8), made whole by truncating
 * (0x4AE390). The source and the destination are both that wide at 640×480.
 */
export function barFill(steps: number): number {
  return Math.trunc(steps * PER_STEP * LOAD_BAR.width)
}
