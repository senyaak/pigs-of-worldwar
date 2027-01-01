// BATTLE RESULTS — the page after a battle that is not the campaign, the
// original's own 640×480 page: the SKIRMISH TABLE after a survival game
// (0x483CC0) and the DEATH MATCH page after a death match (0x484F70)
// (`debrief/skirmish-table.md`, `debrief/death-match-page.md` and
// `debrief/close-keys.md` in the disasm repo). What each says is worked out in
// lib/game/skirmishTable.ts and lib/game/deathMatchPage.ts; how it is closed in
// lib/game/resultsKeys.ts. This file draws it and runs its keys.
//
// Every text is centred on its x (0x481C20 with its last argument set), the
// heading in the battle's big letters and the rest in its small ones
// (ui/debriefLetters.ts).
//
// After a network battle neither page offers ESCAPE: the skirmish table stands
// on `multipl2`, whose right-hand key box is empty, and the death match page
// has `overlay` over its `[ESCAPE] RETRY`. ESC still closes the page, as SPACE
// does (`frontend/network-results-esc.md`).
//
// What is not drawn here: the Ace pig each side has on the drum at the lower
// right (R4 of senyaak/pigs-of-worldwar#639, the 3D overlay 0x4808C0), its own
// issue.

import { SCREEN } from './barScreen'
import { byId } from './dom'
import { loadDebriefLetters, printCentred as write } from './debriefLetters'
import type { DebriefLetters } from './debriefLetters'
import { loadDebriefSprites, loadTims, tinted } from './sprites'
import type { PaintableSprite, Sprite, SpriteSet } from './sprites'
import { trackRows } from './mouseRows'
import { controller } from '../input/controller'
import { bindings } from '../input/bindings'
import { keysDown, onCountedKey } from '../input/keyboard'
import { readButtons } from '../input/pad'
import { reportFailure } from '../failures/report'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { BattleResults } from '../../../lib/game/battleResults'
import { wordHeld } from '../../../lib/game/boundControls'
import type { ScanCode } from '../../../lib/game/controlBindings'
import { deathMatchPage } from '../../../lib/game/deathMatchPage'
import type { DeathMatchPage } from '../../../lib/game/deathMatchPage'
import { SHIPPED_PATCHES } from '../../../lib/game/patches'
import { nationColour } from '../../../lib/game/pigmap'
import {
  ACTION_WORD,
  FIRE_WORD,
  PageKey,
  keyDown,
  openPage,
  pageExit,
  pollControls
} from '../../../lib/game/resultsKeys'
import type { PageExit, PageState } from '../../../lib/game/resultsKeys'
import { skirmishTable } from '../../../lib/game/skirmishTable'
import type { SkirmishTable } from '../../../lib/game/skirmishTable'

/** Which of the two pages. */
export enum ResultsPage {
  Skirmish = 'skirmish',
  DeathMatch = 'deathMatch'
}

/** gtext: the pages' own words (195..202; the awards are 203..208). */
const BATTLE_RESULTS_TEXT = 195
const ROW_TEXTS = [196, 197, 198, 199, 200]
const WINS_TEXT = 201
const SPECIAL_AWARD_TEXT = 202

/** The backdrops (0x483D2B, 0x484F94): the skirmish table's on one machine and
 * after a network battle, and the death match's, one for both. */
const SKIRMISH_ART = 'multipl1'
const NETWORK_SKIRMISH_ART = 'multipl2'
const DEATH_MATCH_ART = 'deathm1'
/** What a network game pastes over the death match's `[ESCAPE] RETRY`
 * (0x484FCC..0x485014). */
const OVERLAY_ART = 'overlay'
/** The pill the wrapper loads (0x482B06..0x482B18). */
const PILL_ARCHIVE = 'Language/Tims/debrief/DBPILL.MTD'
const PILL = 'dbpill'

/** BACKSPACE's DirectInput scan code (input/scanCodes.ts). */
const BACKSPACE_SCAN: ScanCode = 0x0e

/** Where everything stands, the exe's own numbers. */
const LAYOUT = {
  heading: { x: 320, y: 5 },
  skirmish: {
    // The labels, centred on x 171 at y 121..241 (0x4841E4..0x484287).
    labels: { x: 171, rows: [121, 151, 181, 211, 241] },
    // A side's column is centred on 313 + 76·i (0x4842C9..0x48452E).
    column: { x: 313, pitch: 76 },
    // The pill, 61 × 15 at (284 + 76·i, 95) (0x48434C).
    pill: { x: 284, y: 95, width: 61, height: 15 },
    // The box (0x48407E..0x484179).
    box: { x: 186, team: 297, wins: 322, special: 347, pig: 372, award: 397 }
  },
  deathMatch: {
    // A side's row (0x4850D3, 0x485104).
    name: { x: 193 },
    score: { x: 450 },
    rows: { top: 137, pitch: 30 },
    // The box (0x48515C, 0x485184).
    box: { x: 316, team: 322, wins: 352 },
    // `overlay` (0x484FBD..0x484FFA).
    overlay: { x: 457, y: 441 }
  },
  // The painted key bar's two halves, for the mouse: `[SPACE] CONTINUE` on
  // the left, `[ESCAPE] RETRY` on the right (the art).
  bar: { y: 438, height: 28 }
}

const TICK_MS = FRAME_SECONDS * 1000

/** What a spec reads back: the page and what it said. */
export type ResultsDrawn =
  | { page: ResultsPage.Skirmish; table: SkirmishTable }
  | { page: ResultsPage.DeathMatch; deathMatch: DeathMatchPage }

export interface ResultsScreen {
  load(): Promise<void>
  enter(): void
  leave(): void
  /** The page to show next, over these results; `network` after a network
   * battle, whether or not its game is still held (`[0x51ABC8]`). */
  show(page: ResultsPage, results: BattleResults, network: boolean): void
  /** Draw the page now. */
  paint(): void
  /** What the page says, or null before one is shown. */
  drawn(): ResultsDrawn | null
}

/** `+n` and `-n` as 0x480FC0 prints them through `+%d` and `-%d`. */
const plus = (value: number): string => `+${value}`
const minus = (value: number): string => `-${value}`

export function initBattleResults(handlers: { onExit: (exit: PageExit) => void }): ResultsScreen {
  const canvas = byId<HTMLCanvasElement>('results-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let art: SpriteSet | null = null
  let pill: PaintableSprite | null = null
  /** The pill in each nation's colour, made once each. */
  const pills = new Map<number, Sprite>()
  let letters: DebriefLetters | null = null
  let strings: string[] = []
  let loaded = false
  let visible = false
  let drawn: ResultsDrawn | null = null
  let state: PageState = openPage()
  /** Whether the battle was a network game's. */
  let network = false

  const gameText = (index: number): string => strings[index] ?? ''

  /** The page closed: where its key leads. */
  const close = (next: PageState): void => {
    state = next
    if (state.open) return
    visible = false
    handlers.onExit(pageExit(state.key, network))
  }

  // SPACE and ESC by their key codes (0x47ED88): through the controller, so a
  // spec drives them the way a player does.
  controller.bindKeyboard(() => visible, { Space: 'menuSelect', Escape: 'menuEscape' })
  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuSelect') close(keyDown(state, PageKey.Space))
    else if (action === 'menuEscape') close(keyDown(state, PageKey.Escape))
  })
  // BACKSPACE's key-down, as the window's key-up latch lets it through: it
  // stores 8 and the page stays (0x47EDF1..0x47EDFF).
  onCountedKey((code) => {
    if (visible && code === BACKSPACE_SCAN) close(keyDown(state, PageKey.Backspace))
  })
  // The mouse: two boxes over the painted bar's halves, each firing what the
  // key under its word fires.
  trackRows(
    canvas,
    () =>
      visible
        ? [
            { x: 0, y: LAYOUT.bar.y, width: SCREEN.width / 2, height: LAYOUT.bar.height },
            { x: SCREEN.width / 2, y: LAYOUT.bar.y, width: SCREEN.width / 2, height: LAYOUT.bar.height }
          ]
        : [],
    (row) => {
      if (!visible) return
      if (row === 0) close(keyDown(state, PageKey.Space))
      else if (row === 1) close(keyDown(state, PageKey.Escape))
    }
  )

  const pillFor = async (nation: number): Promise<void> => {
    if (!pill || pills.has(nation)) return
    pills.set(nation, await tinted(pill, [...nationColour(nation)]))
  }

  const drawSkirmish = (context: CanvasRenderingContext2D, results: BattleResults, table: SkirmishTable): void => {
    if (!art || !letters) return
    const { big, small } = letters
    const { skirmish } = LAYOUT
    context.drawImage(art.get(network ? NETWORK_SKIRMISH_ART : SKIRMISH_ART).image, 0, 0)
    write(context, big, gameText(BATTLE_RESULTS_TEXT), LAYOUT.heading.x, LAYOUT.heading.y)
    const columnX = (side: number): number => skirmish.column.x + skirmish.column.pitch * side
    if (table.winner !== null) {
      write(context, small, results.sides[table.winner].name, skirmish.box.x, skirmish.box.team)
      write(context, small, gameText(WINS_TEXT), skirmish.box.x, skirmish.box.wins)
    }
    const bonus = table.columns.findIndex((column) => column.bonus > 0)
    if (bonus >= 0) {
      write(context, small, plus(table.columns[bonus].bonus), columnX(bonus), skirmish.labels.rows[2])
    }
    if (table.award) {
      write(context, small, gameText(SPECIAL_AWARD_TEXT), skirmish.box.x, skirmish.box.special)
      write(context, small, table.award.pig, skirmish.box.x, skirmish.box.pig)
      write(context, small, gameText(table.award.award), skirmish.box.x, skirmish.box.award)
      write(context, small, plus(table.award.points), columnX(table.award.side), skirmish.labels.rows[3])
    }
    ROW_TEXTS.forEach((text, row) => {
      write(context, small, gameText(text), skirmish.labels.x, skirmish.labels.rows[row])
    })
    table.columns.forEach((column, side) => {
      const tint = pills.get(results.sides[side].nation)
      if (tint) {
        context.drawImage(
          tint.image,
          skirmish.pill.x + skirmish.column.pitch * side,
          skirmish.pill.y,
          skirmish.pill.width,
          skirmish.pill.height
        )
      }
      write(context, small, plus(column.kills), columnX(side), skirmish.labels.rows[0])
      write(context, small, minus(column.friends), columnX(side), skirmish.labels.rows[1])
      write(context, small, `${column.total}`, columnX(side), skirmish.labels.rows[4])
    })
  }

  const drawDeathMatch = (context: CanvasRenderingContext2D, page: DeathMatchPage): void => {
    if (!art || !letters) return
    const { big, small } = letters
    const { deathMatch } = LAYOUT
    context.drawImage(art.get(DEATH_MATCH_ART).image, 0, 0)
    if (network) context.drawImage(art.get(OVERLAY_ART).image, deathMatch.overlay.x, deathMatch.overlay.y)
    write(context, big, gameText(BATTLE_RESULTS_TEXT), LAYOUT.heading.x, LAYOUT.heading.y)
    page.rows.forEach((row, side) => {
      const y = deathMatch.rows.top + deathMatch.rows.pitch * side
      write(context, small, row.name, deathMatch.name.x, y)
      write(context, small, `${row.score}`, deathMatch.score.x, y)
    })
    if (page.winner !== null) {
      write(context, small, page.rows[page.winner].name, deathMatch.box.x, deathMatch.box.team)
      write(context, small, gameText(WINS_TEXT), deathMatch.box.x, deathMatch.box.wins)
    }
  }

  let results: BattleResults | null = null
  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !drawn || !results) return
    context.imageSmoothingEnabled = false
    if (drawn.page === ResultsPage.Skirmish) drawSkirmish(context, results, drawn.table)
    else drawDeathMatch(context, drawn.deathMatch)
  }

  // Once a frame, while the page is open: the controls poll after the
  // messages (0x485230), then the frame.
  let frame = 0
  let ticked = 0
  const tick = (now: number): void => {
    frame = requestAnimationFrame(tick)
    if (now - ticked < TICK_MS) return
    ticked = now
    if (!visible) return
    const down = keysDown()
    const buttons = readButtons()
    close(pollControls(state, wordHeld(bindings, FIRE_WORD, down, buttons), wordHeld(bindings, ACTION_WORD, down, buttons)))
    if (visible) draw()
  }
  const run = (on: boolean): void => {
    if (on && loaded && frame === 0) {
      ticked = performance.now()
      frame = requestAnimationFrame(tick)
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
        const [sprites, pillSet, pair, text] = await Promise.all([
          loadDebriefSprites([SKIRMISH_ART, NETWORK_SKIRMISH_ART, DEATH_MATCH_ART, OVERLAY_ART]),
          loadTims(PILL_ARCHIVE),
          loadDebriefLetters(),
          window.api.loadGameText('gtext')
        ])
        art = sprites
        pill = pillSet.get(PILL)
        letters = pair
        if (text.ok) strings = text.strings
        else reportFailure("loading the results page's words", text.error)
        if (results) await Promise.all(results.sides.map((side) => pillFor(side.nation)))
      } catch (error) {
        reportFailure('loading the results page', error)
        return
      }
      loaded = true
      draw()
      run(visible)
    },
    enter() {
      visible = true
      draw()
      run(true)
    },
    leave() {
      visible = false
      run(false)
    },
    show(page, shown, afterNetwork) {
      results = shown
      network = afterNetwork
      state = openPage()
      drawn =
        page === ResultsPage.Skirmish
          ? { page, table: skirmishTable(shown, SHIPPED_PATCHES) }
          : { page, deathMatch: deathMatchPage(shown) }
      if (loaded) {
        void Promise.all(shown.sides.map((side) => pillFor(side.nation))).then(draw, (error) =>
          reportFailure("tinting the results page's pills", error)
        )
      }
    },
    paint: draw,
    drawn: () => drawn
  }
}
