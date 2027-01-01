// THE BRIEFING — the mission's page, and it IS the loading screen.
//
// The original never shows a briefing you can read at leisure and then a
// loader: `briefing\level<position>.bmp` goes up, the level loads UNDER it
// with a 17-step loadbar at (152, 451), and when the load is done the HOLD
// shows the page alone with gtext 257 "PRESS ANY KEY" standing just above
// where the bar was, until a key starts the mission (0x45C3D0 / 0x45D2E0,
// `pigmap/notes.md` in the disasm repo). The mission
// text is BAKED into the localized BMP — nothing writes it at runtime.
//
// Position 0 is the training ground's own page, `level0.bmp`, with no map
// chain in front of it. Position 1 alone pastes the ENEMY's portrait —
// `level1n<nation>.bmp`, colour-keyed — into the page at (342, 190).
//
// A battle of MORE THAN ONE SIDE — MULTI-PLAYER's, GENERATE's, the network's
// — loads under the multi-player picture `loadmult.bmp` instead, with the
// same bar, and starts the moment the load is in: no PRESS ANY KEY
// (`pigmap/loading-page.md`, 0x47E0EE, 0x47E981, 0x47E2BC;
// lib/game/loadPage.ts).
//
// The bar steps once per stage of the level load and on nothing else — no
// clock: each of the exe's 17 progress stages calls 0x45CF90, which counts the
// step up, caps it at 17 and draws the page again (`pigmap/loading-page.md`).
// Our load reports its own 17 stages (ui/battle/open.ts) through the `stage`
// it is handed here.

import { byId } from './dom'
import { SCREEN, loadFrontend } from './barScreen'
import type { Font } from './font'
import { controller } from '../input/controller'
import { trackRows } from './mouseRows'
import { anyKey } from '../input/bindings'
import { loadLanguageSprites } from './sprites'
import type { Sprite } from './sprites'
import { nationArt } from '../../../lib/game/pigmap'
import {
  HOLD_TEXT_Y,
  LOAD_BAR,
  MULTI_PLAYER_PAGE,
  barFill,
  holdsForKey,
  pageArt,
  stepLoad
} from '../../../lib/game/loadPage'
import { reportFailure } from '../failures/report'

const BAR = LOAD_BAR

/** gtext 257, PRESS ANY KEY: the hold's one line (0x45D2E0). */
const PRESS_TEXT = 257

/** The enemy portrait's paste point on the level-1 page (0x45C530). */
const PORTRAIT = { x: 342, y: 190 }

export interface Briefing {
  load(): Promise<void>
  enter(): void
  leave(): void
  /**
   * Show the page for a battle of `sides` sides and start the level `load`
   * under it, handing it the `stage` each of its stages calls to step the bar;
   * it resolves whether the battle opened. One side is the campaign's: the
   * page for `position` (0 = the training ground), and once the load is in,
   * PRESS ANY KEY — a key already pressed counts, so a player who mashes is
   * not asked twice. `enemy` is the nation faced, pasted in on position 1
   * alone. More sides is the multi-player picture, which neither reads, and
   * the battle starts as soon as the load is in.
   */
  show(sides: number, position: number, enemy: number | null, load: (stage: () => void) => Promise<boolean>): void
  /** The page drawn once more as it stands now, its art in: what a load that
   * draws the page at each stage waits for (ui/stoppedLoad.ts). */
  painted(): Promise<void>
  /** The load is in and a key would start the mission — what a spec polls. */
  ready(): boolean
  /** What the canvas was last given since `show`: the page's name, the
   * widest bar fill blitted, in the page's 640 — the paint check's count —
   * the load stages counted, the fill on the latest frame and where PRESS
   * ANY KEY stands. */
  drawn(): Drawn
  layout: Record<string, never>
}

/** What `draw` laid on the canvas since the page went up. */
export interface Drawn {
  page: string | null
  fill: number
  steps: number
  /** The bar fill blitted on the latest frame: 0 on the hold. */
  barNow: number
  /** Where PRESS ANY KEY was last drawn, null before the hold. */
  pressY: number | null
}

export function initBriefing(handlers: {
  /** A key on the loaded page: the mission starts. */
  onGo: () => void
  /** The load came back false — there is nothing to start. */
  onFailed: () => void
}): Briefing {
  const canvas = byId<HTMLCanvasElement>('briefing-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let font: Font | null = null
  let press = 'PRESS ANY KEY'
  let fontLoaded = false
  let visible = false

  let page: Sprite | null = null
  let pageName: string | null = null
  let bar: Sprite | null = null
  /** Whether the loaded page waits for a key: a battle of one side's only. */
  let holds = true
  const laid: Drawn = { page: null, fill: 0, steps: 0, barNow: 0, pressY: null }
  /** The load's stages done, `[g+0x444]`: the bar's step. */
  let steps = 0
  let loadedOk: boolean | null = null
  let keyed = false
  let started = false
  /** Whether the page's art is in, or failed to come. */
  let artIn = false
  /** Who waits for the page to be drawn (`painted`). */
  let waiting: (() => void)[] = []

  const ready = (): boolean => loadedOk === true

  const go = (): void => {
    if (started) return
    started = true
    handlers.onGo()
  }

  controller.onAction(() => {
    if (!visible) return
    // ANY key — the exe's 0x480870 — and one pressed EARLY is remembered.
    keyed = true
    if (ready()) go()
  })
  controller.bindKeyboard(() => visible, anyKey)
  // A click is the any-key too, early press remembered the same way (play's
  // rule: the mouse drives every screen — ui/mouseRows.ts).
  trackRows(
    canvas,
    () => (visible ? [{ x: 0, y: 0, width: SCREEN.width, height: SCREEN.height }] : []),
    (row) => {
      if (row !== 0 || !visible) return
      keyed = true
      if (ready()) go()
    }
  )

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context) return
    context.fillStyle = '#000'
    context.fillRect(0, 0, canvas.width, canvas.height)
    if (page) {
      context.drawImage(page.image, 0, 0, canvas.width, canvas.height)
      laid.page = pageName
    }

    // The bar stands at the load's stages done, of 17. The exe blits the bar
    // art's top 15 rows, as wide as the fill, onto a rectangle that wide and
    // 16 high (lib/game/loadPage.ts). It is GONE the moment the load is in:
    // the hold blits the page alone over the whole screen, every frame
    // (0x45D488; the 330-wide bar it builds at 0x45D3A9..0x45D426 is never
    // drawn).
    const fill = barFill(ready() ? 0 : steps)
    laid.barNow = bar ? fill : 0
    if (bar && fill > 0) {
      context.drawImage(bar.image, 0, 0, fill, BAR.sourceHeight, BAR.x, BAR.y, fill, BAR.height)
      laid.fill = Math.max(laid.fill, fill)
    }

    // PRESS ANY KEY, centred and standing still two pixels above the bar's
    // top (HOLD_TEXT_Y; 0x45D469, before the hold's loop).
    if (holds && ready() && font) {
      font.draw(context, press, Math.round((canvas.width - font.measure(press)) / 2), HOLD_TEXT_Y)
      laid.pressY = HOLD_TEXT_Y
    }
  }

  let frame = 0
  const paint = (): void => {
    frame = requestAnimationFrame(paint)
    draw()
    if (!artIn) return
    const drawnFor = waiting
    waiting = []
    for (const go of drawnFor) go()
  }
  const run = (on: boolean): void => {
    if (on && frame === 0) frame = requestAnimationFrame(paint)
    if (!on && frame !== 0) {
      cancelAnimationFrame(frame)
      frame = 0
    }
  }

  return {
    async load() {
      if (fontLoaded) return
      try {
        const [shared, strings] = await Promise.all([
          loadFrontend(),
          window.api.loadGameText('gtext')
        ])
        font = shared.lit
        if (strings.ok) press = strings.strings[PRESS_TEXT] || press
        else reportFailure("loading the briefing's words", strings.error)
      } catch (error) {
        reportFailure('loading the briefing', error)
        return
      }
      fontLoaded = true
    },
    enter() {
      visible = true
      run(true)
    },
    leave() {
      visible = false
      run(false)
    },
    show(sides, position, enemy, load) {
      page = null
      bar = null
      steps = 0
      loadedOk = null
      keyed = false
      started = false
      artIn = false
      waiting = []
      holds = holdsForKey(sides)
      laid.page = null
      laid.fill = 0
      laid.steps = 0
      laid.barNow = 0
      laid.pressY = null
      void this.load()
      const name = pageArt(sides, position)
      pageName = name
      const mission = name !== MULTI_PLAYER_PAGE
      const overlay = mission && position === 1 && enemy !== null ? `level1n${nationArt(enemy)}` : null
      void loadPageArt(name, overlay)
        .then((art) => {
          bar = art.bar
          const sheet = art.page
          if (art.overlay === null) {
            page = sheet
            return
          }
          const portrait = art.overlay
          // Position 1 pastes the enemy's portrait into the page — the exe's
          // colour-keyed blit at (342, 190).
          const composed = new OffscreenCanvas(sheet.width, sheet.height)
          const context = composed.getContext('2d')
          if (!context) {
            page = sheet
            return
          }
          context.drawImage(sheet.image, 0, 0)
          context.drawImage(portrait.image, PORTRAIT.x, PORTRAIT.y)
          void createImageBitmap(composed).then((image) => {
            page = { ...sheet, image }
          })
        })
        .catch((error) => reportFailure('composing the briefing page', error))
        .then(() => {
          artIn = true
        })
      // The load starts under the page, stepping the bar a stage at a time.
      const loading = load(() => {
        steps = stepLoad(steps)
        laid.steps = steps
      })
      void loading.then((ok) => {
        loadedOk = ok
        if (!ok) {
          started = true
          handlers.onFailed()
          return
        }
        // A page that holds waits for a key, one pressed early included; one
        // that does not hands over at once (0x47E2BC).
        if (keyed || !holds) go()
      })
    },
    painted: () => new Promise((resolve) => waiting.push(resolve)),
    ready,
    drawn: () => ({ ...laid }),
    layout: {}
  }
}

/** The page's art: the page itself, the bar, and position 1's portrait. */
interface PageArt {
  page: Sprite
  bar: Sprite
  overlay: Sprite | null
}

/**
 * Load the page `name` with the bar, and `overlay` colour-keyed when there is
 * one. The mission pages lie in `Language/Tims/Briefing` beside the bar;
 * `loadmult.bmp` lies loose in `Language/Tims` (0x4CFB68).
 */
async function loadPageArt(name: string, overlay: string | null): Promise<PageArt> {
  if (name === MULTI_PLAYER_PAGE) {
    const [loose, briefing] = await Promise.all([
      loadLanguageSprites('', [name]),
      loadLanguageSprites('Briefing', ['loadbar'])
    ])
    return { page: loose.get(name), bar: briefing.get('loadbar'), overlay: null }
  }
  const names = overlay === null ? [name, 'loadbar'] : [name, 'loadbar', overlay]
  const art = await loadLanguageSprites('Briefing', names, overlay === null ? [] : [overlay])
  return { page: art.get(name), bar: art.get('loadbar'), overlay: overlay === null ? null : art.get(overlay) }
}
