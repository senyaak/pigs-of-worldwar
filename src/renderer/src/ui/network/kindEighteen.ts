// Kind 18, the LOAD family's furniture shifted 77 px right, worn by NETWORK:
// CONNECT and NETWORK: GAMES (`frontend/load-save.md`,
// `frontend/network-connect.md` § What the five screens share, in the disasm
// repo).
//
// - The draw arm is LOAD's, 0x41DF4A, with `ebp` 0x4D (0x41DF55): the eight
//   `pclit` plates at x 385 + 77, `pcsav` at 77, the info panel at 474 + 77,
//   held shut. There is no widget pass, so no plate blinks.
// - The rows are kind 18's boxes, 0x4C1D58 (`ui/itemBox.ts`): the lit row in
//   (120, 120, 75), the light letters, the rest in (80, 80, 45), the plain
//   ones (0x4296C8..0x4296F4); the title in kind 18's box, plain.
// - UP and DOWN wrap over the rows (0x42A739, 0x42A8A9). No sound on a move.
//
// The screen draws at rest. What records 47 and 48 seed their motion with on
// entry was not read (`frontend/network-connect.md` § What the five screens
// share): senyaak/pigs-of-worldwar#701's PR names the issue that owns it.

import { SCREEN, feText, loadFrontend } from '../barScreen'
import type { Font } from '../font'
import { loadSprites } from '../sprites'
import type { SpriteSet } from '../sprites'
import { ItemKind, itemBoxes } from '../itemBox'
import { TitledKind, titleBox } from '../titleBox'
import { titleFont } from '../titlePrinter'
import { controller } from '../../input/controller'
import { MENU_BINDINGS } from '../../input/actions'
import type { Action } from '../../input/actions'
import type { SelectAnswer } from '../../input/controller'
import { reportFailure } from '../../failures/report'
import { typedChar } from './typing'

/** The LOAD family's pieces moved right by kind 18's `ebp` (0x41DF55). */
const SHIFT = 0x4d
const ART = ['pigbkpc1', 'pcsav', 'pclit0', 'pcsvinf0']
/** The draw arm's numbers at rest (0x41DF4A, `frontend/load-save.md`). */
const kindEighteenLayout = (): KindEighteenLayout => ({
  frame: { x: SHIFT, y: 43 },
  plates: { x: 385 + SHIFT, y: [104, 137, 169, 204, 238, 271, 303, 338] },
  panel: { x: 474 + SHIFT, y: 73 }
})

/** Where the furniture stands, editable from the console like every screen's. */
export interface KindEighteenLayout {
  frame: { x: number; y: number }
  plates: { x: number; y: number[] }
  panel: { x: number; y: number }
}

export interface KindEighteen {
  load(): Promise<void>
  enter(): void
  leave(): void
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  layout: KindEighteenLayout
  /** A character typed, as the window's WM_CHAR hands it: the spec's way in. */
  type(char: string): void
}

export function initKindEighteen(spec: {
  canvas: HTMLCanvasElement
  /** The record's title, a fetext id. */
  title: number
  /** The rows' words as they stand. */
  rows: () => string[]
  /** The lit row. */
  lit: () => number
  /** Whether the menu KEYS are shut out (the address entry, 0x47EC0A). The pad
   * is not: its poll has no such test (0x418394). */
  locked: () => boolean
  /** Whether the screen stands still, a search running (0x4605F9). */
  frozen: () => boolean
  /** A menu action: a key's while they are not shut out, the pad's always. */
  onAction: (action: Action) => SelectAnswer | void
  /** A typed character. */
  onChar: (char: string) => void
  /** The screen comes up. */
  onEnter: () => void
  /** The screen is left. */
  onLeave: () => void
}): KindEighteen {
  const canvas = spec.canvas
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height
  let art: SpriteSet | null = null
  let fonts: { lit: Font; plain: Font; titled: Font } | null = null
  let loaded = false
  let visible = false
  const layout = kindEighteenLayout()
  const boxes = itemBoxes(ItemKind.Network)
  const titleAt = titleBox(TitledKind.Network)

  controller.onAction((action) => {
    if (!visible || spec.frozen()) return
    return spec.onAction(action)
  })
  controller.bindKeyboard(() => visible && !spec.locked() && !spec.frozen(), MENU_BINDINGS)
  // Registered after the menu keys: a key they take never reaches here.
  window.addEventListener('keydown', (event) => {
    if (!visible || spec.frozen()) return
    const char = typedChar(event)
    if (char === null) return
    event.preventDefault()
    spec.onChar(char)
  })

  const centred = (font: Font, text: string, left: number, width: number): number =>
    Math.round(left + (width - font.measure(text)) / 2)

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !fonts) return
    // The panel, the frame, the plates, then the words (`frontend/load-save.md`
    // § The ORDER): the frame covers the panel's left edge.
    context.drawImage(art.get('pigbkpc1').image, 0, 0)
    context.drawImage(art.get('pcsvinf0').image, layout.panel.x, layout.panel.y)
    context.drawImage(art.get('pcsav').image, layout.frame.x, layout.frame.y)
    const plate = art.get('pclit0').image
    for (const y of layout.plates.y) context.drawImage(plate, layout.plates.x, y)
    const { lit: light, plain, titled } = fonts
    const lit = spec.lit()
    spec.rows().forEach((text, row) => {
      const box = boxes[row]
      if (box === undefined) return
      const font = row === lit ? light : plain
      font.draw(context, text, centred(font, text, box.x, box.width), box.y)
    })
    const title = feText(spec.title)
    titled.draw(context, title, centred(titled, title, titleAt.x, titleAt.width), titleAt.y)
  }

  let frame = 0
  const paint = (): void => {
    frame = requestAnimationFrame(paint)
    // The menu stands still while a search runs: no pass, no picture.
    if (!spec.frozen()) draw()
  }
  const run = (on: boolean): void => {
    if (on && loaded && frame === 0) frame = requestAnimationFrame(paint)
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
        fonts = { lit: shared.lit, plain: shared.plain, titled: titleFont(TitledKind.Network, shared) }
        art = sprites
      } catch (error) {
        reportFailure(`loading the ${feText(spec.title)} screen`, error)
        return
      }
      loaded = true
      run(visible)
    },
    enter() {
      visible = true
      spec.onEnter()
      run(true)
    },
    leave() {
      if (visible) spec.onLeave()
      visible = false
      run(false)
    },
    selected: spec.lit,
    labels: spec.rows,
    values: () => spec.rows().map(() => null),
    flipping: () => !loaded || spec.frozen(),
    layout,
    type(char) {
      if (visible && !spec.frozen()) spec.onChar(char)
    }
  }
}
