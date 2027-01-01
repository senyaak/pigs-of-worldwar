// KIND 2 — the frontend's OTHER layout, which SELECT TEAM (record 3) and
// MULTI-PLAYER (record 16) both wear.
//
// This is not the machine. The exe draws every kind from one function
// (0x41BEF0) through a table at 0x41E72C: kind 1 is the machine at 0x41BF6C,
// kind 2 is 0x41CBE1, and this file is that arm. It was read blit by blit
// 2026-08-13 and every number below carries the address it came from
// (`frontend/single-player-chain.md`, `frontend/select-team-machinery.md`, in
// the disasm repo). What a RECORD adds on top — its rows' words, what SELECT
// does, record 3's pig — is the record's own module: `ui/teamScreen.ts` and
// `ui/multiPlayer.ts`.
//
// **The lit row is BRACKETED, and the brackets SLIDE.** `selec00..05` at
// x 298 and `lit1..3` at x 537 sit either side of the console, and both take
// their y from `[0x512C18]` — which is **widget 0's FRAME**, the same array
// the band reads widget 5's out of at `[0x512C2C]`. Widget 0 walks FIVE frames
// per row, so `2·scaleY(4·frame)` moves the pair about 23 pixels a row, which
// is the text rows' own pitch: they travel down the list with the selection.
// The first pass here read the two literals 170 and 202 as fixed positions and
// the frame as the only thing that moved — play's screenshot showed the lamp
// stranded at the top while the third name was lit, which is what put it
// right. The `selcog` carriage at (553, 180) does not follow the row; the arm
// blits it at a literal on the console's travel, and its cog turns with the
// console's height. A `select` frame rides with the pair and boxes the lit
// name (0x41EBD9). **The reel and the lamp are the kind's, not record
// 3's**: the selection-changed routine's kind-2 arm aims widget 0 at five
// frames a row and gives widget 1 script 1002 on every kind-2 record
// (0x427E42..0x427E64); only the nation and the pig are record 3's
// (0x427E0F).
//
// **The screen is BUILT in front of the player** (ui/kindTwoMotion.ts): the
// rack swings in from the lower right, the right-hand group slides in from
// the right, the arms drift down and the pig pops up; the console waits for
// the rack and rises from below. What rides over the arm's furniture — the
// right-hand group and the three selection pieces — is the widget pass's
// kind-2 case, ui/kindTwoWidgets.ts. The draw list is flushed from its LAST
// entry down (0x418489), so within the arm the last blit lies lowest: the
// rack first, the skirt on top, and the whole widget pass over the arm.

import { loadFrontend, SCREEN, feText } from './barScreen'
import type { Font } from './font'
import { widget, LAMP_BLINK } from './frames'
import { carriageFrame, consoleDrop, kindTwoDrive, pigDrop, scaleX, scaleY, selectionDrop } from './kindTwoMotion'
import type { KindTwoCells, KindTwoPhase } from './kindTwoMotion'
import { WIDGET_ART, cloneWidgetLayout, drawWidgets, WIDGET_LAYOUT } from './kindTwoWidgets'
import { trackRows } from './mouseRows'
import { PLATE_ART } from './slotPlates'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { loadSprites } from './sprites'
import type { Sprite, SpriteSet } from './sprites'
import { SILENT } from '../audio/bank'
import type { Bank } from '../audio/bank'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import { Shade } from '../../../lib/game/textShade'
import { reportFailure } from '../failures/report'
import { walkRecord } from './settled'
import { drawParticles, spawnSparks, tickParticles } from './particles/list'
import { TEAM_SPARKS } from './particles/sparks'
import { FrontendKind } from './particles/kinds'
import { ItemKind, itemBoxes } from './itemBox'
import { TitledKind, titleBox } from './titleBox'
import { printBigTitle, titleFont } from './titlePrinter'

/** What the kind-2 loader arm (0x422270) decompresses, less the pieces this
 * kind's own arm never blits. `pigbkpc1` is the backdrop every screen sits
 * on and belongs to none of them. */
const ART = [
  'pigbkpc1',
  'counsele',
  'track',
  'namarm1',
  'namarm2',
  'name0',
  'name1',
  'name2',
  'name3',
  'name4',
  'name5',
  'selcog1',
  'selcog2',
  'selcog3',
  'selcog4',
  'selcog5',
  'selcog6',
  'selec00',
  'selec01',
  'selec02',
  'selec03',
  'selec04',
  'selec05',
  'lit1',
  'lit2',
  'lit3',
  'standpc',
  ...PLATE_ART,
  ...WIDGET_ART
]

/** `Fesounds.srl` entry 4 at volume 60 — the reel stopping (0x41F34F). */
const CLICK = { name: 'CLICK1', gain: 0.6 }
/** Entry 5 at volume 20 — the cog, while the console moves (0x424235,
 * 0x425937). */
const COG = { name: 'COG', gain: 0.2 }

/** The global 50 the whole frontend widens itself by — `[0x4C0C5C]`, which
 * every x on this screen is written against. */
const STRETCH = 50

/**
 * Where each piece of the arm's furniture lands, at rest. The console, its
 * skirt and the carriage ride `2·⌊scaleY(E)/2⌋` (0x41BF3E..0x41BF52), the
 * console's own travel; the selection pieces, in `widgets`, ride twice it.
 */
const LAYOUT = {
  /** `counsele`'s frame, the machine's three-piece stretch: source `0..128` at
   * x, a two-pixel column repeated 25 times from `repeat`, and `128..end` at
   * `tail` (0x41cc8b). */
  console: { x: 335, y: 160, seam: 128, repeat: 463, tail: 513 },
  /** Its SKIRT: source rows 290..294 blitted twenty-five times, stepping +4
   * down from y 450 — it runs off the bottom and the canvas clips it exactly
   * as the flush does (0x41cbfe..0x41cc50). */
  skirt: { x: 335, y: 450, top: 290, bottom: 294, step: 4, times: 25 },
  /** The carriage, `selcog` at a literal (0x41cc61), its picture rebuilt
   * from the console every tick (0x41FC97). */
  carriage: { x: 553, y: 180 },
  /** The two arms of the panel, at `y = scaleY([0x512954])` (0x41cdb0). */
  namarm1: { x: 55 },
  namarm2: { x: 460 },
  /** The name band between them, stretched the machine's way again, at
   * `namarm + 24` — and eight pixels higher on one frame of six
   * (0x41ce23: `(frame + 6) % 6 == 3`). */
  band: { x: 98, repeat: 298, tail: 348, drop: 24, wobble: 8, wobbleOn: 3 },
  /** ONE rack, where the machine draws two: source `{2, 2, 64, 480}` through
   * the stretching blitter at (`scaleX([0x512CD8]) + 651`,
   * `2·scaleY([0x512958]) + 742`) with width −64 and height `−101 − 480`, so
   * the flush draws it turned half round over x 587..651 and y 161..742
   * (0x41D00C..0x41D078). */
  track: { x: 651, y: 742, left: 2, top: 2, width: 64, height: 581 },
  /** The widget pass's pieces (ui/kindTwoWidgets.ts). */
  widgets: WIDGET_LAYOUT
}

/** How tall a row's own hit band is where the letters have not loaded — the
 * pitch of the exe's own boxes (216 → 238), and only the mouse reads it. */
const ROW_HEIGHT = 22

/**
 * The WORDS, out of the exe's tables. The TITLE is folded with this kind's own
 * origin, a constant −50 on the x that does not ride the screen, and the arms'
 * drop on the y (`ui/titleBox.ts`); the ROWS with the items' origin, the same
 * −50 (`ui/itemBox.ts`, `frontend/title-origin.md`): x 379, 162 wide, inside
 * the console's 335..564. The boxes are the KIND's, not the record's, so
 * record 3 and record 16 write in the same ones. Kind 2 carries EIGHT though
 * no kind-2 screen has more than six items — the layout is shared with the
 * scrolling lists (records 44 and 46), which clamp the lit row to four and
 * carry the surplus as an offset (0x427d96).
 */
const TEXT = {
  title: titleBox(TitledKind.Team),
  rows: itemBoxes(ItemKind.Team)
}

/** Widget 0 walks five frames for every row it moves (0x41F34F, asked for
 * by 0x427E4C). */
const FRAMES_PER_ROW = 5
const EMBLEMS = 6

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

/** Where this kind's pieces sit. Cloned per screen so a console nudge moves
 * the one being looked at, exactly as `ui/barScreen.ts` does it. */
export type KindTwoLayout = typeof LAYOUT & { text: typeof TEXT }

const cloneLayout = (): KindTwoLayout => ({
  console: { ...LAYOUT.console },
  skirt: { ...LAYOUT.skirt },
  carriage: { ...LAYOUT.carriage },
  namarm1: { ...LAYOUT.namarm1 },
  namarm2: { ...LAYOUT.namarm2 },
  band: { ...LAYOUT.band },
  track: { ...LAYOUT.track },
  widgets: cloneWidgetLayout(),
  text: {
    title: { ...TEXT.title },
    rows: TEXT.rows.map((row) => ({ ...row }))
  }
})

/** One row as its record prints it. */
export interface KindTwoRow {
  text: string
  shade: Shade
}

/**
 * A list that SCROLLS past the kind's boxes — CHEAT LEVEL SELECT's, record 44
 * (`frontend/cheat-mission-select.md`). The selection routine holds the
 * record's row on one box and folds every move into a cursor of its own
 * (0x427D96..0x427DF1), so the reel, the lamp and the frame stay parked on
 * that box and the WORDS move under them.
 */
export interface KindTwoScroll {
  /** How many items the list holds. */
  items: number
  /** The box the lit item always stands in — the pinned row. */
  pin: number
  /** Where the cursor stands when the screen arrives. */
  open(): number
  /** Where one press up (−1) or down (+1) takes the cursor. */
  step(cursor: number, by: number): number
}

/** One of `Fesounds.srl`'s, played off the front end's bank. */
export interface FrontendSound {
  name: string
  gain: number
}
type Play = (sound: FrontendSound) => void

/** What a kind-2 RECORD brings to the kind. */
export interface KindTwoRecord {
  canvas: HTMLCanvasElement
  /** fetext: the record's title. */
  title: number
  /** The record's item count — for a scrolling list, the boxes it is drawn
   * in. */
  count: number
  /** What every row prints, and in which shade, while `lit` is lit — for a
   * scrolling list `lit` is the cursor and a row is a box. */
  rows(lit: number): KindTwoRow[]
  /** The record's scrolling list, or null where every item has a box of its
   * own (records 3 and 16). */
  scroll: KindTwoScroll | null
  /** The row lit as the screen comes up; a scrolling list has its own
   * (`KindTwoScroll.open`), and this is not asked. */
  opens: number
  /** Whether the record switches the pig display `[0x513038]` on — record 3
   * does, record 16 never (`docs/facts/menu.md`). */
  pig: boolean
  /** Drawn straight after the backdrop, under every piece of the console —
   * record 3's pig on its turntable, `drop` pixels below its rest, and record
   * 16's plates, which the arm draws last and so lowest (0x41D099). */
  underlay(context: CanvasRenderingContext2D, art: SpriteSet, drop: number): void
  /** The screen comes in, before its first picture. */
  onEnter(): void
  /** One frontend tick, after the kind's own motion; `leaving` while the
   * screen is being taken apart. */
  onTick(leaving: boolean): void
  /** The lit row — the cursor, on a scrolling list — moved to `row`. */
  onStep(row: number): void
  /** SELECT on `row`: where to go once the screen has left, or, staying,
   * whether the press came to something. */
  choose(row: number, play: Play): (() => void) | boolean
  /** LEFT (−1) or RIGHT (+1) on `row`: of the kind's records only record 16's
   * rows answer it (0x42AA93..0x42AAB6, 0x42AC33..0x42AC4E). */
  sideways(row: number, by: 1 | -1, play: Play): void
  /** BACKSPACE, the back routine. */
  onBack(): void
  /** ESC. */
  onEscape(): void
}

export interface KindTwoScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  /** The machinery as the last frame drew it, for a spec to read the canvas
   * against: the six moving numbers in the frontend's own units, the reel's
   * and the lamp's frames, the phase, and the frontend ticks run. */
  machinery(): KindTwoMachinery
  /** Every front-end sound played so far, the one way a spec hears. */
  heard(): string[]
  layout: KindTwoLayout
}

export interface KindTwoMachinery extends KindTwoCells {
  reel: number
  lamp: number
  phase: KindTwoPhase
  ticks: number
}

export function initKindTwo(record: KindTwoRecord): KindTwoScreen {
  const canvas = record.canvas
  const layout = cloneLayout()
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let fonts: Record<Shade, Font> | null = null
  let titled: Font | null = null

  let selection = 0
  let visible = false
  let loaded = false
  /** Where the words and their mouse boxes stand: the console's travel. */
  let offset = 0
  let ticks = 0

  /** The six moving numbers, the exe's (ui/kindTwoMotion.ts). */
  const driveOn = kindTwoDrive(record.pig)
  /** The REEL: five frames a row, and the emblem is `frame % 6`. */
  const reel = widget(0)
  /** The lamp, which blinks on the same script the machine's rack does. */
  const lamp = widget(0)
  /** The name band, whose one-frame-in-six wobble is its own frame. */
  const band = widget(0)
  let leaving: (() => void) | null = null
  const scroll = record.scroll
  /** On a scrolling list, the item a click asked for: the cursor walks to it
   * an item a tick and chooses it on arrival — the remake's pointer, below. */
  let target: number | null = null

  const step = (by: number): void => {
    if (scroll !== null) {
      selection = scroll.step(selection, by)
      // The row stays pinned: the reel is asked for the frame it already
      // stands on, and the lamp's script starts again — the kind's tail on
      // every move (0x427E42..0x427E64). Nothing walks, so nothing clicks.
      reel.goTo(scroll.pin * FRAMES_PER_ROW)
      lamp.play(LAMP_BLINK)
      record.onStep(selection)
      return
    }
    const next = (selection + by + record.count) % record.count
    if (next === selection) return
    selection = next
    reel.goTo(selection * FRAMES_PER_ROW)
    lamp.play(LAMP_BLINK)
    record.onStep(selection)
  }

  const navigate = (go: () => void): void => queueMicrotask(go)

  const play: Play = ({ name, gain }) => void bank.play(name, { gain })

  const choose = (): boolean => {
    if (driveOn.phase() !== 'here') return false
    const go = record.choose(selection, play)
    if (typeof go === 'boolean') return go
    leaving = go
    driveOn.leave()
    return true
  }

  /** BACKSPACE and ESC go through the same leave: every frontend navigation
   * runs it (0x42DE40, `frontend/escape-and-pause.md`). */
  const leaveBy = (go: () => void): void => {
    if (leaving !== null) return
    leaving = go
    driveOn.leave()
  }

  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuUp' || action === 'menuDown') target = null
    if (action === 'menuUp') step(-1)
    else if (action === 'menuDown') step(1)
    else if (action === 'menuLeft' || action === 'menuRight') {
      if (leaving === null) record.sideways(selection, action === 'menuRight' ? 1 : -1, play)
    } else if (action === 'menuSelect') return choose()
    else if (action === 'menuBack') {
      // Refused until the screen stands (`[0x512E48]`).
      if (driveOn.phase() === 'here') leaveBy(record.onBack)
    } else if (action === 'menuEscape') leaveBy(record.onEscape)
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  /**
   * THE MOUSE, the same way the bar screens have it (ui/mouseRows.ts): the
   * light walks to whatever the pointer rests on, a row a tick, and a click on
   * the lit row chooses it. Play asked for it — "выбор отряда - мышкой не
   * выбирается" — and it costs this screen only its rows, which the draw loop
   * already has: the exe's own boxes, plus the entrance's offset, and a band
   * as tall as the letters that stand in them.
   */
  const mouse = trackRows(
    canvas,
    () =>
      Array.from({ length: record.count }, (_, i) => {
        const box = layout.text.rows[i]
        return {
          x: box.x,
          y: box.y + offset,
          width: box.width,
          height: fonts === null ? ROW_HEIGHT : fonts[Shade.Lit].height
        }
      }),
    // Choosing rides the light: the click queues (ui/mouseRows.ts) and lands
    // in `advance` when the reel's walk arrives at the row. A scrolling list
    // has no light to walk — the lit box never moves — so a click there names
    // the ITEM under it instead, and the cursor walks to that.
    (row) => {
      if (scroll === null || row < 0) return
      const item = selection - scroll.pin + row
      if (item >= 0 && item < scroll.items) target = item
    }
  )

  // …and the wheel is UP and DOWN on a scrolling list, the pointer's way
  // through the items no box shows, as on CONTROLLER SETUP. None of the
  // pointer is the exe's, which has none (`docs/facts/menu.md`).
  canvas.addEventListener('wheel', (event) => {
    if (!visible || scroll === null) return
    event.preventDefault()
    target = null
    step(event.deltaY > 0 ? 1 : -1)
  })

  /** A scrolling list follows a clicked item an item a tick, as a held key
   * would, and chooses it once it is lit and the screen has come to rest. */
  const followTarget = (): void => {
    mouse.clear()
    if (target === null) return
    if (target !== selection) step(target > selection ? 1 : -1)
    else if (driveOn.phase() === 'here') {
      target = null
      choose()
    }
  }

  /**
   * A line in one of the exe's boxes: centred across it with its TOP at the
   * box's own y, and riding the entrance with everything else.
   */
  const words = (
    context: CanvasRenderingContext2D,
    font: Font,
    text: string,
    box: { x: number; y: number; width: number }
  ): void => {
    font.draw(context, text, Math.round(box.x + (box.width - font.measure(text)) / 2), Math.round(box.y + offset))
  }

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !fonts || !titled) return
    const shades = fonts
    const cells = driveOn.cells()
    /** The console's own travel, which the words ride too. */
    offset = consoleDrop(cells.console)

    /** Source columns `from..to` of a sprite, at (x, y). */
    const slice = (s: Sprite, from: number, to: number, x: number, y: number): void =>
      context.drawImage(s.image, from, 0, to - from, s.height, x, y, to - from, s.height)

    /**
     * The machine's own stretch, a third screen using it: the piece up to
     * `seam`, then a two-pixel column of the source repeated until the global
     * 50 is used up, then the rest.
     */
    const stretched = (s: Sprite, seam: number, at: { x: number; repeat: number; tail: number }, y: number): void => {
      slice(s, 0, seam, at.x, y)
      for (let done = 0; done < STRETCH; done += 2) {
        slice(s, seam, seam + 2, at.repeat + done, y)
      }
      slice(s, seam, s.width, at.tail, y)
    }

    context.drawImage(art.get('pigbkpc1').image, 0, 0)

    // What the record lays under the console — record 3's pig — goes on
    // straight after the backdrop so every piece of the console can overlap
    // it, which is the order the original draws in.
    record.underlay(context, art, pigDrop(cells.pig))

    // THE ARM, lowest first: the flush takes its blits last to first.
    // 7. ONE rack, turned half round, mostly off the screen and clipped by the
    // canvas the way the flush clips it.
    const track = art.get('track')
    const rack = layout.track
    context.save()
    context.translate(rack.x + scaleX(cells.trackX), rack.y + 2 * scaleY(cells.trackY))
    context.scale(-1, -1)
    context.drawImage(
      track.image,
      rack.left,
      rack.top,
      track.width - rack.left,
      track.height - rack.top,
      0,
      0,
      rack.width,
      rack.height
    )
    context.restore()

    // 4-6. the panel: the band, then the two arms over it, on the arms' own
    // spring (0x41cdb0).
    const armY = scaleY(cells.arms)
    const plate = art.get(`name${band.frame() % 6}`)
    const wobbling = (band.frame() + 6) % 6 === layout.band.wobbleOn
    const bandY = armY + layout.band.drop - (wobbling ? 0 : layout.band.wobble)
    stretched(plate, 200, layout.band, bandY)
    context.drawImage(art.get('namarm2').image, layout.namarm2.x, armY)
    context.drawImage(art.get('namarm1').image, layout.namarm1.x, armY)

    // 3. the console proper.
    const console_ = art.get('counsele')
    stretched(console_, layout.console.seam, layout.console, layout.console.y + offset)

    // 2. the carriage, its cog turned by the console's own height.
    context.drawImage(
      art.get(`selcog${carriageFrame(cells.console) + 1}`).image,
      layout.carriage.x,
      layout.carriage.y + offset
    )

    // 1. the console's skirt — one four-row band, twenty-five times down.
    const skirt = layout.skirt
    for (let i = skirt.times - 1; i >= 0; i--) {
      context.drawImage(
        console_.image,
        0,
        skirt.top,
        console_.width,
        skirt.bottom - skirt.top,
        skirt.x,
        skirt.y + offset + i * skirt.step,
        console_.width,
        skirt.bottom - skirt.top
      )
    }

    // THE WIDGET PASS over all of it: the right-hand group, and the plate,
    // lamp and frame round the lit row, which SLIDE — their y carries widget
    // 0's own frame, and widget 0 is the reel.
    drawWidgets(context, art, layout.widgets, {
      group: scaleX(cells.group),
      selection: selectionDrop(cells.console) + 2 * scaleY(4 * reel.frame()),
      emblem: `selec0${reel.frame() % EMBLEMS}`,
      lamp: `lit${Math.min(lamp.frame(), 2) + 1}`
    })

    // The title rides the ARMS' cell, [0x512954], not the console's travel:
    // the update hands it that cell as its origin's y (0x424171).
    const { title } = layout.text
    printBigTitle(context, titled, feText(record.title), { ...title, y: title.y + armY })
    record.rows(selection).forEach((row, i) => {
      words(context, shades[row.shade], row.text, layout.text.rows[i])
    })
  }

  /** Whether the last tick was one of the leave's. */
  const takingApart = (): boolean => driveOn.phase() === 'leaving' || driveOn.phase() === 'gone'

  const advance = (): void => {
    driveOn.tick()
    record.onTick(takingApart())
    ticks += 1
    if (driveOn.rumbled()) bank.play(COG.name, { gain: COG.gain })
    // Two bursts off the console, after its cog (0x424241..0x4242A4).
    if (driveOn.sparked()) TEAM_SPARKS.forEach(spawnSparks)
    // The pointer moves the light one row a tick, exactly as a held key would
    // — never a jump, or the reel would be asked for a frame it cannot walk to
    // in time and the emblem would tear through five rows at once.
    const hovered = scroll === null ? mouse.hovered() : -1
    if (scroll !== null) followTarget()
    else if (hovered >= 0) {
      if (hovered === selection) {
        const clicked = mouse.clicked()
        mouse.clear()
        if (clicked) choose()
      } else step(hovered > selection ? 1 : -1)
    }
    // The reel clicks when it LANDS, not once per frame it passes: the
    // builder plays it on the step that reaches the frame it was aimed at.
    if (reel.tick() && !reel.walking()) bank.play(CLICK.name, { gain: CLICK.gain })
    lamp.tick()
    band.tick()
    if (driveOn.phase() === 'gone' && leaving) {
      const go = leaving
      leaving = null
      navigate(go)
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
    // Every frontend screen pumps the frontend's one particle list after its
    // own update and paints it over itself (ui/particles/list.ts). Records 3
    // and 16 both wear kind 2 (`frontend/fifty-two-menus.md`), so both glint
    // at kind 2's points and neither is crossed by the steam (0x419320).
    for (let i = 0; i < due; i++) {
      advance()
      // The reel is input's. The one frame this kind's update asks for is the
      // name band's (0x424101), which does not walk yet
      // (senyaak/pigs-of-worldwar#839).
      walkRecord(takingApart())
      tickParticles({ kind: FrontendKind.Team })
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
        fonts = {
          [Shade.Lit]: shared.lit,
          [Shade.Plain]: shared.plain,
          [Shade.Dark]: shared.off
        }
        titled = titleFont(TitledKind.Team, shared)
        art = sprites
      } catch (error) {
        // A stripped install has no frontend to wear.
        reportFailure('loading a kind-2 screen', error)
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
      driveOn.restart()
      record.onEnter()
      selection = scroll === null ? record.opens : scroll.open()
      target = null
      reel.set(0)
      // The arrival's own selection call (0x42A4F6..0x42A502) aims the reel at
      // the record's row from the frame the generic enter left it on: a row
      // below the first is a walk, five frames a box, which lands with the
      // reel's click.
      reel.goTo((scroll === null ? record.opens : scroll.pin) * FRAMES_PER_ROW)
      lamp.set(0)
      band.set(0)
      leaving = null
      ticks = 0
      lamp.play(LAMP_BLINK)
      // Paint the UN-ARRIVED state before the first tick. Without this the
      // canvas still holds the last frame drawn before `leave()` — the screen
      // settled — so coming back to it flashed the finished menu and only then
      // was built again.
      draw()
      run(true)
    },
    selected: () => selection,
    labels: () => record.rows(selection).map((row) => row.text),
    values: () => record.rows(selection).map(() => null),
    // Still moving until the whole machine has come to rest, the arms last.
    flipping: () => reel.walking() || !driveOn.settled(),
    heard: () => bank.played(),
    machinery: () => ({
      ...driveOn.cells(),
      reel: reel.frame(),
      lamp: lamp.frame(),
      phase: driveOn.phase(),
      ticks
    }),
    layout
  }
}
