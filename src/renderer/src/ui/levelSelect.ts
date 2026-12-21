// MULTI-PLAYER SELECT LEVEL — record 28, kind 20, with the level list, record
// 31, kind 21, standing beside its items.
//
// MULTI-PLAYER's DONE opens it, and so does the end of a skirmish. What the
// rows are, which can be lit and what a pick starts is
// `lib/game/levelSelect.ts`; where everything is drawn, `levelSelectDraw.ts`.
// Here is the screen: its motion, its lamps, its keys.
//
// **The motion** (`frontend/level-select-drawing.md` in the disasm repo): the
// screen comes up from 800 on one spring (0x4252D8), the title and its plate
// standing from the first frame; it leaves the way it came, the words put out
// at once and the title going up off the top (0x4264C6). Going into the list
// and out of it moves nothing: that is one record handing the cursor to
// another.
//
// **The light** is a lamp that blinks: on the lit item while the cursor is in
// the items, and on the list's bracket while it is in the list
// (0x4281C2..0x4282F8, 0x428414..0x42845D).
//
// What the exe has here and this does not, each with its issue:
//
// - GENERATE's and LEVEL SETUP's records, which stand beside the items as the
//   list does: senyaak/pigs-of-worldwar#545, #695. Their items light and stay.
//
// A level picked goes to the PLAYER screen, once for every side (record 34,
// ui/sideScreen.ts), which the caller opens.
//
// Keyboard and pad only, as the exe is (docs/roadmap.md).

import { loadFrontend, SCREEN, feText } from './barScreen'
import { byId } from './dom'
import type { Font } from './font'
import { BLINK_1006, widget } from './frames'
import { LEVEL_SELECT_ART, FRAMES_PER_ROW, drawLevelSelect, levelSelectLayout } from './levelSelectDraw'
import type { LevelSelectLayout } from './levelSelectDraw'
import { launch, springSilent, still } from './springs'
import type { Launch, Spring } from './springs'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { SILENT } from '../audio/bank'
import type { Bank } from '../audio/bank'
import { reportFailure } from '../failures/report'
import { drawParticles, tickParticles } from './particles/list'
import { FrontendKind } from './particles/kinds'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { Game } from '../../../lib/game/game'
import {
  FRESH_LEVEL_SELECT,
  Focus,
  ITEM_COUNT,
  enterLevelList,
  itemRows,
  leaveLevelList,
  listRows,
  openLevelSelect,
  pickedLevel,
  reopenLevelSelect,
  stepLevelSelect
} from '../../../lib/game/levelSelect'
import type { LevelPick, LevelSelect, SelectRow } from '../../../lib/game/levelSelect'
import { Shade } from '../../../lib/game/textShade'

/** Where the entrance starts and the leave ends (0x4C0A68), and where the
 * title goes off to (0x42650F). */
const BELOW = 800
const ABOVE = -300
/** The update's spring and the leave's launcher (0x4252D8, 0x4264D1). */
const ENTER: Spring = { gain: 8, damping: 17, cap: 80 }
const LEAVE: Launch = { accel: 15, cap: 80 }

/** The light moving, in either record: `Fesounds.srl` entry 15 at 40
 * (0x4281AB..0x4281BF, 0x4282FB..0x42830F). */
const MOVE = { name: 'CLICK4', gain: 0.4 }

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

enum Phase {
  Arriving = 'arriving',
  Here = 'here',
  Leaving = 'leaving'
}

export interface LevelSelectScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  /** Set it up for a game of `sides` come from MULTI-PLAYER, before it shows. */
  open(sides: Game['playerCount']): void
  /** Set it up for `sides` as the front end's mode 2 finds it, before it
   * shows: after a skirmish, or the campaign's stop with none
   * (0x427100..0x42721D). */
  reopen(sides: Game['playerCount']): void
  /** The lit row of the record the cursor is in, and that record's rows. */
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  focus(): Focus
  /** Both records' rows as they were last drawn. */
  rows(): { items: SelectRow[]; list: SelectRow[] }
  layout: LevelSelectLayout
}

export function initLevelSelect(handlers: {
  /** A level was picked, for this many sides. */
  onPick: (pick: LevelPick, sides: Game['playerCount']) => void
  /** BACKSPACE on the items, the back routine. */
  onBack: () => void
  /** ESC on the items: the main menu (0x47ED5F). */
  onEscape: () => void
}): LevelSelectScreen {
  const canvas = byId<HTMLCanvasElement>('level-screen')
  const layout = levelSelectLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let fonts: Record<Shade, Font> | null = null
  let visible = false
  let loaded = false

  let state: LevelSelect = FRESH_LEVEL_SELECT
  let sides: Game['playerCount'] = 2

  /** The state the canvas shows: a move that walks no widget — the light from
   * one item to the next — is on the screen only at the next tick. */
  let shown: LevelSelect | null = null

  const entrance = still(0)
  const title = still(0)
  let phase = Phase.Here
  let leaving: (() => void) | null = null

  const lamps = Array.from({ length: ITEM_COUNT }, () => widget(0))
  const bracket = widget(0)
  const wheel = widget(0)

  /** Put the light where the state says: every move of the cursor asks every
   * widget again, so the lit lamp's blink starts over. */
  const light = (): void => {
    const inList = state.focus === Focus.List
    lamps.forEach((lamp, item) => {
      if (!inList && item === state.item) lamp.play(BLINK_1006)
      else lamp.goTo(0)
    })
    if (inList) bracket.play(BLINK_1006)
    else bracket.goTo(0)
    wheel.goTo(state.row * FRAMES_PER_ROW)
  }

  const step = (by: 1 | -1): void => {
    const next = stepLevelSelect(state, by, sides)
    const moved = next.item !== state.item || (state.focus === Focus.List && next.row !== state.row)
    state = next
    if (moved) bank.play(MOVE.name, { gain: MOVE.gain })
    light()
  }

  const depart = (go: () => void): void => {
    leaving = go
    phase = Phase.Leaving
  }

  /** SELECT is refused until the screen stands (`[0x512E48]`, 0x42BB38). */
  const choose = (): void => {
    if (phase !== Phase.Here) return
    const pick = pickedLevel(state)
    if (pick !== null) {
      depart(() => handlers.onPick(pick, sides))
      return
    }
    state = enterLevelList(state, sides)
    light()
  }

  /** In the list either key hands the cursor back to the items
   * (0x42D9A2..0x42D9B6, 0x47ED39..0x47ED54). On the items BACKSPACE is the
   * back routine, refused until the screen stands (`[0x512E48]`), and ESC is
   * the MAIN MENU, as on any record whose parent has none standing over it
   * (0x47ED2B..0x47ED5F, `frontend/escape-and-pause.md`). */
  const leaveBy = (go: () => void): void => {
    if (state.focus === Focus.List) {
      state = leaveLevelList(state)
      light()
    } else depart(go)
  }

  controller.onAction((action) => {
    if (!visible || phase === Phase.Leaving) return
    if (action === 'menuUp') step(-1)
    else if (action === 'menuDown') step(1)
    else if (action === 'menuSelect') choose()
    else if (action === 'menuBack') {
      if (phase === Phase.Here) leaveBy(handlers.onBack)
    } else if (action === 'menuEscape') leaveBy(handlers.onEscape)
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !fonts) return
    drawLevelSelect(context, art, fonts, layout, {
      state,
      items: itemRows(state),
      list: listRows(state, sides),
      entrance: entrance.value,
      title: title.value,
      lamps: lamps.map((lamp) => lamp.frame()),
      bracket: bracket.frame(),
      wheel: wheel.frame(),
      words: phase !== Phase.Leaving
    })
    shown = state
  }

  const advance = (): void => {
    if (phase === Phase.Leaving) {
      launch(title, ABOVE, LEAVE)
      if (launch(entrance, BELOW, LEAVE) && leaving !== null) {
        const go = leaving
        leaving = null
        queueMicrotask(go)
      }
    } else if (springSilent(entrance, 0, ENTER)) phase = Phase.Here
    for (const one of [...lamps, bracket, wheel]) one.tick()
  }

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    let due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    if (due > MOST_TICKS) due = MOST_TICKS
    for (let i = 0; i < due; i++) {
      advance()
      tickParticles({ settled: phase !== Phase.Leaving, kind: FrontendKind.LevelList })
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
        const [shared, sprites] = await Promise.all([loadFrontend(), loadSprites(LEVEL_SELECT_ART)])
        bank = shared.bank
        fonts = { [Shade.Lit]: shared.lit, [Shade.Plain]: shared.plain, [Shade.Dark]: shared.off }
        art = sprites
      } catch (error) {
        reportFailure('loading MULTI-PLAYER SELECT LEVEL', error)
        return
      }
      loaded = true
      run(visible)
    },
    leave() {
      visible = false
      run(false)
    },
    enter() {
      visible = true
      phase = Phase.Arriving
      leaving = null
      Object.assign(entrance, still(BELOW))
      Object.assign(title, still(0))
      for (const one of [...lamps, bracket, wheel]) one.set(0)
      light()
      // The canvas still holds the last frame of the visit before.
      draw()
      run(true)
    },
    open(forSides) {
      sides = forSides
      state = openLevelSelect(state)
    },
    reopen(forSides) {
      sides = forSides
      state = reopenLevelSelect(state)
    },
    selected: () => (state.focus === Focus.List ? state.row : state.item),
    labels: () => (state.focus === Focus.List ? listRows(state, sides) : itemRows(state)).map((row) => feText(row.text)),
    values: () => (state.focus === Focus.List ? listRows(state, sides) : itemRows(state)).map(() => null),
    flipping: () => phase !== Phase.Here || wheel.walking() || shown !== state,
    focus: () => state.focus,
    rows: () => ({ items: itemRows(state), list: listRows(state, sides) }),
    layout
  }
}
