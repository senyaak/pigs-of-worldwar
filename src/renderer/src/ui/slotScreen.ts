// LOAD GAME and SAVE ARMY — records 10 and 21, kinds 8 and 9, one screen with
// one action changed (`frontend/load-save.md`): the eight `pclit` plates, the
// `pcsav` frame, and the `pcsvinf` panel that unrolls as the screen rises from
// a full screen below (`frontend/notes.md`, the 2026-08-17 pass — every number
// here is that read's).
//
// The slots are read as either screen opens (0x42D2E6): a slot's label is the
// TEAM NAME out of the file, a missing or unreadable file draws `---`, and the
// info panel always describes the SELECTED slot — its squad's class badges and
// its MISSION number — and is empty over an empty one (0x42E32F). What the two
// do differently, where the cursor may stand and what SELECT takes, is
// `lib/game/saveSlots.ts`. The family is entirely SILENT: no arm in it plays a
// sound, and neither do we.
//
// The selection is shown by the PLATE, blinking `pclit1`/`pclit2` five ticks
// a side (script 1006) while every other plate walks to `pclit0` — the label
// never changes colour, and the title is the same plain shade. The words ride
// in from 32 px left on a spring of their own while the screen climbs; the
// panel's CONTENTS wait for the last unroll frame, the way the exe's hide flag
// holds them (`[0x512EB4]`).
//
// THE ORDER, bottom to top: the panel, the frame, the plates, then every word.
// The draw arm blits plates, frame, panel in that order (0x41E273..0x41E338)
// after the words were printed (0x427B7A before 0x427BC1), and the flush lays
// its list from the LAST entry down (0x41887F..0x418884), so what was queued
// last lies at the bottom. The frame covers the panel's left edge, about 75
// pixels where both are opaque (`frontend/load-save.md`).

import { loadFrontend, SCREEN, feText } from './barScreen'
import { byId } from './dom'
import type { Font } from './font'
import { spring, launch, still } from './springs'
import type { Motion } from './springs'
import { widget } from './frames'
import type { Script, Widget } from './frames'
import { trackRows } from './mouseRows'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { listCampaigns } from '../campaign'
import type { ArmyInSlot } from '../campaign'
import { OPENING_ROW, SLOTS, SlotPress, SlotScreen, pressSlot, standingRow, stepSlot } from '../../../lib/game/saveSlots'
import type { SaveName, SlotRow } from '../../../lib/game/saveSlots'
import type { SavedArmy } from '../../../lib/game/save'
import { CAMPAIGN_LENGTH } from '../../../lib/game/missions'
import { careerOf, stepOf } from '../../../lib/game/ranks'
import { reportFailure } from '../failures/report'
import { walkRecord } from './settled'
import { drawParticles, tickParticles } from './particles/list'
import { FrontendKind } from './particles/kinds'
import { TitledKind, titleBox } from './titleBox'
import { titleFont } from './titlePrinter'

/** The two screens' own canvases and titles: fetext 45 is LOAD and 79 SAVE
 * ARMY, the records' strings (`frontend/load-save.md`). */
const SCREENS: Record<SlotScreen, { canvas: string; title: number }> = {
  [SlotScreen.Load]: { canvas: 'load-screen', title: 45 },
  [SlotScreen.Save]: { canvas: 'save-screen', title: 79 }
}
/** fetext 248 is `"MISSION "` — the panel's line. */
const MISSION_TEXT = 248

/** What an empty slot says — the exe's own string (0x4C0E50). */
const EMPTY = '---'

/** A slot's hit band where the letters have not loaded — the rows' own pitch,
 * and only the mouse reads it (ui/mouseRows.ts). */
const ROW_HEIGHT = 22

/** The plate's three shades, widget frames 0..2. */
const PLATES = ['pclit0', 'pclit1', 'pclit2']
/** The panel's five unroll frames — widget 0 walks 0 → 4 as the screen rises. */
const PANEL = ['pcsvinf0', 'pcsvinf1', 'pcsvinf2', 'pcsvinf3', 'pcsvinf4']
const PANEL_OPEN = PANEL.length - 1

/** The six career badges and the two stripes the panel draws a squad with —
 * the same strip the loader fans into `[0x5119B0]`. */
const BADGE: Record<string, string> = {
  heavy: 'pcHweap',
  espionage: 'snipr',
  engineer: 'sappr',
  medic: 'pcmedic',
  commando: 'cmndo',
  hero: 'pcmedal'
}
const STRIPES = ['strp1', 'strp2']

const ART = ['pigbkpc1', 'pcsav', ...PLATES, ...PANEL, ...Object.values(BADGE), ...STRIPES]

/**
 * THE MOTION — the enter arm's seeds and the update's two springs (0x41BDFB,
 * 0x4251D4), the leave's launcher (0x42639C). The screen's y climbs 800 → 1;
 * the WORDS' own value runs 200 → 500 and folds to a pixel offset of
 * `−(500 − v)/9` — 32 px left at the seed, zero at rest.
 */
const START = { y: 800, words: 200 }
const REST = { y: 1, words: 500 }
const CLIMB = { gain: 8, damping: 20, cap: 20 }
const LEAVING = { accel: 8, cap: 30 }

/** The lit plate's blink — script 1006, `pclit1` five ticks then `pclit2`
 * five, looping. The rack's own LAMP_BLINK is a different script (1002). */
const PLATE_BLINK: Script = {
  beats: [
    [1, 5],
    [2, 5]
  ],
  loop: true
}

const scaleY = (v: number): number => Math.trunc((v * 480) / 820)

/**
 * Where each piece lands, folded at rest — the draw arm's own numbers
 * (0x41DF4A). The panel's ROW numbers are the exe's too (0x42E310: badges at
 * 513/527, rows 110 + 29n, the mission line's box folding to (500, 351)).
 */
const LAYOUT = {
  frame: { x: 0, y: 43 },
  plates: { x: 385, y: [104, 137, 169, 204, 238, 271, 303, 338] },
  panel: { x: 474, y: 73 },
  rows: { x: 125, width: 218, y: [112, 144, 176, 212, 245, 278, 309, 345] },
  squad: { badge: 513, stripes: 527, inset: 14, top: 110, pitch: 29 },
  mission: { x: 500, y: 351, width: 156 },
  /** The title box at rest, kind 8's and kind 9's alike, no −25 on either
   * (`ui/titleBox.ts`). */
  text: { title: titleBox(TitledKind.Load) }
}

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

export type SlotLayout = typeof LAYOUT

const cloneLayout = (): SlotLayout => ({
  frame: { ...LAYOUT.frame },
  plates: { ...LAYOUT.plates, y: [...LAYOUT.plates.y] },
  panel: { ...LAYOUT.panel },
  rows: { ...LAYOUT.rows, y: [...LAYOUT.rows.y] },
  squad: { ...LAYOUT.squad },
  mission: { ...LAYOUT.mission },
  text: { title: { ...LAYOUT.text.title } }
})

export interface SlotsView {
  load(): Promise<void>
  leave(): void
  enter(): void
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  /** Re-read the slots from disk; `enter()` does it on the way in. */
  refresh(): Promise<void>
  layout: SlotLayout
}

interface Leaving {
  /** BACKSPACE, the back routine. */
  onBack: () => void
  /** ESC: the main menu off LOAD GAME (0x47ED5F), REALLY QUIT? off SAVE ARMY
   * (0x47ECEA). */
  onEscape: () => void
}

/** LOAD GAME: the army of the slot chosen, which is one that holds one. */
export const initLoadScreen = (handlers: { onLoaded: (army: SavedArmy) => void } & Leaving): SlotsView =>
  initSlotScreen(SlotScreen.Load, {
    ...handlers,
    onTaken: (_slot, army) => {
      if (army) handlers.onLoaded(army)
    }
  })

/** SAVE ARMY: the slot chosen, whatever it holds. */
export const initSaveScreen = (handlers: { onSave: (slot: SaveName) => void } & Leaving): SlotsView =>
  initSlotScreen(SlotScreen.Save, { ...handlers, onTaken: handlers.onSave })

function initSlotScreen(
  screen: SlotScreen,
  handlers: {
    /** A slot was taken, with the army in it, or null for an empty one. */
    onTaken: (slot: SaveName, army: SavedArmy | null) => void
  } & Leaving
): SlotsView {
  const canvas = byId<HTMLCanvasElement>(SCREENS[screen].canvas)
  const layout = cloneLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let art: SpriteSet | null = null
  let plain: Font | null = null
  let titled: Font | null = null
  let loaded = false
  let visible = false

  let entries: (ArmyInSlot | null)[] = SLOTS.map(() => null)
  const filled = (): boolean[] => entries.map((entry) => entry !== null)
  let selection: SlotRow = OPENING_ROW
  const y: Motion = still(START.y)
  const words: Motion = still(START.words)
  let phase: 'arriving' | 'here' | 'leaving' = 'arriving'
  let leavingTo: (() => void) | null = null

  const panel: Widget = widget(0)
  const plates: Widget[] = SLOTS.map(() => widget(2))

  const refresh = async (): Promise<void> => {
    const listed = await listCampaigns()
    entries = SLOTS.map((slot) => listed.find((entry) => entry.slot === slot) ?? null)
    selection = standingRow(screen, filled(), selection)
  }

  const step = (by: -1 | 1): void => {
    if (phase === 'leaving') return
    selection = stepSlot(screen, filled(), selection, by)
    // No sound: nothing in this family plays one.
  }

  const choose = (): boolean => {
    if (phase !== 'here') return false
    const press = pressSlot(screen, filled(), selection)
    if (press === SlotPress.Back) {
      leaveBy(handlers.onBack)
      return true
    }
    if (press !== SlotPress.Take) return false
    const [slot, army] = [SLOTS[selection], entries[selection]?.save ?? null]
    leavingTo = () => handlers.onTaken(slot, army)
    phase = 'leaving'
    return true
  }

  const leaveBy = (go: () => void): void => {
    if (phase === 'leaving') return
    leavingTo = go
    phase = 'leaving'
  }

  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuUp') step(-1)
    else if (action === 'menuDown') step(1)
    else if (action === 'menuSelect') return choose()
    else if (action === 'menuBack') {
      // Refused until the screen stands (`[0x512E48]`).
      if (phase === 'here') leaveBy(handlers.onBack)
    } else if (action === 'menuEscape') leaveBy(handlers.onEscape)
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  /**
   * THE MOUSE (ui/mouseRows.ts) — the eight slots, at the boxes their labels
   * are centred in, riding the screen's climb. A click on the lit slot takes
   * it.
   *
   * On LOAD GAME an EMPTY slot is not a place the cursor may rest (`stepSlot`
   * hops over one), so the pointer resting on one is simply forgotten in
   * `advance` — without that the light would chase a row it is never allowed
   * to reach and walk the list for ever.
   */
  const mouse = trackRows(
    canvas,
    () =>
      SLOTS.map((_, i) => {
        // The band runs to the NEXT slot, not to the letters' own height —
        // 16 px of type on a 32 px pitch left half the column unclickable.
        const ys = layout.rows.y
        return {
          x: layout.rows.x,
          y: ys[i] + scaleY(y.value) - scaleY(REST.y),
          width: layout.rows.width,
          height: (ys[i + 1] ?? ys[i] + ROW_HEIGHT) - ys[i]
        }
      }),
    // Choosing rides the light: the click queues (ui/mouseRows.ts) and lands
    // in `advance` when the walk arrives at the slot.
    () => {}
  )

  const advance = (): void => {
    if (phase === 'leaving') {
      walkRecord(true)
      // The panel rolls shut, once whatever it was walking to is reached
      // (0x426410), and the plates park mid-shade; only from the tick that
      // finds the panel home does the screen drop back out the bottom
      // (0x42639C, 0x426427), the widgets walking after it.
      if (!panel.walking()) panel.goTo(0)
      plates.forEach((plate) => plate.goTo(1))
      if (panel.frame() === 0 && launch(y, START.y, LEAVING) && leavingTo) {
        const go = leavingTo
        leavingTo = null
        queueMicrotask(go)
      }
      panel.tick()
      plates.forEach((plate) => plate.tick())
      return
    }

    // The pointer walks the light a slot a tick, and a slot the cursor may not
    // rest on is forgotten rather than chased.
    const hovered = mouse.hovered()
    if (hovered >= 0) {
      const stands = screen === SlotScreen.Save || entries[hovered] !== null
      if (hovered === selection && stands) {
        const clicked = mouse.clicked()
        mouse.clear()
        if (clicked) choose()
      } else if (!stands) mouse.clear()
      else step(hovered > selection ? 1 : -1)
    }

    const home = spring(y, REST.y, CLIMB)
    spring(words, REST.words, CLIMB)

    // The lit plate blinks on its script; every other walks to the dark one.
    plates.forEach((plate, i) => {
      if (i === selection) {
        if (!plate.walking()) plate.play(PLATE_BLINK)
      } else if (plate.frame() !== 0) {
        plate.goTo(0)
      }
      plate.tick()
    })

    // The panel is asked for on EVERY tick, walking or not (0x425262), so the
    // settled flag is down until it is open. The plates above are the light's,
    // which input asks for ahead of the walk (ui/settled.ts).
    walkRecord(false)
    panel.goTo(PANEL_OPEN)
    panel.tick()

    // ONLY the arrival may latch 'here' — a click is chosen INSIDE this very
    // tick now (the queue in ui/mouseRows.ts), and an unguarded latch undid
    // the leave the same frame it began: the screen was settled, so `home`
    // was true, and play read it as a dead click ("клик в выборе сохранения
    // ничего не делает" — the leave trace came back EMPTY).
    if (phase === 'arriving' && home && panel.frame() === PANEL_OPEN) phase = 'here'
  }

  const centred = (font: Font, text: string, left: number, width: number): number =>
    Math.round(left + (width - font.measure(text)) / 2)

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !plain || !titled) return
    const sprites = art
    const font = plain
    const yOff = scaleY(y.value) - scaleY(REST.y)
    const wordsOff = -Math.trunc((REST.words - words.value) / 9)
    context.drawImage(sprites.get('pigbkpc1').image, 0, 0)

    // Panel, frame, plates — the exe's queue laid from its last entry down
    // (see THE ORDER above): the frame covers the panel's left edge.
    context.drawImage(
      sprites.get(PANEL[panel.frame()] ?? PANEL[0]).image,
      layout.panel.x,
      layout.panel.y + yOff
    )
    context.drawImage(sprites.get('pcsav').image, layout.frame.x, layout.frame.y + yOff)
    plates.forEach((plate, i) => {
      const shade = sprites.get(PLATES[plate.frame()] ?? PLATES[0])
      context.drawImage(shade.image, layout.plates.x, layout.plates.y[i] + yOff)
    })

    // The labels: the team's name, or the exe's own `---`, every one in the
    // PLAIN shade, the lit slot's included. Kinds 8 and 9 print a label in an
    // arm of their own (0x429664..0x4296C5) that never reads the lit flag and
    // never sets a colour, so every label wears the colour the per-frame pass
    // gives all items, (70, 70, 50) (0x427B2D..0x427B49, written at 0x41B37E
    // and 0x41AF50): mean 63, the plain shade (0x431807..0x43181A). The
    // selection is the plate's alone.
    entries.forEach((entry, i) => {
      const label = entry ? entry.save.name : EMPTY
      font.draw(
        context,
        label,
        centred(font, label, layout.rows.x + wordsOff, layout.rows.width),
        layout.rows.y[i] + yOff
      )
    })

    // The title is plain too: the generic enter gives the title (100, 100, 60)
    // (0x41B35E..0x41B379), mean 86, and nothing on the way to kind 8 changes
    // it (0x428C0C prints it as it stands).
    const title = feText(SCREENS[screen].title)
    titled.draw(
      context,
      title,
      centred(titled, title, layout.text.title.x + wordsOff, layout.text.title.width),
      layout.text.title.y + yOff
    )

    // The panel's CONTENTS exist only once it has unrolled (`[0x512EB4]`):
    // the selected slot's squad as badges and stripes, and its mission line.
    if (panel.frame() !== PANEL_OPEN) return
    const entry = entries[selection]
    if (!entry) return
    entry.save.squad.forEach((pig, n) => {
      const rowY = layout.squad.top + layout.squad.pitch * n + yOff
      const step_ = stepOf(pig.rank)
      if (step_ > 0) {
        const stripes = sprites.get(STRIPES[step_ - 1] ?? STRIPES[0])
        context.drawImage(stripes.image, layout.squad.stripes, rowY)
      }
      // A GRUNT draws nothing, the exe's own class-0 skip — which is why a
      // fresh campaign shows an empty column.
      if (pig.rank !== 0) {
        const badge = sprites.get(BADGE[careerOf(pig.rank)] ?? 'pcHweap')
        const badgeX = layout.squad.badge - (step_ > 0 ? layout.squad.inset : 0)
        context.drawImage(badge.image, badgeX, rowY)
      }
    })
    const mission = `${feText(MISSION_TEXT)}${entry.save.position}`
    font.draw(
      context,
      mission,
      centred(font, mission, layout.mission.x, layout.mission.width),
      layout.mission.y + yOff
    )
  }

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    let due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    if (due > MOST_TICKS) due = MOST_TICKS
    // Every frontend screen pumps the frontend's one particle list after its
    // own update and paints it over itself (ui/particles/list.ts).
    for (let i = 0; i < due; i++) {
      advance()
      tickParticles({ kind: FrontendKind.Load })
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
        plain = shared.plain
        titled = titleFont(TitledKind.Load, shared)
        art = sprites
      } catch (error) {
        reportFailure(`loading the ${screen === SlotScreen.Load ? 'LOAD GAME' : 'SAVE ARMY'} screen`, error)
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
      selection = OPENING_ROW
      y.value = START.y
      y.velocity = 0
      words.value = START.words
      words.velocity = 0
      phase = 'arriving'
      leavingTo = null
      panel.set(0)
      plates.forEach((plate) => plate.set(2))
      void refresh().then(() => draw())
      draw()
      run(true)
    },
    selected: () => selection,
    labels: () => entries.map((entry) => (entry ? entry.save.name : EMPTY)),
    values: () =>
      entries.map((entry) => (entry ? `${entry.save.position}/${CAMPAIGN_LENGTH}` : null)),
    flipping: () => phase !== 'here',
    refresh,
    layout
  }
}
