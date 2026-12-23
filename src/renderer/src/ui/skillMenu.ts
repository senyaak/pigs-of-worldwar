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

import { SKILL, SKILL_ICON, skillName } from '../../../lib/game/skills'
import { UNLIMITED } from '../../../lib/game/inventory'
import type { Slot } from '../../../lib/game/inventory'
import { BATTLE_STRETCH, loadFont } from './font'
import type { Font } from './font'
import { loadArchiveBmps, loadTims } from './sprites'
import type { Sprite, SpriteSet } from './sprites'
import { reportFailure } from '../failures/report'
import {
  CELLS,
  COLUMNS,
  FRAME_ART,
  captionOf,
  captionPoint,
  cellPoint,
  cellShown,
  countPoint,
  framePieces,
  highlightPoint,
  menuPlace,
  shownAmount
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
/** A cell's count. The exe blits a digit of `smlfont.bmp` there
 * (0x45982A..0x4598D6); these letters stand in for it until that is built. */
const COUNT_FONT = 'CHARS2'

export interface SkillMenu {
  load(): Promise<void>
  /** Whether the menu is up — the battle stops driving the pig while it is. */
  open(): boolean
  /**
   * Open it on what this pig is carrying, or close it if it is already up.
   * Returns true when it OPENED, which is what the caller plays a sound on.
   *
   * It opens on an empty pig too: a pig always has something to do, because
   * SKIP TURN is always in the list. It opens with the cursor on its first
   * cell, wherever the cursor was when it last shut (0x492FFD).
   */
  toggle(carrying: Slot[]): boolean
  close(): void
  /** Move the cursor. */
  move(dx: number, dy: number): void
  /** The skill under the cursor, or null when the menu is down. */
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
   * Draw it as a picture that drew it at `counter` left it, in the 640×480
   * units the rest of the dashboard uses. The cells stay what they were when
   * it shut, so it slides out with them.
   */
  draw(context: CanvasRenderingContext2D, viewWidth: number, viewHeight: number, strings: string[], counter: number): void
}

/**
 * What a pig can always do, whatever it is carrying — SKIP TURN is in the
 * menu of a pig with empty hands, so the menu always has something in it.
 */
const ALWAYS: Slot[] = [{ skill: SKILL.SKIP_TURN, amount: UNLIMITED }]

interface MenuArt {
  icons: SpriteSet
  frame: SpriteSet
  caption: { white: Font; grey: Font }
  count: Font
}

export function createSkillMenu(): SkillMenu {
  let art: MenuArt | null = null
  let up = false
  let slots: Slot[] = ALWAYS
  let cursor = 0

  /** What the menu shows: what the pig carries, then what it can always do. */
  const listFor = (carrying: Slot[]): Slot[] => [
    ...carrying,
    ...ALWAYS.filter((always) => !carrying.some((slot) => slot.skill === always.skill))
  ]

  return {
    async load() {
      if (art) return
      try {
        const [icons, frame, white, grey, count] = await Promise.all([
          loadArchiveBmps(MENU_ART),
          loadTims(FRAME_ART),
          loadFont(CAPTION_FONT, { colour: WHITE, stretch: BATTLE_STRETCH }),
          loadFont(CAPTION_FONT, { colour: GREY, stretch: BATTLE_STRETCH }),
          loadFont(COUNT_FONT)
        ])
        art = { icons, frame, caption: { white, grey }, count }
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
      slots = listFor(carrying)
      // Every opening puts the cursor back on the first cell: the opening
      // calls `Game::ClearMenu` (0x492A8B), which zeroes the cursor's column
      // and row (0x492FFD, 0x493003). The refresh while it is up does not
      // (0x491725 builds without it).
      cursor = 0
      up = true
      return true
    },

    close() {
      up = false
    },

    move(dx, dy) {
      if (!up || slots.length === 0) return
      // A row is four cells (0x49300A, 0x459308..0x459334).
      const step = dx + dy * COLUMNS
      const count = Math.min(slots.length, CELLS)
      cursor = (((cursor + step) % count) + count) % count
    },

    chosen: () => (up && slots.length > 0 ? slots[cursor].skill : null),

    selectable: () => up && slots.length > 0 && slots[cursor].amount !== 0,

    icon: (skill) => (art && skill !== null ? iconFor(art.icons, skill) : null),

    draw(context, viewWidth, viewHeight, strings, counter) {
      if (!art) return
      const { icons, frame, caption, count } = art
      const place = menuPlace(viewWidth, viewHeight, counter)

      // 0x4591F0: the frame. Its pieces go through the library's sort list;
      // its caption, below, is printed over them.
      for (const piece of framePieces(place, viewWidth)) {
        context.drawImage(frame.get(piece.name).image, piece.x, piece.y)
      }

      // 0x459550: one icon per cell, its count at its top left — unlimited ones
      // carry no number. The cells are `listFor`'s: a pig's own slots lie in
      // rising skill order (0x468F80, docs/facts/pig-slots.md), and the exe's
      // own passes over them are not built yet (#407).
      slots.slice(0, CELLS).forEach((slot, index) => {
        if (!cellShown(place, index, slot.skill, viewWidth)) return
        const cell = cellPoint(place, index)
        const icon = iconFor(icons, slot.skill)
        if (icon) context.drawImage(icon.image, cell.x, cell.y)
        if (slot.amount === UNLIMITED) return
        const at = countPoint(place, index)
        count.draw(context, String(shownAmount(slot.amount)), at.x, at.y)
      })

      const mark = highlightPoint(place, Math.min(cursor, CELLS - 1))
      context.drawImage(icons.get(HIGHLIGHT).image, mark.x, mark.y)

      // 0x4591F0 again: the cursor's cell's caption along the strip, which is
      // opaque, so it is laid last.
      const under = slots[cursor]
      const said = under === undefined ? null : captionOf(under, skillName(strings, under.skill))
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
