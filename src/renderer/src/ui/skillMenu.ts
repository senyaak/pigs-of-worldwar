// The skill menu: what a pig is carrying, in the game's own frame.
//
// The exe calls it a MODE of its own — "Skill menu mode. Press X to select a
// skill" (0x4D8BE0) — entered from the battle's mode machine at 0x49172A.
//
// What it DRAWS is `skills/menu-draw.md` in the disasm repo, placed piece by
// piece in ui/skillMenuLayout.ts: a brass frame of four by four windows built
// of twenty 64-px pieces of `Language/Tims/FACETIMS.MAD` (`wepn01..wepn20`),
// the icons in the windows out of `Language/Tims/MENUTIMS.MAD`, the highlight
// over the cursor's cell (that archive's last entry, `SELECT.BMP`), and the
// cell's name along the strip at the bottom. MENUTIMS's first entry,
// `menu.bmp`, is loaded by the exe and never drawn (0x4576DE).
//
// MENUTIMS is BMPs rather than TIMs: one 56×34 icon per skill NAMED after the
// skill and in the skill list's own order (TROTTER, KNIFE, BAYONET, …
// SURREND — lib/game/skills.ts). The icons and the highlight sit on BLACK
// fields that go (main/assets.ts, lib/formats/alpha.ts).
//
// It comes in from the right and goes back out by the weapon slot's counter,
// which the dashboard steps once a picture (lib/game/menuSlide.ts): the menu
// is drawn on a picture that slot says it was, at the counter it says.

import { SKILL_ICON, skillName } from '../../../lib/game/skills'
import type { Slot } from '../../../lib/game/inventory'
import { BATTLE_STRETCH, loadFont } from './font'
import type { Font } from './font'
import { loadArchiveBmps, loadLanguageSprites, loadTims } from './sprites'
import type { Sprite, SpriteSet } from './sprites'
import { reportFailure } from '../failures/report'
import { cellTowards, cursorMoves, menuCells, openingCell } from './skillMenuCells'
import type { MenuCells } from './skillMenuCells'
import {
  FRAME_ART,
  captionOf,
  captionPoint,
  cellPoint,
  cellShown,
  countDigit,
  countPoint,
  framePieces,
  halfToned,
  highlightPoint,
  menuPlace
} from './skillMenuLayout'

const MENU_ART = 'Language/Tims/MENUTIMS.MAD'
/** The highlight over the chosen cell. */
const HIGHLIGHT = 'select'
/** The caption is the battle's small font, `[0x51BA54]`, with the battle's
 * glyph stretch (`skills/menu-draw.md`, `scanner/name-plate.md`). */
const CAPTION_FONT = 'SMALL'
/** White for a cell with some left, grey for none (0x4593A3..0x4593DA). */
const WHITE: [number, number, number] = [255, 255, 255]
const GREY: [number, number, number] = [128, 128, 128]
/** Two pictures loose in `Language/Tims` (`library/dashboard-art.md`): the
 * digits of a cell's count, loaded keyed on green, which the strip has none
 * of, and so a black box round each (0x457738, 0x44DA4A), and the half-tone over
 * a cell with none left, loaded keyed on its first texel, the black half of its
 * chequer (0x457722). */
const COUNT_DIGITS = 'smlfont'
const HALF_TONE = 'smlhalft'

export interface SkillMenu {
  load(): Promise<void>
  /** Whether the menu is up — the battle stops driving the pig while it is. */
  open(): boolean
  /**
   * Open it on what this pig is carrying, or close it if it is already up.
   * Returns true when it OPENED, which is what the caller plays a sound on.
   *
   * It opens on an empty pig too: a pig always has something to do, because
   * SKIP TURN is always in the last cell. It opens with the cursor on its first
   * cell, wherever the cursor was when it last shut (0x492FFD), or on SKIP
   * TURN's when there is nothing else (0x492AB2..0x492ACC).
   */
  toggle(carrying: Slot[]): boolean
  /**
   * Build the open menu anew on what there is to choose from now. The cursor
   * stays on its cell, whatever that holds afterwards: the builder writes the
   * cells and never the cursor (0x468BD0..0x468F43). A shut menu keeps the
   * cells it slides out with.
   */
  refill(carrying: Slot[]): void
  close(): void
  /** Whether a direction does anything, and clicks: not on a menu of SKIP TURN
   * alone, nor on a shut one (ui/skillMenuCells.ts, `cursorMoves`). */
  cursorMoves(): boolean
  /** Move the cursor as one press does: one step across or one down. */
  move(dx: number, dy: number): void
  /** The skill under the cursor, or null when the menu is down or the cell empty. */
  chosen(): number | null
  /**
   * Whether SELECT takes the cell under the cursor: a cell whose amount is 0 is
   * listed and refused. `[exe]` `skills/menu.md`, the builder writes a cell's
   * state as 1 when its amount is 0 and 2 otherwise (0x468CEE), and SELECT takes
   * only a state above 1 (0x493333) — unlimited ones included.
   */
  selectable(): boolean
  /**
   * A skill's icon out of the menu's own art, for anything else that wants
   * to show one — the dashboard's weapon slot does. Null before the archive
   * has decoded, for a skill with no art, and for `null` itself.
   */
  icon(skill: number | null): Sprite | null
  /**
   * Draw it as a picture that drew it at `counter` left it, on a picture of this
   * size in pixels. The cells stay what they were when
   * it shut, so it slides out with them.
   */
  draw(context: CanvasRenderingContext2D, viewWidth: number, viewHeight: number, strings: string[], counter: number): void
}

interface MenuArt {
  icons: SpriteSet
  frame: SpriteSet
  caption: { white: Font; grey: Font }
  loose: SpriteSet
}

export function createSkillMenu(): SkillMenu {
  let art: MenuArt | null = null
  let up = false
  let cells: MenuCells = menuCells([])
  let cursor = openingCell(cells)

  return {
    async load() {
      if (art) return
      try {
        const [icons, frame, white, grey, loose] = await Promise.all([
          loadArchiveBmps(MENU_ART),
          loadTims(FRAME_ART),
          loadFont(CAPTION_FONT, { colour: WHITE, stretch: BATTLE_STRETCH }),
          loadFont(CAPTION_FONT, { colour: GREY, stretch: BATTLE_STRETCH }),
          loadLanguageSprites('', [COUNT_DIGITS, HALF_TONE], [], [HALF_TONE])
        ])
        art = { icons, frame, caption: { white, grey }, loose }
      } catch (error) {
        // A stripped install has no menu art; the battle plays on without it.
        reportFailure('loading the skill menu', error)
      }
    },

    open: () => up,

    toggle(carrying) {
      if (up) {
        up = false
        return false
      }
      cells = menuCells(carrying)
      // Every opening puts the cursor back on the first cell: the opening
      // calls `Game::ClearMenu` (0x492A8B), which zeroes the cursor's column
      // and row (0x492FFD, 0x493003). The refresh while it is up does not
      // (0x491725 builds without it): `refill`.
      cursor = openingCell(cells)
      up = true
      return true
    },

    refill(carrying) {
      if (up) cells = menuCells(carrying)
    },

    close() {
      up = false
    },

    cursorMoves: () => up && cursorMoves(cells),

    move(dx, dy) {
      if (up) cursor = cellTowards(cells, cursor, dx, dy)
    },

    chosen: () => (up ? (cells[cursor]?.skill ?? null) : null),

    selectable: () => up && (cells[cursor]?.amount ?? 0) !== 0,

    icon: (skill) => (art && skill !== null ? iconFor(art.icons, skill) : null),

    draw(context, viewWidth, viewHeight, strings, counter) {
      if (!art) return
      const { icons, frame, caption, loose } = art
      const place = menuPlace(viewWidth, viewHeight, counter)

      // 0x4591F0: the frame. Its pieces go through the library's sort list;
      // its caption, below, is printed over them.
      for (const piece of framePieces(place, viewWidth)) {
        context.drawImage(frame.get(piece.name).image, piece.x, piece.y)
      }

      // 0x459550: one icon per cell, the half-tone over it with none left, and
      // its count at its top left. The cells are `menuCells`'s: a pig's own
      // slots lie in rising skill order (0x468F80, docs/facts/pig-slots.md), and
      // the exe's own passes over them are not built yet (#407).
      cells.forEach((slot, index) => {
        if (slot === null || !cellShown(place, index, slot.skill, viewWidth)) return
        const cell = cellPoint(place, index)
        const icon = iconFor(icons, slot.skill)
        if (icon) context.drawImage(icon.image, cell.x, cell.y)
        if (halfToned(slot.amount)) context.drawImage(loose.get(HALF_TONE).image, cell.x, cell.y)
        const digit = countDigit(slot.amount)
        if (digit !== null) {
          const { x, y, width, height } = digit
          const at = countPoint(place, index)
          context.drawImage(loose.get(COUNT_DIGITS).image, x, y, width, height, at.x, at.y, width, height)
        }
      })

      const mark = highlightPoint(place, cursor)
      context.drawImage(icons.get(HIGHLIGHT).image, mark.x, mark.y)

      // 0x4591F0 again: the cursor's cell's caption along the strip, which is
      // opaque, so it is laid last.
      const under = cells[cursor]
      const said = under === null ? null : captionOf(under, skillName(strings, under.skill))
      if (said) {
        const at = captionPoint(place)
        const letters = said.grey ? caption.grey : caption.white
        letters.draw(context, said.text, at.x, at.y)
      }
    }
  }
}

/** The icon for a skill: the archive names them, so a skill with no art
 * simply shows an empty cell rather than taking the menu down. */
function iconFor(art: SpriteSet, skill: number): Sprite | null {
  const name = SKILL_ICON[skill]
  if (!name) return null
  try {
    return art.get(name)
  } catch {
    // not a failure: a skill the archive has no art for is an empty cell.
    return null
  }
}
