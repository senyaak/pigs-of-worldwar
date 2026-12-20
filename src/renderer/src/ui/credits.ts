// CREDITS — record 45, kind 16, the screen OPTIONS' CREDITS bar goes to
// (`frontend/credits.md`).
//
// **The bare backdrop and the words.** Kind 16 has no draw arm and no title
// (0x41E71C, 0x428B73), and the pig display its update sets up draws nothing
// on screen 45 (0x418D47): no pig, no voice. The words are the 18 name and
// role pairs, NAME at x 100 and ROLE at x 500 of the frontend's 1024 units,
// row `i` at the scroll's y + 80i, each LEFT-aligned at its box's edge
// (0x431B90) and printed through the **CHARS3** text object, not CHARS2
// (0x4290D1); one atlas, so the plain shade whatever the colour asks
// (0x430AC0, 0x431807). There is no −25 on this kind: the update's head zeroes
// the x it would come off (0x423E97), so the columns stand at 62 and 312.
//
// **The scroll is the wall clock's** (0x424AFD): `lib/game/credits.ts` takes
// the frame's own timestamp, never a tick count, so a slow frame moves the
// list as far as a fast one.
//
// **The keys**: SELECT is the back routine, to OPTIONS (0x42C8C8 →
// 0x42D790); ESC goes to the MAIN MENU, OPTIONS carrying no overlay link
// (0x47ED5F); the arrows do nothing (0x42A739, 0x42AAE8, 0x42AC83 → 0x428462).
// Either way the words go at once and the backdrop stands until the leave is
// done (0x425E27).

import {
  CREDIT_ROWS,
  NAME_X,
  ROLE_X,
  ROW_PITCH,
  creditsLeaveTick,
  creditsTick,
  drawnRows,
  freshCredits,
  nameText,
  roleText
} from '../../../lib/game/credits'
import type { CreditRowIndex, FrontendUnits, WallMs } from '../../../lib/game/credits'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { SCREEN, feText, loadFrontend } from './barScreen'
import { byId } from './dom'
import { FRONTEND_METRICS, loadFont } from './font'
import type { Font } from './font'
import { trackRows } from './mouseRows'
import type { RowBox } from './mouseRows'
import type { SpriteSet } from './sprites'
import { reportFailure } from '../failures/report'

/** The frontend's 1024×820 squeezed to 640×480, truncating toward zero as the
 * exe's scalers do (0x41ADB0, 0x41ADD0). */
const scaleX = (x: FrontendUnits): number => Math.trunc((x * 640) / 1024)
const scaleY = (y: FrontendUnits): number => Math.trunc((y * 480) / 820)

/** Where the two columns stand, in canvas pixels: the boxes' x through the
 * squeeze, the origin adding nothing on this kind (0x429131, 0x429160,
 * 0x423E97). Kept per screen so the console can nudge it (main.ts). */
const LAYOUT = { nameX: scaleX(NAME_X), roleX: scaleX(ROLE_X) }

/** The frontend's tick, and the most a hidden window catches up. */
const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

export type CreditsPhase = 'arriving' | 'here' | 'leaving' | 'gone'

/** A row as it was last DRAWN, in canvas pixels: the top of its letters, and
 * the left edge of the name and of the role. */
export interface DrawnCredit {
  row: CreditRowIndex
  y: number
  nameX: number
  roleX: number
  /** How wide each string came out, for a spec's paint check. */
  nameWidth: number
  roleWidth: number
  /** The letters' height, CHARS3's. */
  height: number
}

export interface CreditsScreen {
  load(): Promise<void>
  enter(): void
  leave(): void
  /** No row is lit on this screen; −1 always. */
  selected(): number
  /** The 18 names, fetext 503 + 2i. */
  labels(): string[]
  /** The 18 roles, fetext 504 + 2i. */
  values(): (string | null)[]
  /** Whether the words are still to come, or the screen is leaving. */
  flipping(): boolean
  phase(): CreditsPhase
  /** The scroll's y in the frontend's units, `[0x512950]`. */
  scroll(): FrontendUnits
  /** The rows the last frame drew. */
  drawn(): DrawnCredit[]
  layout: typeof LAYOUT
}

export function initCredits(handlers: {
  /** SELECT and BACKSPACE: the back routine, to the parent, OPTIONS
   * (0x42D790). */
  onBack: () => void
  /** ESC: to record 1, the main menu (0x47ED5F). */
  onMenu: () => void
}): CreditsScreen {
  const canvas = byId<HTMLCanvasElement>('credits-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height
  const layout = { ...LAYOUT }

  let art: SpriteSet | null = null
  let font: Font | null = null
  let visible = false
  let phase: CreditsPhase = 'gone'
  let state = freshCredits()
  /** Where the leave lands once it is done. */
  let destination: () => void = handlers.onBack
  let lastDrawn: DrawnCredit[] = []

  const leaveFor = (go: () => void): void => {
    if (phase === 'leaving' || phase === 'gone') return
    destination = go
    phase = 'leaving'
  }

  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuSelect') leaveFor(handlers.onBack)
    else if (action === 'menuBack') {
      // Refused until the screen stands (`[0x512E48]`).
      if (phase === 'here') leaveFor(handlers.onBack)
    } else if (action === 'menuEscape') leaveFor(handlers.onMenu)
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  // THE MOUSE (docs/facts/menu.md): a click anywhere is SELECT, back to
  // OPTIONS. The exe has no pointer; this is the remake's.
  const whole = (): RowBox[] => (visible ? [{ x: 0, y: 0, width: SCREEN.width, height: SCREEN.height }] : [])
  trackRows(canvas, whole, (row) => {
    if (row === 0) leaveFor(handlers.onBack)
  })

  const advance = (now: WallMs): void => {
    if (phase === 'arriving' || phase === 'here') {
      creditsTick(state, now)
      if (phase === 'arriving' && state.wordsShown) phase = 'here'
    } else if (phase === 'leaving') {
      if (creditsLeaveTick(state)) {
        phase = 'gone'
        queueMicrotask(destination)
      }
    }
  }

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art) return
    context.drawImage(art.get('pigbkpc1').image, 0, 0)
    lastDrawn = []
    if (!font) return
    for (const { row } of drawnRows(state)) {
      // A glyph lands at scaleY(origin) + scaleY(box y), the box at 80 rows
      // down (0x43175B..0x4317B0, 0x4290E0).
      const top = scaleY(state.y) + scaleY(ROW_PITCH * row)
      const name = feText(nameText(row))
      const role = feText(roleText(row))
      const nameX = layout.nameX
      const roleX = layout.roleX
      font.draw(context, name, nameX, top)
      font.draw(context, role, roleX, top)
      lastDrawn.push({ row, y: top, nameX, roleX, nameWidth: font.measure(name), roleWidth: font.measure(role), height: font.height })
    }
  }

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    let due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    if (due > MOST_TICKS) due = MOST_TICKS
    for (let i = 0; i < due; i++) advance(now)
    draw()
  }

  return {
    async load() {
      if (art) return
      try {
        const [shared, letters] = await Promise.all([
          loadFrontend(),
          loadFont('CHARS3', { metrics: FRONTEND_METRICS })
        ])
        art = shared.art
        font = letters
      } catch (error) {
        reportFailure('loading CREDITS', error)
      }
    },
    enter() {
      visible = true
      state = freshCredits()
      phase = 'arriving'
      lastDrawn = []
      ticked = performance.now()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    },
    leave() {
      visible = false
      cancelAnimationFrame(frame)
    },
    selected: () => -1,
    labels: () => Array.from({ length: CREDIT_ROWS }, (_, row) => feText(nameText(row))),
    values: () => Array.from({ length: CREDIT_ROWS }, (_, row) => feText(roleText(row))),
    flipping: () => phase !== 'here',
    phase: () => phase,
    scroll: () => state.y,
    drawn: () => lastDrawn.map((row) => ({ ...row })),
    layout
  }
}
