// The battle's dashboard, in the game's own brass.
//
// What the original keeps on screen, from play:
//
// - the CLOCK, bottom right;
// - the ANGLE DIAL and the WEAPON SLOT as one widget, top right, always
//   there — the slot empty until a weapon is chosen;
// - the MAP, bottom left — the level from above with a blip on everything
//   worth one, turning under the camera (ui/battleMap.ts);
// - over each pig, its NAME and its health beside a heart, up while the camera
//   stands still (lib/game/platesUp.ts);
// - the power gauge, only when the weapon in hand asks for one.
//
// The pieces come out of `Language/Tims/dashtims.mad` — the clock in four
// tiles with ten digit faces, the dial in `ang1..5` with `angpoint` for the
// needle and the white `wedge` fans for its face — and the heart out of
// `MAPICONS.MTD`, which ships its markers white for the game to paint.
//
// It is drawn into a picture of the battle's own size, the launcher's Display
// Mode, a pixel of the art a pixel of it: no piece grows with the mode, and
// each keeps its place against its own corner, edge or middle (`[exe]` 0x4544E0,
// `library/dashboard-anchors.md`; docs/facts/hud.md). The sights' two black
// bars are the exception: they are as tall as the screen (hud/sights.ts).
//
// Its parts live in `hud/`, sharing one core and one frame (`hud/frame.ts`).

import { DIAL_GREEN, DIAL_RED, newAimDial } from '../../../lib/game/aimDial'
import type { DialFeed } from '../../../lib/game/aimDial'
import type { DisplayMode } from '../../../lib/game/launchSettings'
import type { MapRaster } from '../../../lib/game/mapRaster'
import type { PauseState } from '../../../lib/game/pauseMenu'
import type { Blip, Eye } from '../../../lib/game/scanner'
import type { FloatingNumber, MarkLetters, PigPlate, PlatesFade } from '../contracts/overlay'
import { createBattleMap } from './battleMap'
import { createBriefingBar } from './briefingBar'
import type { BriefingBar } from './briefingBar'
import { BATTLE_STRETCH, loadFont } from './font'
import type { Font } from './font'
import { drawChatLine } from './hud/chatLine'
import { createDashState } from './hud/dash'
import type { DashFrame, HudCore, TeamPaint } from './hud/frame'
import { drawDial } from './hud/dial'
import { drawClock, drawGauge } from './hud/instruments'
import {
  DASHBOARD,
  LAYOUT,
  MARKERS,
  PLATE_FONT,
  POINTER,
  POINTERS,
  TEXT_FONT,
  offerLayout
} from './hud/layout'
import { markLettersOf } from './hud/markLetters'
import { drawNumbers } from './hud/numbers'
import { drawPlates } from './hud/plates'
import { SIGHT_ARCHIVE, SIGHT_MODEL, drawSights, maskTriangles } from './hud/sights'
import type { SightsOverlay } from './hud/sights'
import { drawPregameBand, drawPregameWords, loadCardFonts } from './hud/pregameCard'
import type { PregameShown } from './hud/pregameCard'
import { createPauseMenu } from './pauseMenu'
import { createSkillMenu } from './skillMenu'
import type { SkillMenu } from './skillMenu'
import { loadTims, tinted } from './sprites'
import type { Sprite, SpriteSet } from './sprites'
import { drawTitleCard } from './titleCard'
import { reportFailure } from '../failures/report'

export interface HudState {
  /** Seconds since the last frame — the briefing bar's slide and scroll run
   * on it; nothing else on the dashboard moves by itself. */
  delta: number
  /**
   * The PAUSE MENU's state while it is up, or null (lib/game/pauseMenu.ts).
   * It is drawn last of everything, because it is the one thing on the
   * dashboard that is modal.
   */
  pause: PauseState | null
  /**
   * Whether the game is PAUSED. The dashboard keeps drawing — the frozen
   * world behind it is the point — but everything on it that moves by itself
   * stops, because a briefing bar scrolling over a still battle reads as the
   * game still running.
   */
  paused: boolean
  /** A network battle's chat line as it is printed, or null while none is open
   * (ui/hud/chatLine.ts). */
  chatLine: string | null
  /** The PREGAME CARD while it stands, or null (ui/hud/pregameCard.ts). */
  pregame: PregameShown | null
  /** Seconds left in the turn; the clock shows two digits of it. */
  seconds: number
  /** Every pig with a name plate, projected by the scene, and how the plates
   * stand as a whole (contracts/overlay.ts). */
  pigs: PigPlate[]
  plates: PlatesFade
  /** The damage floating off whatever was just hit, projected by the scene
   * (contracts/overlay.ts). */
  numbers: FloatingNumber[]
  /** Which sights overlay the rifle cam or the barrel cam lays over the
   * screen, or null outside them (ui/hud/sights.ts). */
  sights: SightsOverlay | null
  /** `gtext`, for naming the skill under the menu's cursor. */
  strings: string[]
  /** What the aim dial is told each picture: what is in hand, where the pig
   * sits, its aim, whose side it is (lib/game/aimDial.ts). Whether the skill
   * menu is up is the dashboard's own. */
  dial: Omit<DialFeed, 'menu'>
  /** The skill the acting pig has in hand, whose icon fills the slot beside
   * the dial. Null leaves the slot empty. */
  holding: number | null
  /**
   * The red LENS at the gauge's left end: 1 for the whole disc, null for none.
   * There is no half state (`lensFor` in ui/battle/lines.ts, `library/lens.md`).
   */
  lens: 1 | null
  /** How full the power gauge is, 0..1, or null when nothing is charging —
   * which is when the gauge is not drawn at all (lib/game/gauge.ts). */
  charge: number | null
  /** The level's opening card — "TRAINING MISSION: BOOT CAMP" — while the
   * squad is still in the air, and null once it is down (ui/titleCard.ts). */
  title: string | null
  /** Where the camera stands and which way it looks: the map is centred on
   * it and turns with it. Null before there is a scene to ask. */
  eye: Eye | null
  /** Everything the map shows a marker for, already filtered by whose turn
   * it is — an enemy scout is not on this list (lib/game/scanner.ts). */
  blips: readonly Blip[]
}

export interface Hud {
  /** Decode the dashboard and its font. Safe to call repeatedly. */
  load(): Promise<void>
  /** Draw one frame over the battle. */
  draw(state: HudState): void
  /** Send a line through the briefing bar (ui/briefingBar.ts). */
  say(text: string): void
  /** …or the strength strip, and cut it at a turn's start (ui/briefingBar.ts). */
  strip: BriefingBar['strip']
  cut: BriefingBar['cut']
  /** Hand the map the level's picture, built once when the battle opens
   * (lib/game/mapRaster.ts). Null blanks it. */
  ground(raster: MapRaster | null): Promise<void>
  /** The mark over a projectile in the battle's letters, for the scene to
   * hang in the world (ui/hud/markLetters.ts). */
  markLetters: MarkLetters
  /** The skill menu, which the battle opens and drives (ui/skillMenu.ts). */
  readonly skills: SkillMenu
  /** Whether the bar still has anything to say. */
  speaking(): boolean
  /** The line on show in the bar (ui/briefingBar.ts). */
  barLine: BriefingBar['line']
  /** Wipe it — the battle is no longer the view. */
  clear(): void
  /** Whether the dashboard has finished arriving: the map's entrance is the
   * last of it to play out (ui/battleMap.ts). */
  arrived(): boolean
}

/** A colour word 0xRRGGBB as the three channels `tinted` multiplies by. */
const rgbOf = (word: number): [number, number, number] => [(word >> 16) & 0xff, (word >> 8) & 0xff, word & 0xff]

/** `mode` is the size of the picture the battle is drawn at, the dashboard's as
 * much as the view's under it. */
export function createHud(canvas: HTMLCanvasElement, mode: DisplayMode): Hud {
  canvas.width = mode.width
  canvas.height = mode.height
  offerLayout(() => dash.dial)
  // The bar is its own piece with its own art and its own clock; the
  // dashboard only owns the canvas they share.
  const bar = createBriefingBar()
  // The map keeps its own art, its own entrance and its own easing scale,
  // the same way the bar keeps its clock — the dashboard only owns the
  // canvas they share (ui/battleMap.ts).
  const battleMap = createBattleMap()
  // What the pig is carrying, in the game's own frame. Its art is loaded
  // beside the dashboard's and it draws over everything else.
  const skills = createSkillMenu()
  const pauseMenu = createPauseMenu()
  let art: SpriteSet | null = null
  let font: Font | null = null
  const teamPaint = new Map<string, TeamPaint>()
  const teamLoads = new Set<string>()
  let heart: Sprite | null = null
  const dash = createDashState()
  const core: HudCore = {
    canvas,
    bar,
    battleMap,
    skills,
    pauseMenu,
    teamPaint,
    teamLoads,
    dash
  }

  const repaint = async (): Promise<void> => {
    if (!dash.white) return
    const wanted = JSON.stringify([
      LAYOUT.plate.heart.colour,
      LAYOUT.plate.heart.poisoned,
      LAYOUT.plate.heart.frozen,
      LAYOUT.heal.colour
    ])
    if (wanted === dash.painted) return
    dash.painted = wanted
    // The face's two colours are the exe's, painted once (lib/game/aimDial.ts).
    if (dash.fans.green.length === 0) {
      const { fans } = dash.white
      dash.fans = {
        green: await Promise.all(fans.map((wedge) => tinted(wedge, rgbOf(DIAL_GREEN)))),
        red: await Promise.all(fans.map((wedge) => tinted(wedge, rgbOf(DIAL_RED))))
      }
    }
    heart = await tinted(dash.white.heart, LAYOUT.plate.heart.colour)
    dash.sickHeart = await tinted(dash.white.heart, LAYOUT.plate.heart.poisoned)
    dash.coldHeart = await tinted(dash.white.heart, LAYOUT.plate.heart.frozen)
    // The heal's letters take the same colour its heart does, so nudging one in
    // the console moves both.
    dash.healFont = await loadFont(TEXT_FONT, { colour: LAYOUT.heal.colour })
    dash.healHeart = await tinted(dash.white.heart, LAYOUT.heal.colour)
  }

  /** Whether the battle is the view: while it loads under the briefing nothing
   * is shown, and the map's entrance must not play out unseen. */
  const onScreen = (): boolean => canvas.clientWidth > 0 && canvas.clientHeight > 0

  return {
    async load() {
      if (dash.loaded) return
      try {
        const [dashboard, markers, pointers, big, tallBig, small, outline, sight] = await Promise.all([
          loadTims(DASHBOARD),
          loadTims(MARKERS),
          loadTims(POINTERS),
          loadFont(TEXT_FONT),
          loadFont(TEXT_FONT, { stretch: BATTLE_STRETCH }),
          loadFont(PLATE_FONT, { stretch: BATTLE_STRETCH }),
          loadFont(PLATE_FONT, { colour: [0, 0, 0], stretch: BATTLE_STRETCH }),
          window.api.loadModel(SIGHT_ARCHIVE, SIGHT_MODEL)
        ])
        if (!sight.ok) throw new Error(`the sights mask ${SIGHT_ARCHIVE}: ${sight.error}`)
        // Laid out once at the battle's own size, as the HUD's constructor
        // lays it (ui/hud/sights.ts).
        dash.mask = maskTriangles(sight.model.positions, canvas.width, canvas.height)
        art = dashboard
        font = big
        dash.lineFont = tallBig
        dash.plateFont = small
        dash.plateOutline = outline
        dash.cardFonts = await loadCardFonts()
        dash.digits = art.frames('timer', 0, 9)
        dash.white = {
          fans: [dashboard.get('wedge1'), dashboard.get('wedge2')],
          heart: markers.get('iconhart'),
          pointer: pointers.get(POINTER)
        }
        await repaint()
        await bar.load()
        await battleMap.load()
        await skills.load()
        await pauseMenu.load(dashboard)
        dash.loaded = true
      } catch (error) {
        // A stripped install has no dashboard.
        reportFailure('loading the dashboard', error)
      }
    },

    say: (text) => bar.say(text),
    strip: (source) => bar.strip(source),
    cut: () => bar.cut(),
    ground: (raster) => battleMap.ground(raster),
    markLetters: markLettersOf(dash),
    skills,
    speaking: () => bar.busy(),
    barLine: () => bar.line(),
    arrived: () => battleMap.arrived(),

    clear() {
      bar.clear()
      skills.close()
      // The next battle plays the entrance again, as the original does — the
      // slide belongs to the map going up, not to the app starting.
      battleMap.reset()
      // …and the dial is the next battle's HUD's, built afresh (0x4544E0), but
      // for the needle's angle, a global that outlives it (`[0x51D394]`).
      dash.dial = newAimDial(dash.dial.needle)
      const context = canvas.getContext('2d')
      if (context) context.clearRect(0, 0, canvas.width, canvas.height)
    },

    draw(state) {
      if (!onScreen()) return
      const context = canvas.getContext('2d')
      if (!context) return
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.imageSmoothingEnabled = false

      const { width: viewWidth, height: viewHeight } = canvas
      // WHAT THE PAUSE STOPS, and what it does NOT. The dashboard is still
      // drawn — the point of a pause is to look at the battle — and everything
      // on it that moves because the WORLD moves is handed a delta of zero: the
      // bar stops scrolling. The plates' own fade is the scene's, which the
      // pause's camera goes on stepping (lib/game/platesUp.ts).
      //
      // The MAP is handed the real one: the pause still draws a picture every
      // step, and the scanner's shrink ramps a step a picture, so it plays
      // under the pause menu (`scanner/board.md` § The ease).
      const delta = state.paused ? 0 : state.delta

      // THE PREGAME CARD's band, under all the rest, its words after the map. The
      // card is one arm of a switch on the mode and the pause is another
      // (0x45B959, 0x45BEC5): under the pause menu it is not drawn at all.
      const card = state.paused ? null : state.pregame
      if (card !== null) drawPregameBand(context, viewWidth, viewHeight)

      // The bar runs on its own clock and its own art, so it neither waits
      // for the dashboard to decode nor stops when the dashboard is missing.
      bar.update(delta)
      bar.draw(context, viewWidth)

      if (!art || !font || !heart || dash.fans.green.length === 0) return
      // A console change to a painted colour lands on the next frame.
      void repaint()

      const blit = (sprite: Sprite, x: number, y: number): void => {
        context.drawImage(sprite.image, Math.round(x), Math.round(y))
      }
      const frame: DashFrame = { context, viewWidth, viewHeight, delta, state, art, font, heart, blit }

      drawSights(core, frame)
      if (state.title) drawTitleCard(context, font, state.title, viewWidth)
      drawClock(core, frame)
      drawGauge(core, frame)
      drawDial(core, frame)

      // THE MAP, after the gauge and before anything modal — which is the
      // exe's own order round the HUD frame (0x4578D2 the gauge, 0x4578D9
      // the map). It shrinks while the gauge is up, and `charge` is exactly
      // what the gauge is drawn on: the skill's record says it has a gauge,
      // and the same branch turns both on (0x493CBD / 0x493CC9). It shrinks
      // too while the camera is mode 7, which the PAUSE enters (0x49205F →
      // 0x49FBF0) and the pregame card opens in (0x496C47) — the scene flies it
      // on the same two (three/battle.ts).
      battleMap.draw(context, viewWidth, viewHeight, {
        delta: state.delta,
        eye: state.eye,
        blips: state.blips,
        gauge: state.charge !== null,
        mapView: state.paused || state.pregame !== null
      })

      if (card !== null && dash.cardFonts !== null) {
        drawPregameWords(context, dash.cardFonts, card, state.strings, viewWidth, viewHeight)
      }

      // A network battle's chat line, after the dashboard and before the
      // weapon's icon and the menu's panel (0x44E565, between 0x457840 and
      // 0x4591F0).
      if (state.chatLine !== null && dash.lineFont !== null) drawChatLine(context, dash.lineFont, state.chatLine)

      // The skill menu goes over the brass, since it is a MODE rather than
      // another gauge: while it is up the pig cannot be driven. It is drawn on
      // the pictures the weapon slot's counter says, sliding out after it has
      // shut too (lib/game/menuSlide.ts) — that counter was stepped with the
      // dial above.
      const slid = dash.dial.slot.drawn
      if (slid !== null) skills.draw(context, viewWidth, viewHeight, state.strings, slid)

      drawNumbers(core, frame)

      // THE PLATES ARE A FUNCTION because they can REFUSE to draw, and what
      // follows them must not be refused with them. This used to be a bare
      // `return` in the middle of `draw`, and the pause menu was added after
      // it: ESCAPE froze the game, the menu answered its keys and made its
      // noises, and nothing was ever painted, because the plates being down
      // took the whole rest of the frame with them.
      // Play saw exactly that.
      if (dash.plateFont) drawPlates(core, frame, dash.plateFont, heart)

      // …AND THE PAUSE OVER ALL OF IT. Last, because it is the only modal
      // thing the dashboard carries: the exe draws it over the live frame too
      // and the world behind it is simply not stepping (ui/pauseMenu.ts).
      if (state.pause) pauseMenu.draw(context, viewWidth, viewHeight, state.pause, state.strings)
    }
  }
}
