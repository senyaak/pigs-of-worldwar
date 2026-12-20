// VOLUME CONTROL — record 20, kind 7: an OVERLAY over the OPTIONS machine.
//
// AUDIO on OPTIONS is action 2, the same link the pig menu rides: record 20
// is laid OVER record 2, which keeps updating and drawing underneath and dims
// (`frontend/options-family.md`, `frontend/pig-menu.md`). This module is the
// overlay's motion, its picture and its input; what a press MEANS is
// `lib/game/volumeControl.ts`, and the machine under it is `barScreen.ts`,
// which hosts it through `MachineOverlay`.
//
// **The look is one panel and two knobs.** `vol00`, 368×240, at
// (100, 240 + 2·scaleY(y)), y being the panel's own cell sprung 400 → 0
// (gain 8, damping 30, cap 30: 0x425010..0x425033; the draw, 0x41DEE3). The
// knobs are `vollit01..03` by their shade widget's frame, at
// `x = 230 + trunc(25·v/2)` and `y = scaleY(y) + 320` for MASTER and +351 for
// SFX (the widget pass, 0x41EE39..0x41EE95) — and `v` is not the setting but
// the slider widget's FRAME, walked to the setting one step a tick
// (0x423E10(·, 10 / 12, value, 1, 1) at 0x42801C and 0x42803C), so a knob
// SLIDES. The pass stops one pair short of the third slider: VOICES has one
// in the exe, built and walked, and never drawn.
//
// **The machine is pulled UP while it stands**: the overlay's update springs
// the machine's own displacement to −180 (gain 5, damping 14, cap 20,
// 0x424FEE), and the machine's update only drops it back once the panel's
// cell is home at 400 (0x423ECB).
//
// **Leaving is two moves** (0x4261C5): the three sliders are walked back to 0
// and, once MASTER's and SFX's are there, the words hide and the panel is
// LAUNCHED back to 400 (accel 15, cap 80); the overlay is gone the tick it
// arrives. INDU009 at 100 opens it (0x4200F6) and closes it (0x42D6D4).

import {
  ROW_COUNT,
  ROW_TEXT,
  MODE_TEXT,
  VOICES_TEXT,
  VOLUME_TITLE,
  VolumeRow,
  VolumeVerb,
  engineLevels,
  knobX,
  volumePress,
  volumeStep
} from '../../../lib/game/volumeControl'
import type { VolumeOutcome, VolumeSettings, VolumeState } from '../../../lib/game/volumeControl'
import { SILENT } from '../audio/bank'
import { engineMix, setMasterVolume, setSfxVolume, setSpeechOn } from '../audio/mixer'
import type { Bank } from '../audio/bank'
import type { Action } from '../input/actions'
import { feText } from './barScreen'
import type { MachineOverlay, OverlayFonts } from './barScreen'
import { BLINK_1006, widget } from './frames'
import { ItemKind, itemBoxes } from './itemBox'
import { canvasPoint, trackRows } from './mouseRows'
import type { RowBox } from './mouseRows'
import { launch, spring, still } from './springs'
import type { Launch, Spring } from './springs'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { reportFailure } from '../failures/report'

/** The frontend's 1024×820 squeezed to 640×480 (0x41ADD0, `[0x51F120]` 1). */
const scaleY = (y: number): number => Math.trunc((y * 480) / 820)

/** The panel's cell — parked at 400 below the screen, sprung home to 0, and
 * launched back out to 400 on the way off. */
const PARKED = 400
const RISE: Spring = { gain: 8, damping: 30, cap: 30 }
const SINK: Launch = { accel: 15, cap: 80 }
/** Where the overlay holds the machine, in the machine's own units, and how
 * it pulls it there (0x424FEE). */
const MACHINE_LIFT = -180
const MACHINE_PULL: Spring = { gain: 5, damping: 14, cap: 20 }

/** `vol00` at (100, 240 + 2·scaleY(y)) — 0x41DEE3. */
const PANEL = { x: 100, y: 240, width: 368, height: 240 }
/** The two knobs' rows: `scaleY(y) + 320`, then 31 lower (0x41EE55..0x41EE8C). */
const KNOB_Y = { [VolumeRow.Master]: 320, [VolumeRow.Sfx]: 351 }
const KNOB_SIZE = 48
const SHADES = ['vollit01', 'vollit02', 'vollit03']

/**
 * The words' boxes, in pixels at rest, and they ride `scaleY(y)` — the
 * update writes the panel's cell as the box origin (0x425048..0x425058).
 * Out of `.data` in the frontend's 1024×820, squeezed:
 *
 * - the TITLE is kind 7's own string box, (380, 510) 160+80 wide (0x4C1548,
 *   0x4C15A8, 0x4C1608 at index 7), and is CENTRED across it, the
 *   frontend's alignment mode 2. The exe's title printer never prints it
 *   (`docs/facts/menu.md`, the `[gap]` on this screen), and the x still
 *   carries the main menu's −25;
 * - the ROWS are kind 7's item records 35..38 at 0x4C1728, at an origin of x
 *   0 (0x425048, `ui/itemBox.ts`): x 208. Their drawer switches the printer
 *   to mode 0, LEFT at the box's edge, before it prints the label
 *   (0x429598 → 0x431B90).
 */
const TITLE_BOX = { x: 212, y: 298, width: 150 }
const ROW_BOXES = itemBoxes(ItemKind.Volume)
/**
 * A row's VALUE is printed after its label on the same line, seven spaces on:
 * the string at 0x4C0E54, then the value's fetext, each carrying on from the
 * pen where the last stopped (mode 0, 0x429640..0x429652).
 */
const VALUE_GAP = '       '
/**
 * The lit value FLASHES. A counter is stepped once for every row the drawer
 * prints and wraps past 100 (0x4295A4..0x4295B6); the lit row's value is
 * printed in colour 200 above 30 and 20 at or below it (0x4295D3..0x4295DD) —
 * the light shade and the dark one. Everything else on the panel is printed
 * in (120, 120, 80), the light shade, and the title in (100, 100, 60), the
 * plain one (0x42956F..0x429582; `frontend/words-and-boxes.md` for the mean).
 */
const FLASH_WRAP = 100
const FLASH_DARK_AT = 30

/** The open and the close (`Indu009`, index 18, at 100). */
const ARRIVE = { name: 'INDU009', gain: 1 }

export type OverlayPhase = 'closed' | 'arriving' | 'here' | 'leaving'

export interface VolumeControl extends MachineOverlay {
  /** Up over OPTIONS, always on MODE — the link resets the record's row
   * (0x42C788 → 0x42CC80). */
  open(): void
  phase(): OverlayPhase
  /** The e2e window: the lit row, the four labels, and what each prints —
   * MODE and VOICES their word, the sliders their number. */
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  /** Where each knob was drawn last, in canvas pixels — the paint check's
   * anchor. */
  knobs(): { master: { x: number; y: number }; sfx: { x: number; y: number } }
  /** Every frontend sound played since the app started, in order. */
  heard(): string[]
}

export function initVolumeControl(canvas: HTMLCanvasElement): VolumeControl {
  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let phase: OverlayPhase = 'closed'
  /**
   * The settings the knobs show. The exe's are the TEAM's bytes and are saved
   * with the army; this keeps them for the process and starts them where the
   * engine stands (`docs/facts/menu.md`, the `[gap]` on VOLUME CONTROL).
   */
  let state: VolumeState | null = null
  const cell = still(PARKED)
  /** Widgets 10 and 12, the sliders' frames, and 9 and 11, their shades. */
  const slider = { [VolumeRow.Master]: widget(0), [VolumeRow.Sfx]: widget(0) }
  const shade = { [VolumeRow.Master]: widget(0), [VolumeRow.Sfx]: widget(0) }
  /** Widget 14, VOICES' own slider: walked like the others, never drawn. */
  const voicesSlider = widget(0)
  let flash = 0
  /** Whether each row's VALUE is in the dark shade this frame. */
  const darkValue = [false, false, false, false]
  let wordsShown = false
  const drawnKnobs = { master: { x: 0, y: 0 }, sfx: { x: 0, y: 0 } }
  /** A slider value the pointer asked for, stepped toward a press a tick. */
  const wanted: Partial<Record<VolumeRow, number>> = {}

  const settings = (): VolumeSettings => {
    if (state) return state.settings
    // First open: the engine's own levels as the knobs' steps, and MODE on
    // STEREO, which is what the frontend's cold start hands the engine
    // (0x426E14).
    const mix = engineMix()
    state = {
      row: VolumeRow.Mode,
      settings: {
        mode: 1,
        master: Math.trunc(mix.master / 10),
        sfx: Math.trunc(mix.sfx / 10),
        voices: mix.speech ? 1 : 0
      },
      preview: 0
    }
    return state.settings
  }

  /** The selection changed (0x428003): the sliders are aimed at the values,
   * the lit slider's shade blinks and the others walk back to dim. */
  const relight = (): void => {
    if (!state) return
    slider[VolumeRow.Master].goTo(state.settings.master)
    slider[VolumeRow.Sfx].goTo(state.settings.sfx)
    for (const row of [VolumeRow.Master, VolumeRow.Sfx] as const) {
      if (state.row === row) shade[row].play(BLINK_1006)
      else shade[row].goTo(0)
    }
  }

  /** Hand a press's outcome to the engine and the speakers. */
  const sound = (outcome: VolumeOutcome): void => {
    if (!state) return
    if (outcome.apply) {
      const levels = engineLevels(state.settings)
      setMasterVolume(levels.master)
      setSfxVolume(levels.sfx)
      setSpeechOn(levels.speech)
    }
    if (outcome.sound) bank.play(outcome.sound.name, { gain: outcome.sound.gain })
    if (outcome.preview) {
      bank.play(outcome.preview.name, { gain: outcome.preview.gain, full: outcome.preview.full })
    }
    relight()
  }

  const press = (verb: VolumeVerb): void => {
    if (!state) return
    sound(volumePress(state, verb))
  }

  const close = (): void => {
    if (phase === 'closed' || phase === 'leaving') return
    phase = 'leaving'
    bank.play(ARRIVE.name, { gain: ARRIVE.gain })
  }

  // THE MOUSE (docs/facts/menu.md): hovering lights a row a tick at a time,
  // a click on MODE is its SELECT and on VOICES flips it, a press or a drag
  // on a slider's row walks its knob to the pointer a step a tick, and a
  // click off the panel is the back key. None of it is the exe's, which has
  // no pointer at all.
  const rowBands = (): RowBox[] => {
    if (phase !== 'here' && phase !== 'arriving') return []
    const ride = scaleY(cell.value)
    // A row's band runs from just over its words to just over the next row's
    // (ui/mouseRows.ts), and the last one a line's pitch on.
    return ROW_BOXES.map((box, i) => ({
      x: PANEL.x,
      y: box.y - 6 + ride,
      width: PANEL.width,
      height: i + 1 < ROW_BOXES.length ? ROW_BOXES[i + 1].y - box.y : 30
    }))
  }
  const mouse = trackRows(canvas, rowBands, () => {})
  /** The slider value under the pointer: the knob's middle on it. */
  const valueAt = (x: number): number => {
    let best = 0
    for (let v = 0; v <= 10; v++) {
      if (Math.abs(knobX(v) + KNOB_SIZE / 2 - x) < Math.abs(knobX(best) + KNOB_SIZE / 2 - x)) best = v
    }
    return best
  }
  const aim = (event: MouseEvent): void => {
    const point = canvasPoint(canvas, event)
    if (point === null) return
    const bands = rowBands()
    bands.forEach((band, row) => {
      if (row !== VolumeRow.Master && row !== VolumeRow.Sfx) return
      if (point.y >= band.y && point.y < band.y + band.height && point.x >= band.x && point.x < band.x + band.width) {
        wanted[row] = valueAt(point.x)
      }
    })
  }
  canvas.addEventListener('mousedown', (event) => {
    if (phase !== 'here' && phase !== 'arriving') return
    const point = canvasPoint(canvas, event)
    if (point === null) return
    const ride = 2 * scaleY(cell.value)
    const off =
      point.x < PANEL.x ||
      point.x >= PANEL.x + PANEL.width ||
      point.y < PANEL.y + ride ||
      point.y >= PANEL.y + ride + PANEL.height
    if (off) {
      close()
      return
    }
    aim(event)
  })
  canvas.addEventListener('mousemove', (event) => {
    if ((event.buttons & 1) === 0) return
    if (phase !== 'here' && phase !== 'arriving') return
    aim(event)
  })

  /** The pointer's walk, one row and one knob step a tick. */
  const follow = (): void => {
    if (!state) return
    const hovered = mouse.hovered()
    if (hovered >= 0) {
      if (hovered === state.row) {
        const clicked = mouse.clicked()
        mouse.clear()
        if (clicked && state.row === VolumeRow.Mode) press(VolumeVerb.Select)
        if (clicked && state.row === VolumeRow.Voices) {
          press(state.settings.voices === 0 ? VolumeVerb.Right : VolumeVerb.Left)
        }
      } else {
        state.row = hovered > state.row ? state.row + 1 : state.row - 1
        relight()
      }
    }
    const row = state.row
    if (row !== VolumeRow.Master && row !== VolumeRow.Sfx) return
    const target = wanted[row]
    if (target === undefined) return
    const now = row === VolumeRow.Master ? state.settings.master : state.settings.sfx
    if (target === now) {
      delete wanted[row]
      return
    }
    sound(volumeStep(state, target > now ? 1 : -1))
  }

  return {
    async load() {
      if (art) return
      try {
        art = await loadSprites(['vol00', ...SHADES])
      } catch (error) {
        reportFailure('loading the volume control', error)
      }
    },
    use(it) {
      bank = it
    },
    open() {
      settings()
      if (!state) return
      state.row = VolumeRow.Mode
      cell.value = PARKED
      cell.velocity = 0
      phase = 'arriving'
      wordsShown = false
      for (const key of Object.keys(wanted)) delete wanted[Number(key) as VolumeRow]
      relight()
      bank.play(ARRIVE.name, { gain: ARRIVE.gain })
    },
    phase: () => phase,
    up: () => phase !== 'closed',
    handle(action: Action) {
      if (phase === 'closed' || phase === 'leaving') return
      if (action === 'menuUp') press(VolumeVerb.Up)
      else if (action === 'menuDown') press(VolumeVerb.Down)
      else if (action === 'menuLeft') press(VolumeVerb.Left)
      else if (action === 'menuRight') press(VolumeVerb.Right)
      else if (action === 'menuSelect') press(VolumeVerb.Select)
      else if (action === 'menuBack' || action === 'menuEscape') close()
    },
    tick(machine) {
      if (phase === 'closed') return
      if (phase === 'arriving' || phase === 'here') {
        machine.pull(MACHINE_LIFT, MACHINE_PULL)
        if (spring(cell, 0, RISE)) phase = 'here'
        // The words show as soon as the panel's widget stands on its frame
        // (0x425038), which the machine's own enter built it on — so from
        // the first tick, riding up with the panel.
        wordsShown = true
        follow()
      } else {
        // Leaving: the sliders home first, then the panel goes.
        for (const one of [slider[VolumeRow.Master], slider[VolumeRow.Sfx], voicesSlider]) {
          if (!one.walking()) one.goTo(0)
        }
        if (slider[VolumeRow.Master].frame() <= 0 && slider[VolumeRow.Sfx].frame() <= 0) {
          wordsShown = false
          if (launch(cell, PARKED, SINK)) phase = 'closed'
        }
      }
      slider[VolumeRow.Master].tick()
      slider[VolumeRow.Sfx].tick()
      voicesSlider.tick()
      shade[VolumeRow.Master].tick()
      shade[VolumeRow.Sfx].tick()
      // The flash counter, a step per row printed.
      for (let row = 0; row < ROW_COUNT; row++) {
        flash += 1
        if (flash > FLASH_WRAP) flash = 0
        darkValue[row] = flash <= FLASH_DARK_AT
      }
    },
    draw(context, fonts: OverlayFonts) {
      if (phase === 'closed' || !art || !state) return
      const panel = art.get('vol00')
      context.drawImage(panel.image, PANEL.x, PANEL.y + 2 * scaleY(cell.value))
      knobsOf(context, art, scaleY(cell.value))
      if (wordsShown) wordsOf(context, fonts, scaleY(cell.value))
    },
    rows: rowBands,
    selected: () => (state ? state.row : VolumeRow.Mode),
    labels: () => [VolumeRow.Mode, VolumeRow.Master, VolumeRow.Sfx, VolumeRow.Voices].map((row) => feText(ROW_TEXT[row])),
    values: () => {
      const now = settings()
      return [feText(MODE_TEXT + now.mode), String(now.master), String(now.sfx), feText(VOICES_TEXT + now.voices)]
    },
    flipping: () => phase !== 'here',
    knobs: () => ({ master: { ...drawnKnobs.master }, sfx: { ...drawnKnobs.sfx } }),
    heard: () => bank.played()
  }

  /** The two knobs — kept a function of their own so a refusal to draw one
   * piece can never take the rest of the frame with it (docs/testing.md). */
  function knobsOf(context: CanvasRenderingContext2D, sprites: SpriteSet, ride: number): void {
    for (const row of [VolumeRow.Master, VolumeRow.Sfx] as const) {
      const look = sprites.get(SHADES[Math.min(shade[row].frame(), SHADES.length - 1)])
      const at = { x: knobX(slider[row].frame()), y: KNOB_Y[row] + ride }
      context.drawImage(look.image, at.x, at.y)
      if (row === VolumeRow.Master) drawnKnobs.master = at
      else drawnKnobs.sfx = at
    }
  }

  /** The title and the four rows, MODE and VOICES with their values. */
  function wordsOf(context: CanvasRenderingContext2D, fonts: OverlayFonts, ride: number): void {
    if (!state) return
    const title = feText(VOLUME_TITLE)
    fonts.plain.draw(
      context,
      title,
      Math.round(TITLE_BOX.x + (TITLE_BOX.width - fonts.plain.measure(title)) / 2),
      TITLE_BOX.y + ride
    )
    ROW_BOXES.forEach((box, row) => {
      const label = feText(ROW_TEXT[row as VolumeRow])
      const left = box.x
      fonts.lit.draw(context, label, left, box.y + ride)
      if (!state || (row !== VolumeRow.Mode && row !== VolumeRow.Voices)) return
      const value =
        row === VolumeRow.Mode
          ? feText(MODE_TEXT + state.settings.mode)
          : feText(VOICES_TEXT + state.settings.voices)
      const font = row === state.row && darkValue[row] ? fonts.off : fonts.lit
      const x = left + fonts.lit.measure(label) + fonts.lit.measure(VALUE_GAP)
      font.draw(context, value, x, box.y + ride)
    })
  }
}
