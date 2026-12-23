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
// **GENERATE** has RANDOM GENERATED LEVEL, record 29, beside it, and its
// CUSTOM items bring CUSTOM LEVEL OPTIONS, record 46, to stand there instead:
// record 28 and 29 leave and record 28 is entered again with 46 beside it
// (`frontend/generate-cursor.md` § Record 46, 0x42A190..0x42A440). Record 46's
// rows step with SELECT and with the side keys (0x42C82E, 0x42AADF, 0x42AC7A),
// each step `INDU006` at 50 (0x42B6E5..0x42B6EB); their states stand from one
// visit to the next (`frontend/custom-generated-level.md`).
//
// **LEVEL SETUP** has FIELD CONDITIONS, record 17, beside it, grey until
// SELECT puts the cursor in it; its rows step with SELECT and RIGHT, LEFT back,
// each step the same `INDU006` at 50 (0x42CAD7 → 0x42C834, 0x42AAD5..
// 0x42AAE3, 0x42AC70..0x42AC7E). Their states stand for the whole run of the
// program: the first-time values are written at the cold start alone
// (0x41AA70, 0x47DFEA; its other caller, after a DEMO MODE battle, never runs
// in the shipped exe — docs/facts/field-conditions.md), and NEW GAME puts
// HEALTH back (0x42CE5A).
//
// What the exe has here and this does not, each with its issue:
//
// - The clicks record 46's arrival makes, one from SURVIVAL-CUSTOM and two from
//   DEATHMATCH-CUSTOM (0x428306, 0x42A2EC): senyaak/pigs-of-worldwar#924.
//
// A level picked, RANDOM, a code or a custom GENERATE goes to the PLAYER
// screen, once for every side (record 34, ui/sideScreen.ts), which the caller
// opens; CODE goes to ENTER THE LEVEL CODE, which the caller opens.
//
// Keyboard and pad only, as the exe is (docs/roadmap.md).

import { loadFrontend, SCREEN, feText } from './barScreen'
import { byId } from './dom'
import type { Font } from './font'
import { BLINK_1006, widget } from './frames'
import { LEVEL_SELECT_ART, FRAMES_PER_ROW, drawLevelSelect, levelSelectLayout } from './levelSelectDraw'
import { TitledKind } from './titleBox'
import { titleFont } from './titlePrinter'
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
import { walkRecord } from './settled'
import { drawParticles, tickParticles } from './particles/list'
import { FrontendKind } from './particles/kinds'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { Game } from '../../../lib/game/game'
import {
  FRESH_LEVEL_SELECT,
  Focus,
  ITEM_COUNT,
  backToGenerate,
  backToItems,
  enterLevelList,
  itemRows,
  leaveLevelList,
  listRows,
  litGenerateItem,
  openCustom,
  openLevelSelect,
  pickedLevel,
  reopenLevelSelect,
  stepLevelSelect
} from '../../../lib/game/levelSelect'
import { DEFAULT_STATES, GENERATE_ROW, stepCustom } from '../../../lib/game/generated/customLevel'
import { FIRST_FIELD_STATES, stepField } from '../../../lib/game/fieldConditions'
import type { FieldStates } from '../../../lib/game/fieldConditions'
import type { CustomStates } from '../../../lib/game/generated/customLevel'
import { GenerateItem, LevelFrom, isDeathMatchItem, levelFrom } from '../../../lib/game/generateItems'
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
/** A step of record 46's or record 17's row: `Fesounds.srl` entry 0 at 50
 * (0x42B6E5..0x42B6EB). */
const STEP = { name: 'INDU006', gain: 0.5 }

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
  /** Set it up as BACK from the first side's PLAYER screen finds it after a
   * generated level was chosen, before it shows: RANDOM GENERATED LEVEL on the
   * item chosen. */
  backToGenerate(): void
  /** …and as a network game's host finds it: the cursor on the items. */
  backToItems(): void
  /** The lit row of the record the cursor is in, and that record's rows. */
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  focus(): Focus
  /** Both records' rows as they were last drawn. */
  rows(): { items: SelectRow[]; list: SelectRow[] }
  /** CUSTOM LEVEL OPTIONS' rows' states as they stand. */
  custom(): CustomStates
  /** …and the rows set: a network game's start copies the host's over a
   * joiner's (0x42EC0D..0x42EC7F), and the launch of a code's level writes its
   * set over THEME (0x41A756). */
  setCustom(states: CustomStates): void
  /** FIELD CONDITIONS' rows' states as they stand (lib/game/fieldConditions.ts). */
  fields(): FieldStates
  /** FIELD CONDITIONS' rows set: HEALTH put back by NEW GAME (0x42CE5A). */
  setFields(states: FieldStates): void
  layout: LevelSelectLayout
}

export function initLevelSelect(handlers: {
  /** A level was picked, for this many sides. */
  onPick: (pick: LevelPick, sides: Game['playerCount']) => void
  /** BACKSPACE on the items, the back routine. */
  onBack: () => void
  /** ESC on the items: the main menu (0x47ED5F). */
  onEscape: () => void
  /** RANDOM: a fresh code, and the PLAYER screen (0x42BEC0..0x42BECD). The
   * death match is the item's left word (0x42C9F5..0x42C9FC). */
  onRandom: (deathMatch: boolean, sides: Game['playerCount']) => void
  /** CODE: ENTER THE LEVEL CODE, record 11. */
  onCode: (deathMatch: boolean, sides: Game['playerCount']) => void
  /** Record 46 entered: a fresh code (0x42D2DC). */
  onCustomEnter: () => void
  /** Record 46's GENERATE: a custom level from the rows, and the PLAYER screen
   * (0x42CAB5..0x42CAD2). */
  onCustom: (states: CustomStates, deathMatch: boolean, sides: Game['playerCount']) => void
}): LevelSelectScreen {
  const canvas = byId<HTMLCanvasElement>('level-screen')
  const layout = levelSelectLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let fonts: Record<Shade, Font> | null = null
  let titled: Font | null = null
  let visible = false
  let loaded = false

  let state: LevelSelect = FRESH_LEVEL_SELECT
  let sides: Game['playerCount'] = 2
  /** Record 46's rows, from the cold start on (0x41A8B0, 0x41AA70). */
  let custom: CustomStates = DEFAULT_STATES
  /** Record 17's rows, from the cold start on (0x41AA70). */
  let fields: FieldStates = FIRST_FIELD_STATES
  /** Record 29's item last chosen: its lit row, which sets `[0x5207A9]`
   * (0x42C9F5..0x42C9FC). */
  let chosen = GenerateItem.SurvivalCustom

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
    const inList = state.focus !== Focus.Items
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
    const moved = next.item !== state.item || (state.focus !== Focus.Items && next.row !== state.row)
    state = next
    if (moved) bank.play(MOVE.name, { gain: MOVE.gain })
    light()
  }

  const depart = (go: () => void): void => {
    leaving = go
    phase = Phase.Leaving
  }

  /** A step of record 46's lit row; GENERATE's has no state, and the sound
   * plays all the same (0x42B6E5, 0x42B971..0x42B974). */
  const stepRow = (by: 1 | -1): void => {
    custom = stepCustom(custom, state.row, by)
    bank.play(STEP.name, { gain: STEP.gain })
  }

  /** A step of record 17's lit row, with the click (0x42B6E0..0x42B6EB,
   * 0x42B9F7..0x42BA6C). */
  const stepFieldRow = (by: 1 | -1): void => {
    fields = stepField(fields, state.row, by)
    bank.play(STEP.name, { gain: STEP.gain })
  }

  /** SELECT is refused until the screen stands (`[0x512E48]`, 0x42BB38). */
  const choose = (): boolean => {
    if (phase !== Phase.Here) return false
    const pick = pickedLevel(state)
    if (pick !== null) {
      depart(() => handlers.onPick(pick, sides))
      return true
    }
    const item = litGenerateItem(state)
    if (item !== null) {
      chosen = item
      const from = levelFrom(item)
      const game = isDeathMatchItem(item)
      if (from === LevelFrom.Random) depart(() => handlers.onRandom(game, sides))
      else if (from === LevelFrom.Code) depart(() => handlers.onCode(game, sides))
      else
        depart(() => {
          state = openCustom(state)
          handlers.onCustomEnter()
          arrive()
        })
      return true
    }
    // Record 17: SELECT is action 19 on every row, a step forward (0x42CAD7,
    // 0x42C82E..0x42C834).
    if (state.focus === Focus.Field) {
      stepFieldRow(1)
      return true
    }
    if (state.focus === Focus.Custom) {
      if (state.row === GENERATE_ROW) {
        const rows = custom
        const game = isDeathMatchItem(chosen)
        depart(() => handlers.onCustom(rows, game, sides))
      } else stepRow(1)
      return true
    }
    state = enterLevelList(state, sides)
    light()
    return true
  }

  /** In the record beside — the list, record 29 or 46 — either key hands the
   * cursor back to the items (0x42D9A2..0x42D9B6, 0x47ED39..0x47ED54). On the items BACKSPACE is the
   * back routine, refused until the screen stands (`[0x512E48]`), and ESC is
   * the MAIN MENU, as on any record whose parent has none standing over it
   * (0x47ED2B..0x47ED5F, `frontend/escape-and-pause.md`). */
  const leaveBy = (go: () => void): void => {
    if (state.focus !== Focus.Items) {
      state = leaveLevelList(state)
      light()
    } else depart(go)
  }

  controller.onAction((action) => {
    if (!visible || phase === Phase.Leaving) return
    if (action === 'menuUp') step(-1)
    else if (action === 'menuDown') step(1)
    else if (action === 'menuSelect') return choose()
    else if ((action === 'menuLeft' || action === 'menuRight') && state.focus === Focus.Custom) {
      if (phase === Phase.Here) stepRow(action === 'menuRight' ? 1 : -1)
    }
    else if ((action === 'menuLeft' || action === 'menuRight') && state.focus === Focus.Field) {
      if (phase === Phase.Here) stepFieldRow(action === 'menuRight' ? 1 : -1)
    }
    else if (action === 'menuBack') {
      if (phase === Phase.Here) leaveBy(handlers.onBack)
    } else if (action === 'menuEscape') leaveBy(handlers.onEscape)
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !fonts || !titled) return
    drawLevelSelect(context, art, fonts, titled, layout, {
      state,
      items: itemRows(state),
      list: listRows(state, sides, custom, fields),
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

  /** The screen comes up from below, as on every visit. */
  function arrive(): void {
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
      // The kind's update asks no widget for a frame: the light is input's.
      walkRecord(phase === Phase.Leaving)
      tickParticles({ kind: FrontendKind.LevelList })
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

  /** The rows of the record the cursor is in. */
  const focusedRows = (): SelectRow[] =>
    state.focus === Focus.Items ? itemRows(state) : listRows(state, sides, custom, fields)

  return {
    async load() {
      if (loaded) return
      try {
        const [shared, sprites] = await Promise.all([loadFrontend(), loadSprites(LEVEL_SELECT_ART)])
        bank = shared.bank
        fonts = { [Shade.Lit]: shared.lit, [Shade.Plain]: shared.plain, [Shade.Dark]: shared.off }
        titled = titleFont(TitledKind.LevelSelect, shared)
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
    enter: arrive,
    open(forSides) {
      sides = forSides
      state = openLevelSelect(state)
    },
    reopen(forSides) {
      sides = forSides
      state = reopenLevelSelect(state)
    },
    backToGenerate() {
      state = backToGenerate(chosen)
    },
    backToItems() {
      state = backToItems(state)
    },
    selected: () => (state.focus === Focus.Items ? state.item : state.row),
    labels: () => focusedRows().map((row) => feText(row.text)),
    values: () => focusedRows().map((row) => (row.value === null ? null : feText(row.value.text))),
    flipping: () => phase !== Phase.Here || wheel.walking() || shown !== state,
    focus: () => state.focus,
    rows: () => ({ items: itemRows(state), list: listRows(state, sides, custom, fields) }),
    custom: () => custom,
    setCustom(states) {
      custom = states
    },
    fields: () => fields,
    setFields(states) {
      fields = states
    },
    layout
  }
}
