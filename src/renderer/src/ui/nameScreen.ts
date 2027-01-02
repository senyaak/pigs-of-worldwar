// PLEASE NAME YOUR TEAM — record 15, and the frontend's fourth layout.
//
// Kind 0 serves the two name entries and the level code, and it has no bars at
// all: the alphabet is `fetext` 0, a plain string of 42 characters, and the
// cursor is `[record+0x0C]` — the very field every other kind uses for "which
// item is lit" (0x4284D0). Three values past the end of that string are three
// keys of their own, `chardel` / `charspc` / `charent`, and the walk at
// 0x42AE30 puts them in one more column beside the grid. All of that is in
// `lib/game/nameEntry.ts`, which is where the rules live and where they are
// tested; this file is the picture.
//
// **The placement is READ now, every blit of it** (2026-08-13), and the one
// thing that was open — whether the arm's coordinates go through the frontend's
// resolution scalers — is settled: `[0x51F120]` is SET for the whole frontend
// (0x426A3F, and the three sites an older note called writers are all `mov
// eax,[51F120h]` READS), so `scaleX` is `v·640/1024` and `scaleY` is
// `v·480/820`, both truncated. SELECT TEAM is the proof rather than this
// screen: its lamp steps `2·scaleY(20·row)` = 0, 22, 46, 70, 92, 116, which is
// the text rows' own 0, 22, 45, 70, 92, 115 — unscaled it would be 40 a row and
// nothing would line up.
//
// So the screen is a PANEL with a bar inlaid at the top of it:
//
// - the panel is `alpha02..08`, the seven frames of **widget 18** — the very
//   widget the entrance walks 0 → 6 — drawn whole at `(168, 2·scaleY(y) − 48)`
//   with two 30-row bands of its own top edge above it at −74 and −102, which
//   is how it reaches off the top of the screen. Its frames are 368×192,
//   352×256, 320×288, 304×320, 304×336 and twice 304×352, so the panel UNROLLS
//   downward as the widget walks and comes to rest at 168..472 — dead centre of
//   a 640-wide screen — by 384.
// - the bar is `propoint` tiled at y 4: a cap at x 184, twelve middles from 204
//   stepping 20, a cap at 432, each 20×60, and a single source row stretched
//   100 tall above both caps — the rail it drops in on, since the bar falls
//   from −700 and the panel does not move under it.
//
// The x's are `scaleX([0x512CE4]) + 130 + step + 35`, where `step` is the arm's
// own stack table [51, 35, 35, 19, 3, 3, 3, 3] read BACKWARD by **widget 20**'s
// frame — a widget this screen never walks, so the step is 3 and the panel's x
// is 168.
//
// The GRID is the exe's too: ten letters across and five down, the three keys
// an eleventh column, every pen worked out by the text object from kind 0's
// item box and two CHARS2 glyphs (`ui/nameGrid.ts`).

import { loadFrontend, SCREEN, feText } from './barScreen'
import { byId } from './dom'
import { FRONTEND_METRICS } from './font'
import type { Font } from './font'
import { NamePhase, REST, nameMotion } from './nameMotion'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { listenNameKeys } from '../input/nameKeys'
import { trackRows } from './mouseRows'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { SILENT } from '../audio/bank'
import type { Bank } from '../audio/bank'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import {
  ALPHABET,
  KEYS,
  PIG_NAME_MAX,
  TEAM_NAME_MAX,
  keyAt,
  keyCursor,
  lineText,
  litCellShows,
  moveCursor,
  newEntry,
  press,
  type as typeCharacter
} from '../../../lib/game/nameEntry'
import { CODE_LENGTH } from '../../../lib/game/generated/levelCode'
import type { Alphabet, NameEntry } from '../../../lib/game/nameEntry'
import { reportFailure } from '../failures/report'
import { TitledKind, titleBox } from './titleBox'
import { printBigTitle, titleFont } from './titlePrinter'
import { CHARS2_GLYPHS, GRID_BOX, ICON_RISE, gridCorner, keyPen, letterPen, nameGrid } from './nameGrid'
import type { NameGrid } from './nameGrid'
import { walkRecord } from './settled'
import { drawParticles, tickParticles } from './particles/list'
import { FrontendKind } from './particles/kinds'

/** The panel's seven frames, in the order widget 18's builder walks them
 * (0x41F8A3, `[0x511A48 + 4·frame]`). The entrance asks for frame 6, so
 * `alpha08` is what the screen comes to rest wearing. */
const PLATES = ['alpha02', 'alpha03', 'alpha04', 'alpha05', 'alpha06', 'alpha07', 'alpha08']

/** What kind 0's loader arm (0x4228F9) brings that this screen blits. The
 * loader brings `charent` too (0x423CF9), and the grid never asks for it: its
 * third key is the word OK (`ui/nameGrid.ts`). */
const ART = ['pigbkpc1', 'propoint', ...PLATES, 'chardel', 'charspc']

/** The keys' column, top to bottom: two icons and a word — fetext 462, `OK`
 * (0x431562, 0x4315AA, 0x431610). */
const KEY_ICONS = { delete: 'chardel', space: 'charspc' } as const
const OK_TEXT = 462

/** `Fesounds.srl` entry 4 at volume 40 — every keypress (0x42AF71). */
const KEYPRESS = { name: 'CLICK1', gain: 0.4 }

/** ENTER refused on an emptied name: entry 21 at 100, over the keypress's own
 * (0x42B045..0x42B048). */
const REFUSED = { name: 'CRUNCH', gain: 1 }

/**
 * fetext: record 15's title, and record 13's — the same kind-0 machine names
 * a TEAM (thirteen letters, 0x42CFBD) or a PIG (seven, 0x42CEB7's own max). Which is
 * `use`'s to say, with the name it has now; the buffer starts empty either way,
 * the exe's own.
 */
const TITLES = { team: 57, pig: 52, code: 47 } as const
export type Naming = keyof typeof TITLES

/** Each entry's maximum, `[0x4C1F40]`: 13 for a team (0x42CFBD), 7 for a pig
 * (0x42CEB7), 11 for record 11's level code (0x42CE6E; `frontend/name-entry.md`). */
const MAXIMA: Record<Naming, number> = { team: TEAM_NAME_MAX, pig: PIG_NAME_MAX, code: CODE_LENGTH }

/** fetext the alphabet is read from: 0, but 784 for the level code, which
 * ships identical (0x4284D0, 0x431399; `frontend/name-entry.md` § The alphabet). */
const ALPHABET_TEXT: Record<Naming, number> = { team: 0, pig: 0, code: 784 }

/** Widget 18 IS the panel, and the gate the entrance walks is the panel
 * unrolling: frame 0 is `alpha02` and frame 6 `alpha08`. */
const PLATE_FRAMES = PLATES.length - 1

/** The grid for the alphabet the exe ships, before the strings are read; the
 * screen works the same out again from `fetext` 0 when it loads. */
const SHIPPED_GRID = nameGrid(ALPHABET, CHARS2_GLYPHS)

const alphabetOf = (letters: string, shape: NameGrid): Alphabet => ({
  letters,
  columns: shape.columns,
  rows: shape.rows
})

/**
 * Where each piece lands, and every number here is the arm's own — see the
 * file's header for how each was read. Nudge one from the console
 * (`pow.screen.layout.name.grid.x += 8`, then `pow.screen.print()`).
 */
const LAYOUT = {
  /** `propoint` tiled: the cap at `x`, middles from `repeat` stepping `step`
   * while they fit before `tail`, and the far cap at `tail`, each 20 wide out
   * of a 60×60 sprite and 60 tall (0x41DDDB..0x41DEDE). Above each cap the
   * source's top row is stretched `rail` tall — the bar's own runners, which
   * only show while it is falling. */
  field: { x: 184, repeat: 204, step: 20, tail: 432, cell: 20, y: 4, height: 60, rail: 100 },
  /** The panel: `alpha02..08` whole at (`x`, `drop` below the doubled
   * entrance), with two `band.height`-row bands of its own top (from source row
   * `band.rows`) at the two offsets above it. */
  plate: { x: 168, drop: -48, band: { rows: 2, height: 30, at: [-74, -102] } },
  /** The letter grid's box, in the frontend's units: where its pens start
   * with the screen's own x and y as the origin (`ui/nameGrid.ts`). */
  grid: { x: GRID_BOX.x, y: GRID_BOX.y }
}

/**
 * The words.
 *
 * The TITLE is the exe's: kind 0's arm prints it in a box of its own,
 * (208, 36) 600 × 60, at the origin (0, the name field's y) — x 130, y 21,
 * 375 wide at rest, centred on 317.5 (0x42863B..0x428772,
 * `frontend/name-entry.md` § The title). It rides the FIELD's fall and never
 * the screen's own two axes (`ui/titleBox.ts`). The per-kind tables' row is
 * never drawn with: the (370, 94) 400 this used to fold was kind 15's row,
 * read by the record's number.
 *
 * The typed LINE has a box of its own too, in the frontend's units: (304, 82)
 * 400 wide from the screen's own x and y, squeezed once, so at rest it is
 * centred on x 315 with its top at y 88. It rides the panel and never the bar
 * (0x428665..0x42868D, `frontend/name-entry-line.md`).
 */
const TEXT = {
  title: titleBox(TitledKind.NameEntry),
  name: { x: 304, y: 82, width: 400 }
}

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

export type NameLayout = typeof LAYOUT & { text: typeof TEXT }

const cloneLayout = (): NameLayout => ({
  field: { ...LAYOUT.field },
  plate: { ...LAYOUT.plate, band: { ...LAYOUT.plate.band, at: [...LAYOUT.plate.band.at] } },
  grid: { ...LAYOUT.grid },
  text: { title: { ...TEXT.title }, name: { ...TEXT.name } }
})

export interface NameScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  /** Whose name the next entry is, and the name it has now, null for the level
   * code, which has none. Set before `enter`; it stays until set again. */
  use(which: Naming, old: string | null): void
  /** What has been typed so far. */
  typed(): string
  /** Where the cursor is, as the exe keeps it: an index into the alphabet, or
   * one of the three past its end. */
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  /** A letter or SPACE of the keyboard: its cell pressed, and the cursor on OK
   * (0x42E440..0x42E4F8). Any other character types nothing. */
  type(character: string): void
  layout: NameLayout
}

export function initNameScreen(handlers: {
  /** The name the player settled on; `kept` when it is the old one, taken
   * before anything was typed. */
  onName: (name: string, kept: boolean) => void
  /** BACKSPACE with no name typed, the back routine. */
  onBack: () => void
  /** ESC. */
  onEscape: () => void
}): NameScreen {
  const canvas = byId<HTMLCanvasElement>('name-screen')
  const layout = cloneLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let plain: Font | null = null
  let titled: Font | null = null
  let loaded = false
  let visible = false

  /** The alphabet is read from `fetext` the way the original reads it; the
   * constant is only the fallback for a stripped install. */
  let shape: NameGrid = SHIPPED_GRID
  let grid: Alphabet = alphabetOf(ALPHABET, SHIPPED_GRID)
  let naming: Naming = 'team'
  let oldName: string | null = null
  let entry: NameEntry = newEntry(grid, oldName)
  /** The two blinks' counts, in frames drawn. Neither starts over with the
   * screen: the exe resets them nowhere on the way in, so the phase carries
   * over from the last name entry. */
  let oldNameFrame = 0
  let litCellFrame = 0
  const nameMax = (): number => MAXIMA[naming]
  /** The grid off the alphabet this entry reads, falling back to the constant
   * only when the install has no strings at all. */
  const readGrid = (): void => {
    const letters = feText(ALPHABET_TEXT[naming]) || ALPHABET
    shape = nameGrid(letters, CHARS2_GLYPHS)
    grid = alphabetOf(letters, shape)
  }

  /** Where the screen stands, and what it is doing (`ui/nameMotion.ts`). */
  const motion = nameMotion()
  let leaving: (() => void) | null = null

  /** The frontend authors in 1024×820; a screen number comes back through
   * these, which are the exe's own 0x41ADB0 and 0x41ADD0. */
  const scaleX = (value: number): number => Math.trunc((value * SCREEN.width) / 1024)
  const scaleY = (value: number): number => Math.trunc((value * SCREEN.height) / 820)

  /** The arm's own two scalars: every piece of the panel is placed at
   * `2·scaleY(y) + k`, and across by the screen's own x. */
  const doubled = (): number => 2 * scaleY(motion.cells().y)
  const alongScreen = (): number => scaleX(motion.cells().x - REST.x)
  /** The grid's corner: the screen's own x and y are the text object's
   * origin, squeezed once (`ui/nameGrid.ts`). */
  const corner = (): { x: number; y: number } => gridCorner(motion.cells(), layout.grid)
  /** …and the field carries its own, undoubled. */
  const fieldOffset = (): number => scaleY(motion.cells().field - REST.field)

  const move = (dx: number, dy: number): void => {
    const next = moveCursor(entry, dx, dy, grid)
    if (next.cursor === entry.cursor) return
    entry = next
    bank.play(KEYPRESS.name, { gain: KEYPRESS.gain })
  }

  /** SELECT on the lit cell: true only when it accepts a name, a letter, SPACE
   * or DELETE having no answer (0x42B0C2..0x42B0C8; `frontend/return-click.md`). */
  const choose = (): boolean => {
    if (motion.phase() !== NamePhase.Here) return false
    const result = press(entry, grid, nameMax())
    entry = result.entry
    bank.play(KEYPRESS.name, { gain: KEYPRESS.gain })
    if (result.refused) bank.play(REFUSED.name, { gain: REFUSED.gain })
    if (result.accepted === undefined) return false
    const name = result.accepted
    const kept = result.kept === true
    leaving = () => handlers.onName(name, kept)
    motion.leave()
    return true
  }

  const navigate = (go: () => void): void => queueMicrotask(go)

  /** BACKSPACE with a name typed puts the cursor on DELETE and presses it, so
   * it drops the last letter (0x42D969..0x42D988: the cell is `[0x51AAF0]`, the
   * alphabet's own length); with none it is the back routine, and the old name
   * stands. Either way refused until the screen stands (`[0x512E48]`). */
  const back = (): void => {
    if (motion.phase() !== NamePhase.Here) return
    if (entry.name === '') {
      navigate(handlers.onBack)
      return
    }
    entry = { ...entry, cursor: keyCursor('delete', grid) }
    choose()
  }

  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuUp') move(0, -1)
    else if (action === 'menuDown') move(0, 1)
    else if (action === 'menuLeft') move(-1, 0)
    else if (action === 'menuRight') move(1, 0)
    else if (action === 'menuSelect') return choose()
    else if (action === 'menuBack') back()
    else if (action === 'menuEscape') navigate(handlers.onEscape)
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  /** A key that types. Its route asks nothing of the entrance: the cell's press
   * wants only the record shown to be the current one (0x42AF61..0x42AF69). */
  const type = (character: string): void => {
    if (!visible || motion.phase() === NamePhase.Leaving || motion.phase() === NamePhase.Gone) return
    const next = typeCharacter(entry, grid, nameMax(), character)
    if (next === null) return
    entry = next
    bank.play(KEYPRESS.name, { gain: KEYPRESS.gain })
  }
  listenNameKeys(() => visible, type)

  /** The keyboard's cells as mouse boxes, in CURSOR order, box index = cursor
   * index, the three keys after the alphabet exactly as the cursor space has
   * them. Each box is one step of the grid wide and tall with the cell's pen
   * inside it, so the boxes tile the grid; the keys' are as wide as an icon
   * and a step's margin. The pointer is the remake's, under play's rule that
   * the mouse works every menu (`docs/facts/menu.md`). Empty until the panel has unrolled: cells that are
   * not drawn are not clicked. */
  const cellBoxes = (): { x: number; y: number; width: number; height: number }[] => {
    if (!visible || motion.phase() !== NamePhase.Here || !art) return []
    if (Math.min(motion.cells().gate, PLATE_FRAMES) !== PLATE_FRAMES) return []
    const topLeft = corner()
    const marginX = Math.trunc((shape.step.x - shape.cell) / 2)
    const marginY = Math.trunc((shape.step.y - CHARS2_GLYPHS.cell.height) / 2)
    const boxes: { x: number; y: number; width: number; height: number }[] = []
    for (let i = 0; i < grid.letters.length; i++) {
      const pen = letterPen(shape, i, shape.cell)
      boxes.push({
        x: topLeft.x + pen.x - marginX,
        y: topLeft.y + pen.y - marginY,
        width: shape.step.x,
        height: shape.step.y
      })
    }
    const icon = art.get(KEY_ICONS.delete)
    for (let i = 0; i < KEYS.length; i++) {
      const pen = keyPen(shape, i)
      boxes.push({
        x: topLeft.x + pen.x - marginX,
        y: topLeft.y + pen.y - marginY,
        width: icon.width + 2 * marginX,
        height: shape.step.y
      })
    }
    return boxes
  }
  // The mouse types too (play's rule — ui/mouseRows.ts): a click puts the
  // cursor on the cell and presses it, the way a keyboard clicks; hovering
  // walks the light there a cell at a time, in `advance` below.
  const mouse = trackRows(canvas, cellBoxes, (cell) => {
    if (cell < 0 || motion.phase() !== NamePhase.Here) return
    if (entry.cursor !== cell) {
      entry = { ...entry, cursor: cell }
      bank.play(KEYPRESS.name, { gain: KEYPRESS.gain })
    }
    choose()
  })

  /** The typed line, centred across its box: the measure is a letter's width
   * and the tracking, a space its own 8 alone, the last tracking taken off
   * (0x431910; `frontend/name-entry-line.md`). */
  const drawLine = (context: CanvasRenderingContext2D, font: Font, text: string): void => {
    if (text === '') return
    const box = layout.text.name
    const cells = motion.cells()
    printBigTitle(context, font, text, {
      x: scaleX(cells.x + box.x),
      y: scaleY(cells.y + box.y),
      width: scaleX(box.width)
    })
  }

  /** The backdrop, which is no record's (0x418BC0), and the screen over it
   * once it has moved off its start pair (0x4278A0..0x4278BB). */
  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !plain || !titled) return
    context.drawImage(art.get('pigbkpc1').image, 0, 0)
    if (motion.drawn()) drawScreen(context, art, plain, titled)
  }

  const drawScreen = (
    context: CanvasRenderingContext2D,
    art: SpriteSet,
    plain: Font,
    titled: Font
  ): void => {
    // The panel rides the screen's own two axes; the FIELD carries a third of
    // its own, which does not move until the gate widget has walked.
    const alongField = fieldOffset()

    // The PANEL — widget 18's own frame, so it unrolls downward as the gate
    // walks. Two bands of its top edge go down first and the whole plate over
    // them, which is the arm's order (0x41DD48, 0x41DD62, then 0x41DD77).
    const frame = Math.min(motion.cells().gate, PLATE_FRAMES)
    const plate = art.get(PLATES[frame])
    const plateX = layout.plate.x + alongScreen()
    const plateTop = doubled() + layout.plate.drop
    const band = layout.plate.band
    for (const above of band.at)
      context.drawImage(
        plate.image,
        0, band.rows, plate.width, band.height,
        plateX, doubled() + above, plate.width, band.height
      )
    context.drawImage(plate.image, plateX, plateTop)

    // The BAR the title stands on: one cap, a run of middles, one cap —
    // `propoint` sliced 20 columns at a time, which is the arm's own step —
    // and above each cap the source's top row stretched into a rail. It does
    // NOT ride the screen's x; it has a fall of its own and nothing else.
    const field = art.get('propoint')
    const box = layout.field
    const fieldY = box.y + alongField
    const slice = (from: number, x: number): void =>
      context.drawImage(
        field.image,
        from, 0, box.cell, field.height,
        x, fieldY, box.cell, box.height
      )
    const rail = (x: number): void =>
      context.drawImage(
        field.image,
        0, 0, box.cell, 1,
        x, fieldY - box.rail, box.cell, box.rail
      )
    slice(0, box.x)
    rail(box.x)
    for (let x = box.repeat; x < box.tail; x += box.step) slice(box.cell, x)
    slice(field.width - box.cell, box.tail)
    rail(box.tail)

    // Everything ON the panel: the line, ten letters across and five rows
    // down, and the keys' column beside them, at the text object's own pens.
    // All of it stands at one hide value, `[0x512EB0]` (ui/nameMotion.ts).
    if (motion.lettered()) {
      drawLine(context, plain, lineText(entry, nameMax(), oldNameFrame))

      // One shade for every cell: the one under the cursor is told by its
      // blink (0x431650).
      const key = keyAt(entry, grid)
      const litShows = litCellShows(litCellFrame, key === 'delete' || key === 'space')
      const topLeft = corner()
      for (let i = 0; i < grid.letters.length; i++) {
        if (i === entry.cursor && !litShows) continue
        const letter = grid.letters[i]
        // The cell centres the glyph's own `.tab` width, which is what a
        // frontend font advances less its tracking.
        const pen = letterPen(shape, i, plain.measure(letter) - FRONTEND_METRICS.tracking)
        plain.draw(context, letter, topLeft.x + pen.x, topLeft.y + pen.y)
      }

      // The three keys, a row each: DELETE and SPACE are icons, blitted a
      // little above their pens; OK is a word, printed from its pen.
      for (let i = 0; i < KEYS.length; i++) {
        const name = KEYS[i]
        if (key === name && !litShows) continue
        const pen = keyPen(shape, i)
        const x = topLeft.x + pen.x
        const y = topLeft.y + pen.y
        if (name === 'enter') {
          plain.draw(context, feText(OK_TEXT), x, y)
          continue
        }
        const sprite = art.get(KEY_ICONS[name])
        context.drawImage(sprite.image, x, y - ICON_RISE)
      }
    }

    // The title rides the field alone: its origin is (0, the field's y), so
    // the screen's own axes never reach it (0x428754).
    const { title } = layout.text
    printBigTitle(context, titled, feText(TITLES[naming]), { ...title, y: title.y + alongField })
  }

  /** One frontend tick: the motion, the pointer's half of the cursor, and the
   * handing over once the screen has gone. */
  const advance = (): void => {
    walkRecord(motion.phase() === NamePhase.Leaving || motion.phase() === NamePhase.Gone)
    motion.tick()
    // The pointer's half of the cursor: walk it toward the hovered cell one
    // step a tick, columns first, exactly as the arrows move it — and let a
    // parked pointer go once the cursor has arrived, so the keys stay free.
    if (motion.phase() === NamePhase.Here) {
      const over = mouse.hovered()
      if (over === entry.cursor) mouse.clear()
      else if (over >= 0) {
        const count = grid.letters.length
        const columnOf = (i: number): number => (i >= count ? grid.columns : i % grid.columns)
        const rowOf = (i: number): number => (i >= count ? i - count : Math.floor(i / grid.columns))
        const dc = Math.sign(columnOf(over) - columnOf(entry.cursor))
        if (dc !== 0) move(dc, 0)
        else move(0, Math.sign(rowOf(over) - rowOf(entry.cursor)))
      }
    }
    if (motion.phase() === NamePhase.Gone && leaving) {
      const go = leaving
      leaving = null
      navigate(go)
    }
  }

  let frame = 0
  let ticked = 0
  /** One picture. The blinks count the front end's own frames, one a display
   * refresh (`scale/frontend-frame-rate.md`), which is what an animation frame
   * is; the motion still runs on the 40 ms tick (docs/facts/menu.md). */
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    let due = Math.max(0, Math.floor((now - ticked) / TICK_MS))
    if (due === 0 && !motion.drawn()) return
    ticked += due * TICK_MS
    if (due > MOST_TICKS) due = MOST_TICKS
    // Every frontend screen pumps the frontend's one particle list after its
    // own update and paints it over itself (ui/particles/list.ts).
    for (let i = 0; i < due; i++) {
      advance()
      tickParticles({ kind: FrontendKind.NameEntry })
    }
    if (motion.drawn()) {
      litCellFrame++
      if (entry.old !== null) oldNameFrame++
    }
    draw()
    const context = canvas.getContext('2d')
    if (context) drawParticles(context)
  }
  const run = (on: boolean): void => {
    if (on && loaded && frame === 0) {
      ticked = performance.now()
      frame = requestAnimationFrame(paint)
    }
    if (!on && frame !== 0) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  return {
    async load() {
      if (loaded) return
      try {
        const [shared, sprites] = await Promise.all([loadFrontend(), loadSprites(ART)])
        bank = shared.bank
        plain = shared.plain
        titled = titleFont(TitledKind.NameEntry, shared)
        art = sprites
      } catch (error) {
        reportFailure('loading the name screen', error)
        return
      }
      // fetext 0 IS the alphabet — the exe reads it from there and so does
      // this.
      readGrid()
      // Entered before its alphabet was read, the cursor was put past the end
      // of another one.
      entry = newEntry(grid, oldName)
      loaded = true
      run(visible)
    },
    leave() {
      visible = false
      run(false)
    },
    enter() {
      visible = true
      motion.restart()
      entry = newEntry(grid, oldName)
      leaving = null
      draw()
      run(true)
    },
    use(which, old) {
      naming = which
      oldName = old
      if (loaded) readGrid()
    },
    typed: () => entry.name,
    selected: () => entry.cursor,
    labels: () => [feText(TITLES[naming])],
    values: () => [entry.name],
    flipping: () => motion.phase() !== NamePhase.Here,
    type,
    layout
  }
}
