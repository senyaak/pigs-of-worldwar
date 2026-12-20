// Where the PLAYER screen's pieces stand — kind 5, which the campaign's record 12
// (ui/playerScreen.ts) and the MULTI-PLAYER sides' record 34
// (ui/sideScreen.ts) both wear. One arm draws the two (0x41D285), so they share
// every number here; what differs is how many columns and option plates a
// record has, and it hands its own plates' tops in.

import { TitledKind, titleBox } from './titleBox'

/** How many pigs each column carries: five down the left, three down the
 * right. The arm's own guard is `ebx == 1 && ebp > 2`. */
export const COLUMN = [5, 3]

/**
 * Where each piece lands, in FOUR groups, because that is how the screen is
 * actually moved: `rows` is the y every slot shares, `columns` is the x each
 * column decides, `drop` is how far below its row a piece hangs, and the rest
 * belongs to the screen rather than to any column. So a y is set once —
 * `pow.screen.layout.player.drop.badge = 40` moves both columns' badges,
 * `…rows[2] += 3` moves the third row of both — and an x is set on the column
 * it belongs to: `…columns[1].panel.x -= 4`. Then `pow.screen.print()`.
 *
 * **Only the name's drop is guessed now.** Everything else here is read —
 * the pigs off the two loops, the furniture off the tail at 0x41D830, which
 * had never been disassembled and is where every piece below came from.
 */
const LAYOUT = {
  /**
   * The five rows, read off the arm rather than stepped: the y is
   * `flag + 2·(37·row + nudge) + 72` and the two flags are per-row, which is
   * why the pitch is 74, 74, 73, 72 rather than a flat number (0x41D2FF,
   * 0x41D349). Both columns step the same five; the right one stops at three.
   */
  rows: [75, 149, 223, 296, 368],
  /**
   * The SELECTOR's own five rows, which are NOT the portraits' plus a
   * constant: its counter steps `37n/5 + 18` in fifths of a row and rests at
   * `74n + 64` (0x41ED4D), a flat pitch against the portraits' 74, 74, 73, 72.
   * So the dial sits 11 px above the first row and 8 above the last.
   */
  selectorRows: [64, 138, 212, 286, 360],
  /**
   * The BADGE line's own five rows — how far under its row the class picture,
   * its trapezoid and its stripes hang, and **a different number per row**.
   *
   * `[play]`, measured live in the console: 43, 43, 41, 42, 44. It has to be a
   * table and not the one number it used to be because the portraits' rows are
   * not evenly spaced either — their pitch is 74, 74, 73, 72, the exe's two
   * per-row nudges (see `rows`) — so a badge sitting a flat distance under
   * them drifts. It lives beside `rows` for the same reason those do: it is
   * the SLOT's number, not the column's, and both columns read it.
   *
   * **The right column's three were not measured.** Play tuned the left one
   * and did not try the other; it takes the same numbers here until it is
   * measured in play, which is the honest default — the two columns hold the
   * same art on the same rows.
   */
  badgeRows: [43, 43, 41, 42, 44],
  /**
   * One entry a column, carrying every x that column decides.
   *
   * `face` is the portrait: `scaleX(0) − 10 + 462·column + 67`, and a face is
   * 70×60. The badge and the pips step **417** a column and are handed
   * (+82 / −69), so both columns' badges face the middle of the screen — which
   * is why the two are not mirror images of each other.
   *
   * `panel` and `selector` are `mirror`ed on the right column — a negated
   * width, the frontend's own way of drawing a right-hand copy — so their `x`
   * is that copy's RIGHT edge. Both are the tail's own numbers: the panels at
   * 0x41D8BB and 0x41D930, the dials at 0x41ED3D and 0x41EDB4, and the two
   * panels come out exactly symmetric about x 320.
   *
   * **The badge and its stripes carry only an x here.** Their y is `badgeRows`
   * above — a table, because it is a different number on every row — and the
   * trapezoid follows the badge, being that plate's own leg. The arm's own
   * number was 44 (0x74 against the portrait's 0x48), which is what play's
   * five sit either side of.
   *
   * **The NAME is its own box** (`x`, `width`, `y`), not a line hung off the
   * badge — `[play]`, twice over: nothing about the class picture moves it.
   * The exe writes no words for a pig at all (record 12 has just the two
   * actions), so all three numbers are the remake's own and play's to set.
   * The LEFT column's (157, 21) are play's, measured live; the right column's
   * were not tried, and take the left's own relationship to the badge —
   * `badge.x − 4` — until they are (`[CHECK — remake]`).
   */
  columns: [
    {
      face: 57,
      badge: { x: 161 },
      stripes: { x: 181 },
      name: { x: 157, y: 21, width: 70 },
      selector: { x: -32, mirror: false },
      panel: { x: -32, y: -12, width: 298, height: 480, mirror: false }
    },
    {
      face: 519,
      badge: { x: 427 },
      stripes: { x: 447 },
      name: { x: 423, y: 21, width: 70 },
      selector: { x: 672, mirror: true },
      panel: { x: 672, y: -12, width: 298, height: 301, mirror: true }
    }
  ],
  /**
   * **The right panel is the left one CUT SHORT and CAPPED**, which is how the
   * original gets three slots out of a panel built for five. The blit's source
   * rect loses 179 rows (`480 − C[6]`, 0x41D8D8) — exactly the two rows the
   * right column does not have — and then the panel's own top-left corner is
   * pasted on as the bottom end, flipped in BOTH axes (0x41D9EC, both `neg`).
   * `x`/`y` are that flipped copy's right and bottom edges.
   */
  cap: { x: 672, y: 369, width: 120, height: 100 },
  /** The portrait: `width` is what its name is centred across, `inset` how far
   * its backing — the three `backgr~1` entries (`[play]`) — reaches past the
   * face on every side. */
  portrait: { width: 70, inset: 0 },
  /** The TEAM's own plate, `sqname01` 400×96, hung off the top edge:
   * `2·(scaleY(0) − 7)` (0x41DA12). */
  team: { x: 120, y: -14 },
  /**
   * The PROMOTION FLAG, `pcflag` 24×34, on every pig the team can afford to
   * promote (0x41D70E): a rookie's rests at x 203 left and 406 right —
   * `[0x512C70]` walks 0→23 so it flies 23 px toward the centre as it
   * arrives — and its y is `drop` under the pig's row. The exe shifts a
   * pip-wearer's 10 px inboard; ours stands still (`[CHECK — remake]`).
   */
  flag: { x: [203, 406], drop: 49, fly: 23 },
  /**
   * `pigpro` 200×191 at the bottom centre — the arm's LAST blit (0x41DB85),
   * which would stand it in front of everything, and **play ruled it BEHIND
   * the two columns** instead, so `draw` puts it down first. It is **the
   * BOARD**: a black face the title printer writes the team's and the lit
   * pig's numbers across (0x4287CB): the team's tokens, the pig's name, its
   * class, what its next promotion costs, and its two counts side by side.
   * Where each line stands is the printer's own pen, `ui/playerBoard.ts`.
   */
  pigpro: { x: 232, y: 304 },
  board: {
    /** Between a piece of a line and the next. */
    gap: 6,
    /** …and between the two counts on the last line. */
    spread: 24
  },
  /**
   * The actions are the tail's OPTION ROWS: plates at a fixed x 428, their tops
   * `2·(H[n] − 6 + 33) − 91` at rest (0x41DA4D), 120 higher on record 34, and
   * the lamps 16 lower (0x41DABB).
   */
  options: {
    x: 428,
    width: 200,
    /** The plates' tops, which are the record's own. */
    rows: [] as number[],
    /**
     * How far the words sit off the plate's own MIDDLE — zero is centred, and
     * that is what this is now.
     *
     * It used to be a drop from the plate's top edge (38, then 30), which is a
     * number nobody can pick without the art in front of them: play reported
     * the letters low twice running. Centring is the thing that was actually
     * wanted, so the row asks the plate how tall it is and the knob is left
     * here for a nudge either way — and play used it, live, to put the words
     * FOURTEEN above that centre. The plate's window is not its middle.
     */
    text: -14,
    lamp: { x: [429, 601], drop: 16 }
  },
  /** Where the TEAM'S NAME is printed: the title printer's kind-5 arm puts
   * it in kind 5's own title box, (323, 52) 320 + 80, at an origin with no
   * −25 — (201, 30) 250 wide at rest (0x4287CB, `ui/titleBox.ts`). The
   * (299, 77) 400 this used to fold was kind 12's row, read by the record's
   * number. */
  text: { title: titleBox(TitledKind.Player) }
}

export type PlayerLayout = typeof LAYOUT

/** A screen's own copy, so a console nudge moves the one being looked at. `plates`
 * are its option plates' tops. */
export const playerLayout = (plates: readonly number[]): PlayerLayout => ({
  rows: [...LAYOUT.rows],
  selectorRows: [...LAYOUT.selectorRows],
  badgeRows: [...LAYOUT.badgeRows],
  columns: LAYOUT.columns.map((column) => ({
    ...column,
    badge: { ...column.badge },
    stripes: { ...column.stripes },
    name: { ...column.name },
    selector: { ...column.selector },
    panel: { ...column.panel }
  })),
  cap: { ...LAYOUT.cap },
  portrait: { ...LAYOUT.portrait },
  team: { ...LAYOUT.team },
  flag: { ...LAYOUT.flag, x: [...LAYOUT.flag.x] },
  pigpro: { ...LAYOUT.pigpro },
  board: { ...LAYOUT.board },
  options: {
    ...LAYOUT.options,
    rows: [...plates],
    lamp: { ...LAYOUT.options.lamp, x: [...LAYOUT.options.lamp.x] }
  },
  text: { title: { ...LAYOUT.text.title } }
})

/** Which column and row slot `n` stands in — five down, then three. The ROW
 * comes back with it because the badge line is placed by its own per-row table
 * (`badgeRows`) rather than by a drop off `y`. */
export function placeOf(layout: PlayerLayout, slot: number): { column: number; row: number; x: number; y: number } {
  const column = slot < COLUMN[0] ? 0 : 1
  const row = column === 0 ? slot : slot - COLUMN[0]
  return { column, row, x: layout.columns[column].face, y: layout.rows[row] }
}
