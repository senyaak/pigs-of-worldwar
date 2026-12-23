// CONTROLLER SETUP — record 41, kind 15, the screen OPTIONS' CONTROLS bar
// goes to (`frontend/controller-setup.md`, `frontend/options-family.md`).
//
// **One poster and the words.** `pckey000..006`, 410×480, blitted once at
// (156 + scaleX(x), 25) on the frame widget 0 stands on (0x41DF17). It
// arrives ROLLED UP, 200 to the right: the update unrolls it 0 → 6 a frame a
// tick with `Indu013` on frame 0, and once past frame 2 springs the x home
// (gain 2, damping 11, cap 20); the words show on frame 6 (0x425114). It
// leaves the other way: the words go at once, the x springs out to 500, and
// past 400 the poster rolls back up with `Indu013` again; the screen is gone
// when it stands at 500 on frame 0 (0x426304).
//
// **The words** are the title and six of the twelve rows — FORWARD … PAUSE
// on the left, the key on the right, and under the key, for ACTION and the
// rows after it, the pad's JOY BUTTON — in the boxes `frontend/controller-
// setup.md` lists, centred, in the plain shade, riding the poster's x. The
// lit label BLINKS, and while a capture is armed its key blinks with it.
//
// What a press means is `lib/game/controllerSetup.ts`; the bindings it writes
// are the app's one copy, `input/bindings.ts`.

import {
  ROW_LABEL_TEXT,
  ROWS,
  SETUP_TITLE,
  SetupVerb,
  blinkTick,
  captureRead,
  enterSetup,
  freshSetup,
  setupMove,
  setupSelect,
  shownRows
} from '../../../lib/game/controllerSetup'
import type { SetupSound } from '../../../lib/game/controllerSetup'
import { JOY_BUTTON_TEXT, ROW_WORDS, keyNameText, padButtonNumber, rowTakesPad } from '../../../lib/game/controlBindings'
import type { BindingRow, ScanCode } from '../../../lib/game/controlBindings'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { SILENT } from '../audio/bank'
import type { Bank } from '../audio/bank'
import { bindings } from '../input/bindings'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { readButtons } from '../input/pad'
import { SCAN_CODES } from '../input/scanCodes'
import { SCREEN, feText, loadFrontend } from './barScreen'
import { byId } from './dom'
import type { Font } from './font'
import { widget } from './frames'
import { canvasPoint, trackRows } from './mouseRows'
import { spring, still } from './springs'
import type { Spring } from './springs'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { reportFailure } from '../failures/report'
import { ItemKind, itemBoxes } from './itemBox'
import { TitledKind, titleBox } from './titleBox'
import { titleFont } from './titlePrinter'

/** The frontend's 1024×820 squeezed to 640×480 (0x41ADB0, 0x41ADD0). */
const scaleX = (x: number): number => Math.trunc((x * 640) / 1024)
const scaleY = (y: number): number => Math.trunc((y * 480) / 820)

/** The poster's seven frames, rolled up (0) to unrolled (6). */
const POSTER = ['pckey000', 'pckey001', 'pckey002', 'pckey003', 'pckey004', 'pckey005', 'pckey006']
const UNROLLED = POSTER.length - 1
/** Past this frame the x springs home (0x42518E). */
const SLIDES_PAST = 2

/** The poster's x in the frontend's units: 200 on entry (0x41BDE0), home at
 * 0, out at 500 (0x42631E); it rolls up once past 400 (0x42634B). */
const ENTERS_AT = 200
const LEAVES_TO = 500
const ROLLS_UP_PAST = 400
const SLIDE: Spring = { gain: 2, damping: 11, cap: 20 }

/** The window's six label boxes, then its six key boxes. */
const BOXES = itemBoxes(ItemKind.Controls)
const LABELS = BOXES.slice(0, 6)
const KEYS = BOXES.slice(6)

/**
 * Where the pieces sit, in pixels at rest. The poster's blit is
 * `156 + scaleX(x)`, y 25 (0x41DF2C, 0x41DF32). The words are the exe's boxes
 * out of `.data` through `scaleX(·)` and `scaleY(·)`:
 *
 * - the title, kind 15's string box (370, 94), 400 + 80 wide, at an origin
 *   that is the poster's x and no more — no −25 on this kind
 *   (`ui/titleBox.ts`);
 * - the six labels, item records 66..71 at x 280, the six keys 72..77 at
 *   x 530, y 250 stepping 85, all 270 + 80 wide, at that same origin
 *   (`ui/itemBox.ts`);
 * - a key with a pad line under it starts 15 higher (0x42E030), and the pad
 *   line is one line down, 17 pixels in CHARS2 (0x431AC0).
 */
const LAYOUT = {
  poster: { x: 156, y: 25 },
  title: titleBox(TitledKind.Controls),
  label: { x: LABELS[0].x, width: LABELS[0].width },
  key: { x: KEYS[0].x, width: KEYS[0].width },
  rowsY: LABELS.map((box) => box.y),
  raisedY: [250, 335, 420, 505, 590, 675].map((y) => scaleY(y - 15)),
  padLine: 17
}

/** The frontend's tick, and the most a hidden window catches up. */
const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

/** The exe's strings write a slash as `//` and print one (`frontend/name-
 * entry.md`, the escapes): FIRE // SELECT is FIRE / SELECT on the screen. */
const printable = (text: string): string => text.replace(/\/\//g, '/')

export type SetupPhase = 'arriving' | 'here' | 'leaving' | 'gone'

export interface ControllerSetupScreen {
  load(): Promise<void>
  enter(): void
  leave(): void
  /** The lit row. */
  selected(): number
  /** The twelve labels. */
  labels(): string[]
  /** The twelve keys as the screen names them. */
  values(): (string | null)[]
  /** The pad line under each row, null for FORWARD..RIGHT. */
  pads(): (string | null)[]
  /** Whether the poster is still arriving or leaving. */
  flipping(): boolean
  phase(): SetupPhase
  /** The rows the window shows, top to bottom. */
  shown(): number[]
  /** Whether SELECT has armed a capture. */
  armed(): boolean
  /** Whether the armed capture takes the next press: its latch has seen a
   * frame with no key down (0x42E150). */
  listening(): boolean
  /** One read of the armed capture: the pad's poll makes one a frame, on a
   * poll after one that read nothing held (0x418376..0x41838B,
   * input/menuPad.ts). */
  capture(): void
  /** The poster's frame. */
  poster(): number
  /** Every frontend sound played since the app started. */
  heard(): string[]
  /** Where the lit row's key was last drawn, in canvas pixels. */
  keyBox(): { x: number; y: number; width: number; height: number }
  layout: typeof LAYOUT
}

export function initControllerSetup(handlers: {
  /** BACKSPACE: the back routine, to OPTIONS (0x42D790). */
  onBack: () => void
  /** ESC: record 41's parent is not an overlay link, so ESC navigates to
   * record 1, the main menu (0x47ED5F). */
  onEscape: () => void
}): ControllerSetupScreen {
  const canvas = byId<HTMLCanvasElement>('controls-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height
  const layout = { ...LAYOUT }

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let font: Font | null = null
  let titled: Font | null = null
  let visible = false
  let phase: SetupPhase = 'gone'
  let wordsShown = false
  /** The record's own fields live as long as the app (`enterSetup`). */
  const setup = freshSetup()
  const poster = widget(0)
  const x = still(ENTERS_AT)
  /** Whether the lit label is shown this tick (the blink). */
  let litShown = true
  /** The keys down now, as scan codes — what the capture reads. */
  const held = new Set<ScanCode>()

  const play = (sounds: SetupSound[]): void => {
    for (const sound of sounds) bank.play(sound.name, { gain: sound.gain })
  }

  const navigate = (go: () => void): void => queueMicrotask(go)

  const capture = (): void => {
    captureRead(setup, bindings, [...held], readButtons())
  }

  /** Where the leave lands once it is done. */
  let destination: () => void = handlers.onEscape
  const leaveFor = (go: () => void): void => {
    if (phase === 'leaving' || phase === 'gone') return
    destination = go
    phase = 'leaving'
    wordsShown = false
  }

  const press = (verb: SetupVerb): void => play(setupMove(setup, verb))

  // The keys the capture reads. Registered BEFORE the menu's own binding so
  // it sees every key, and while a capture is armed it takes them all: the
  // exe routes every press to the capture first (0x418381, 0x47EBB5), ESC and
  // RETURN included.
  window.addEventListener('keydown', (event) => {
    if (!visible) return
    const code = SCAN_CODES.get(event.code)
    if (code === undefined) return
    held.add(code)
    if (!setup.armed) return
    event.preventDefault()
    event.stopImmediatePropagation()
    capture()
  })
  window.addEventListener('keyup', (event) => {
    const code = SCAN_CODES.get(event.code)
    if (code !== undefined) held.delete(code)
  })
  window.addEventListener('blur', () => held.clear())

  controller.onAction((action) => {
    if (!visible || phase === 'leaving' || phase === 'gone') return
    if (setup.armed) return
    if (action === 'menuUp') press(SetupVerb.Up)
    else if (action === 'menuDown') press(SetupVerb.Down)
    else if (action === 'menuLeft') press(SetupVerb.Left)
    else if (action === 'menuRight') press(SetupVerb.Right)
    else if (action === 'menuSelect') setupSelect(setup)
    else if (action === 'menuBack') {
      // Refused until the screen stands (`[0x512E48]`).
      if (phase === 'here') leaveFor(handlers.onBack)
    } else if (action === 'menuEscape') leaveFor(handlers.onEscape)
  })
  controller.bindKeyboard(() => visible && !setup.armed, MENU_BINDINGS)

  // THE MOUSE (docs/facts/menu.md): hovering a row walks the light to it a
  // row a tick, a click on the lit row is its SELECT, the wheel is UP and
  // DOWN — the only way the pointer reaches the six rows the window hides —
  // and a click off the poster is ESC. None of it is the exe's,
  // which has no pointer.
  const rowTop = (i: number, raised: boolean): number => (raised ? layout.raisedY[i] : layout.rowsY[i])
  const shift = (): number => scaleX(x.value)
  const rowBands = (): { x: number; y: number; width: number; height: number }[] => {
    if (!wordsShown || setup.armed) return []
    return layout.rowsY.map((y, i) => ({
      x: layout.label.x + shift(),
      y: layout.raisedY[i] - 4,
      width: layout.key.x + layout.key.width - layout.label.x,
      height: i + 1 < layout.rowsY.length ? layout.raisedY[i + 1] - layout.raisedY[i] : y - layout.raisedY[i] + 40
    }))
  }
  const mouse = trackRows(canvas, rowBands, () => {})
  canvas.addEventListener('mousedown', (event) => {
    if (!visible || phase !== 'here' || setup.armed) return
    const point = canvasPoint(canvas, event)
    if (point === null || !art) return
    const sheet = art.get(POSTER[poster.frame()])
    const left = layout.poster.x + scaleX(x.value)
    const off =
      point.x < left ||
      point.x >= left + sheet.width ||
      point.y < layout.poster.y ||
      point.y >= layout.poster.y + sheet.height
    if (off) leaveFor(handlers.onEscape)
  })
  canvas.addEventListener('wheel', (event) => {
    if (!visible || phase !== 'here' || setup.armed) return
    event.preventDefault()
    press(event.deltaY > 0 ? SetupVerb.Down : SetupVerb.Up)
  })

  const follow = (): void => {
    const hovered = mouse.hovered()
    if (hovered < 0 || setup.armed) return
    const row = setup.top + hovered
    if (row === setup.lit) {
      const clicked = mouse.clicked()
      mouse.clear()
      if (clicked) setupSelect(setup)
    } else press(row > setup.lit ? SetupVerb.Down : SetupVerb.Up)
  }

  const advance = (): void => {
    if (phase === 'arriving' || phase === 'here') {
      // 0x425114, in its order.
      if (poster.frame() === 0) play([{ name: 'INDU013', gain: 1 }])
      if (!poster.walking() && poster.frame() !== UNROLLED) poster.goTo(UNROLLED)
      if (poster.frame() > SLIDES_PAST) spring(x, 0, SLIDE)
      if (poster.frame() === UNROLLED) wordsShown = true
      if (phase === 'arriving' && poster.frame() === UNROLLED && x.value === 0 && x.velocity === 0) phase = 'here'
      if (wordsShown) follow()
    } else if (phase === 'leaving') {
      // 0x426304, in its order.
      wordsShown = false
      spring(x, LEAVES_TO, SLIDE)
      if (poster.frame() !== 0 && !poster.walking() && x.value > ROLLS_UP_PAST) {
        poster.goTo(0)
        play([{ name: 'INDU013', gain: 1 }])
      }
      if (x.value === LEAVES_TO && poster.frame() === 0) {
        phase = 'gone'
        navigate(destination)
      }
    }
    poster.tick()
  }

  const words = (
    context: CanvasRenderingContext2D,
    font: Font,
    text: string,
    box: { x: number; width: number },
    y: number
  ): void => {
    const line = printable(text)
    font.draw(context, line, Math.round(box.x + shift() + (box.width - font.measure(line)) / 2), y)
  }

  let lastKeyBox = { x: 0, y: 0, width: 0, height: 0 }

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art) return
    context.drawImage(art.get('pigbkpc1').image, 0, 0)
    context.drawImage(art.get(POSTER[poster.frame()]).image, layout.poster.x + scaleX(x.value), layout.poster.y)
    // The lit row's counter steps whenever the rows are drawn (0x42DF0E).
    litShown = blinkTick(setup)
    if (!wordsShown || !font || !titled) return
    const letters = font
    words(context, titled, feText(SETUP_TITLE), layout.title, layout.title.y)
    shownRows(setup).forEach((row, i) => {
      const lit = row === setup.lit
      if (!lit || litShown) words(context, letters, feText(ROW_LABEL_TEXT + row), layout.label, layout.rowsY[i])
      const pad = rowTakesPad(row)
      const top = rowTop(i, pad)
      if (lit) lastKeyBox = { x: layout.key.x + shift(), y: top, width: layout.key.width, height: pad ? 2 * layout.padLine : layout.padLine }
      // During a capture the lit row's key blinks with its label (0x42DFFF).
      if (lit && setup.armed && !litShown) return
      words(context, letters, keyName(row), layout.key, top)
      if (pad) words(context, letters, padName(row), layout.key, top + layout.padLine)
    })
  }

  const keyName = (row: BindingRow): string => feText(keyNameText(bindings.keys[ROW_WORDS[row]]))
  const padName = (row: BindingRow): string =>
    `${feText(JOY_BUTTON_TEXT)} ${padButtonNumber(bindings.pad[ROW_WORDS[row]])}`

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    let due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    if (due > MOST_TICKS) due = MOST_TICKS
    for (let i = 0; i < due; i++) advance()
    draw()
  }

  return {
    async load() {
      if (art) return
      try {
        const [shared, posters] = await Promise.all([loadFrontend(), loadSprites(POSTER)])
        bank = shared.bank
        font = shared.plain
        titled = titleFont(TitledKind.Controls, shared)
        art = {
          get: (name) => (POSTER.includes(name) ? posters.get(name) : shared.art.get(name)),
          frames: (prefix, from, to, digits) => shared.art.frames(prefix, from, to, digits)
        }
      } catch (error) {
        reportFailure('loading CONTROLLER SETUP', error)
      }
    },
    enter() {
      visible = true
      enterSetup(setup)
      poster.set(0)
      x.value = ENTERS_AT
      x.velocity = 0
      wordsShown = false
      phase = 'arriving'
      held.clear()
      mouse.clear()
      ticked = performance.now()
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(paint)
    },
    leave() {
      visible = false
      cancelAnimationFrame(frame)
    },
    selected: () => setup.lit,
    labels: () => Array.from({ length: ROWS }, (_, row) => printable(feText(ROW_LABEL_TEXT + row))),
    values: () => Array.from({ length: ROWS }, (_, row) => printable(keyName(row))),
    pads: () => Array.from({ length: ROWS }, (_, row) => (rowTakesPad(row) ? padName(row) : null)),
    flipping: () => phase !== 'here',
    phase: () => phase,
    shown: () => shownRows(setup),
    armed: () => setup.armed,
    listening: () => setup.armed && !setup.latch,
    capture,
    poster: () => poster.frame(),
    heard: () => bank.played(),
    keyBox: () => ({ ...lastKeyBox }),
    layout
  }
}
