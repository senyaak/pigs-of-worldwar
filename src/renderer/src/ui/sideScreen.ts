// A MULTI-PLAYER side's PLAYER screen — record 34, kind 5, the campaign's
// squad screen's own kind (ui/playerScreen.ts), shown once for every side in
// play after a level is picked, a computer side's included
// (`frontend/multi-player-setup.md`, `frontend/player-screen.md`).
//
// The draw arm is the campaign's (0x41D285), so the pieces are
// ui/playerDraw.ts's and stand where ui/playerLayout.ts says; what is this
// record's is told apart by the record's own flag in the arm:
//
// - the left column alone, five pigs, on its panel and dial (0x41D8C9);
// - four option plates, RENAME TEAM, CHANGE TEAM, CHANGE RANKS and NEXT PLAYER,
//   which reads START GAME on the last side (0x428F18..0x428F58);
// - each class's badge out of the record's own table, no stripes
//   (lib/game/sideRows.ts);
// - the lit pig's two arrows, `arws1` and `arws2` on script 1006, either side
//   of its badge (0x427F0E..0x427F4D, 0x41EDCA..0x41EE24);
// - the board: the lit pig's name, its class and its two counts, nothing with
//   an action lit (0x428916..0x428A8B).
//
// **The light.** It comes up on NEXT PLAYER (0x42D21E). Up and down walk the
// actions or the pigs and never cross from one to the other; CHANGE RANKS
// puts it on the first pig, LEFT and RIGHT step the lit pig's class, and BACK
// on a pig takes it to NEXT PLAYER (lib/game/sideRows.ts, 0x42ACE0, 0x42DA14).
// Every move is the kind's selection arm and its click (0x427E95).
//
// **After the campaign's stop** it is up with no side in play, on the campaign's
// own army (lib/game/campaignStop.ts): a slot whose pig was lost is empty, the
// board prints the pigs' own counts, the arrows never come up (0x427F0E..
// 0x427F1D) and NEXT PLAYER reads START GAME.
//
// **Between sides** the whole screen leaves and comes in again on the next
// one, its steam pair each way (`frontend/record-standing.md` § The record
// that leaves to come back).
//
// Keyboard and pad only, as the exe is (docs/roadmap.md).

import { loadFrontend, SCREEN, feText } from './barScreen'
import { byId } from './dom'
import type { Font } from './font'
import { drive } from './drive'
import { BLINK_1006, LAMP_BLINK, widget } from './frames'
import { controller } from '../input/controller'
import { MENU_BINDINGS } from '../input/actions'
import { loadSprites } from './sprites'
import type { SpriteSet } from './sprites'
import { SILENT } from '../audio/bank'
import type { Bank } from '../audio/bank'
import { SIDE_PIG_MENU, initPigMenu } from './pigMenu'
import { reportFailure } from '../failures/report'
import { walkRecord } from './settled'
import { drawParticles, loadParticles, spawnSteam, tickParticles } from './particles/list'
import { FrontendKind } from './particles/kinds'
import { SQUAD_STEAM } from './particles/steam'
import { sidePigRows } from './playerBoard'
import {
  DIM_TICKS,
  PLAYER_ART,
  countPieces,
  drawActions,
  drawBoard,
  drawBoardLine,
  drawDials,
  drawDim,
  drawEmptySlot,
  drawPanels,
  drawPig,
  drawTeamName
} from './playerDraw'
import type { PlayerStage } from './playerDraw'
import { playerLayout } from './playerLayout'
import type { PlayerLayout } from './playerLayout'
import { TitledKind } from './titleBox'
import { titleFont } from './titlePrinter'
import type { OverlayView } from './playerScreen'
import { FRAME_SECONDS } from '../../../lib/game/ballistics'
import type { Game } from '../../../lib/game/game'
import type { PigSlot, SetUpSide, SideNumber } from '../../../lib/game/multiPlayerSetup'
import { FIELDED } from '../../../lib/game/roster'
import {
  FIRST_PIG,
  SIDE_BADGES,
  SideAction,
  actionTexts,
  breathes,
  pigOf,
  sideBadge,
  sideClassText,
  stepSideRow
} from '../../../lib/game/sideRows'
import type { SideRow } from '../../../lib/game/sideRows'

const ART = [...PLAYER_ART, ...SIDE_BADGES.filter((name) => !PLAYER_ART.includes(name)), 'arws1', 'arws2']

/** The option plates' tops: the tail's `2·(H[n] − 6 + 33) − 91` 120 higher on
 * this record, 97, 153, 209 and 371 (0x41DA4D; `frontend/player-screen.md`
 * § Record 34's plates). */
const PLATES = [97, 153, 209, 371]

/** The kind's entrance, the campaign's squad's own. */
const ENTERS_FROM = -700

/** The selection arm's click, entry 10 at 20, on every move of the light
 * (0x427E95..0x427E9D). */
const MOVE = { name: 'CLICK2', gain: 0.2 }
/** The step's own sound, entry 0 at 50 (0x42B6E5..0x42B6EB): CHANGE TEAM and a
 * class stepped. */
const STEP = { name: 'INDU006', gain: 0.5 }
/** Every pig click, entry 12 at 100 (0x42BC83). */
const PIG_CLICK = { name: 'INDU037', gain: 1 }

/** Where the arrows stand at rest: x 148, y `74·row + 116` (0x41EDFC..0x41EE1C),
 * and the frame of script 1006 each wears. */
const ARROWS = { x: 148, pitch: 74, top: 116, frames: ['', 'arws1', 'arws2'] }

/** The swap-armed portrait's swell (`breathes`), the campaign's numbers
 * (ui/playerScreen.ts). */
const PULSE_STEP = (100 / 4096) * Math.PI * 2
const PULSE_DEPTH = 0.12

const TICK_MS = FRAME_SECONDS * 1000
const MOST_TICKS = 4

export interface SideScreen {
  load(): Promise<void>
  leave(): void
  enter(): void
  /** The sides as they stand, the one this screen is for and how many are in
   * play, none after the campaign's stop. Called before the screen is entered,
   * and again after every change. */
  show(sides: readonly SetUpSide[], at: SideNumber, inPlay: Game['playerCount']): void
  /** The next `enter` is an overlay closing: the light stays where it was, as
   * the exe's closing never runs the record's enter arm (0x42DC47..0x42DC4C). */
  returning(): void
  /** The lit row: 0..3 an action, 4..8 the pigs of slots 0..4. */
  selected(): number
  /** The actions' words, then the pigs' names. */
  labels(): string[]
  /** The pigs' classes on their rows. */
  values(): (string | null)[]
  flipping(): boolean
  /** What the board is saying, line by line. */
  board(): string[]
  /** The side this screen is for. */
  side(): SideNumber
  /** Whether the lit pig's arrows are drawn this frame. */
  arrows(): boolean
  /** The pig menu riding over the side (ui/pigMenu.ts). */
  menu: OverlayView
  layout: PlayerLayout
}

export function initSideScreen(handlers: {
  /** RENAME TEAM: the team-name entry over the screen. */
  renameTeam: () => void
  /** CHANGE TEAM. */
  changeTeam: () => void
  /** LEFT (−1) or RIGHT (+1) on the pig of `slot`. */
  stepRank: (slot: PigSlot, by: 1 | -1) => void
  /** RENAME on the pig menu: the pig-name entry. */
  renamePig: (slot: PigSlot) => void
  /** SWAP POSITION's second pick. */
  swap: (a: PigSlot, b: PigSlot) => void
  /** NEXT PLAYER, or START GAME, once the screen has left. */
  onNext: () => void
  /** BACK on an action, once the screen has left. */
  onBack: () => void
  /** ESC: the main menu (0x47ED5F). */
  onEscape: () => void
  /** Whether another record left for this one: the arrival's steam. */
  afterRecord: () => boolean
}): SideScreen {
  const canvas = byId<HTMLCanvasElement>('sides-screen')
  const layout = playerLayout(PLATES)
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height

  let bank: Bank = SILENT
  let art: SpriteSet | null = null
  let lit: Font | null = null
  let plain: Font | null = null
  let titled: Font | null = null
  let loaded = false
  let visible = false

  let sides: readonly SetUpSide[] = []
  let at: SideNumber = 0
  let inPlay: Game['playerCount'] = 0
  let selection: SideRow = SideAction.NextPlayer
  /** The left column's dial stays on the pig last lit. */
  let dialRow: PigSlot = 0
  let armed: PigSlot | null = null
  let keep = false
  let pulse = 0
  let dim = 0
  let leaving: (() => void) | null = null

  const driveOn = drive(ENTERS_FROM)
  const lamps = PLATES.map(() => widget(0))
  /** Widget 32, the arrows' blink. */
  const arrows = widget(0)

  const side = (): SetUpSide | null => (at < sides.length ? sides[at] : null)
  /** Its number not below the count (0x428F18..0x428F58). */
  const lastSide = (): boolean => at + 1 >= inPlay
  const labelsOf = (): string[] => actionTexts(lastSide()).map((id) => feText(id))
  const pigs = (): SetUpSide['pigs'] => {
    const one = side()
    return one === null ? [] : one.pigs.slice(0, FIELDED)
  }

  const steamPair = (): void => {
    for (const spawn of SQUAD_STEAM) spawnSteam(spawn)
  }

  /** The selection arm: the click, the dial, the arrows (0x427E8E..0x427FD2). */
  const light = (row: SideRow): void => {
    if (row === selection) return
    selection = row
    bank.play(MOVE.name, { gain: MOVE.gain })
    const pig = pigOf(row)
    if (pig === null) {
      arrows.goTo(0)
      return
    }
    dialRow = pig
    // Over one side, or a network game's own (0x427F0E..0x427F1D).
    if (inPlay > 0) arrows.play(BLINK_1006)
  }

  const menu = initPigMenu(SIDE_PIG_MENU, {
    onSwap: (slot) => {
      armed = slot
    },
    onRename: (slot) => {
      steamPair()
      handlers.renamePig(slot)
    },
    promotion: null
  })

  const depart = (go: () => void): void => {
    leaving = go
    driveOn.leave()
    steamPair()
  }

  const choose = (): boolean => {
    if (driveOn.phase() !== 'here') return false
    const pig = pigOf(selection)
    if (pig !== null) {
      bank.play(PIG_CLICK.name, { gain: PIG_CLICK.gain })
      // An empty slot takes the click and nothing else (0x42BCA0..0x42BCA6,
      // 0x42BCF5..0x42BCFF).
      if (!pigs()[pig].here) return true
      if (armed !== null) {
        handlers.swap(armed, pig)
        armed = null
        return true
      }
      menu.open(pig, pigs()[pig].rank)
      return true
    }
    if (selection === SideAction.RenameTeam) handlers.renameTeam()
    else if (selection === SideAction.ChangeTeam) {
      bank.play(STEP.name, { gain: STEP.gain })
      handlers.changeTeam()
    } else if (selection === SideAction.ChangeRanks) light(FIRST_PIG)
    else depart(handlers.onNext)
    return true
  }

  const sideways = (by: 1 | -1): void => {
    const pig = pigOf(selection)
    if (pig === null) return
    bank.play(STEP.name, { gain: STEP.gain })
    handlers.stepRank(pig, by)
  }

  const back = (): void => {
    if (driveOn.phase() !== 'here') return
    if (armed !== null) {
      armed = null
      return
    }
    if (pigOf(selection) !== null) {
      light(SideAction.NextPlayer)
      return
    }
    depart(handlers.onBack)
  }

  controller.onAction((action) => {
    if (!visible) return
    if (menu.state() !== 'closed') return menu.handle(action)
    if (leaving !== null) return
    if (action === 'menuUp') light(stepSideRow(selection, -1))
    else if (action === 'menuDown') light(stepSideRow(selection, 1))
    else if (action === 'menuLeft') sideways(-1)
    else if (action === 'menuRight') sideways(1)
    else if (action === 'menuSelect') return choose()
    else if (action === 'menuBack') back()
    else if (action === 'menuEscape') {
      steamPair()
      queueMicrotask(handlers.onEscape)
    }
  })
  controller.bindKeyboard(() => visible, MENU_BINDINGS)

  /** The board's lines: the lit pig's, or none with an action lit. */
  const boardText = (): string[] => {
    const pig = pigOf(selection)
    if (pig === null) return []
    const one = pigs()[pig]
    // Nothing for an empty slot (0x428968..0x42896E).
    if (!one.here) return []
    return [one.name, feText(sideClassText(one.rank)), `${one.missions} ${one.score}`]
  }

  const draw = (): void => {
    const context = canvas.getContext('2d')
    const one = side()
    if (!context || !art || !lit || !plain || !titled || one === null) return
    const stage: PlayerStage = { context, sprites: art, light: lit, dark: plain, titled, layout, offset: driveOn.offset() }
    drawBoard(stage)
    const pig = pigOf(selection)
    if (pig !== null && pigs()[pig].here) {
      const shown = pigs()[pig]
      const rows = sidePigRows()
      drawBoardLine(stage, rows.name, [{ text: shown.name }])
      drawBoardLine(stage, rows.rank, [{ text: feText(sideClassText(shown.rank)) }])
      drawBoardLine(stage, rows.counts, countPieces(layout, shown.missions, shown.score))
    }
    drawPanels(stage, 1)
    pigs().forEach((shown, slot) => {
      if (!shown.here) {
        drawEmptySlot(stage, slot)
        return
      }
      drawPig(stage, slot, {
        name: shown.name,
        face: shown.face,
        badge: sideBadge(shown.rank),
        stripes: null,
        lit: slot === pig,
        swell: breathes(slot, armed) ? 1 + PULSE_DEPTH * Math.cos(pulse) : 1
      })
    })
    // The second pass: the lit pig's arrows (0x41EDD2..0x41EE24).
    const arrow = ARROWS.frames[arrows.frame()]
    if (pig !== null && arrow !== undefined && arrow !== '') {
      context.drawImage(art.get(arrow).image, ARROWS.x, ARROWS.pitch * dialRow + ARROWS.top + stage.offset)
    }
    drawDials(stage, [dialRow])
    drawActions(
      stage,
      labelsOf().map((label, row) => ({ label, lit: row === selection, lamp: lamps[row].frame() }))
    )
    drawTeamName(stage, one.name)
    drawDim(stage, dim)
    menu.draw(context, art, plain)
    drawParticles(context)
  }

  const advance = (): void => {
    driveOn.tick()
    pulse += PULSE_STEP
    lamps.forEach((lamp, row) => {
      if (row === selection) {
        // Lit in the middle of its dimming, it blinks at once (0x41F837).
        if (!lamp.scripted()) lamp.play(LAMP_BLINK)
      } else if (lamp.frame() !== 0) lamp.goTo(0)
      lamp.tick()
    })
    arrows.tick()
    menu.tick()
    // The lamps and the arrows are the light's, which input asks for.
    walkRecord(driveOn.phase() === 'leaving' || driveOn.phase() === 'gone' || menu.state() === 'leaving')
    tickParticles({
      kind: menu.state() !== 'closed' ? FrontendKind.PigMenu : FrontendKind.Player,
      teams: inPlay
    })
    dim = Math.max(0, Math.min(DIM_TICKS, dim + (menu.state() !== 'closed' ? 1 : -1)))
    if (driveOn.phase() === 'gone' && leaving !== null) {
      const go = leaving
      leaving = null
      queueMicrotask(go)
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
    for (let i = 0; i < due; i++) advance()
    draw()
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
        lit = shared.lit
        plain = shared.plain
        titled = titleFont(TitledKind.Player, shared)
        art = sprites
      } catch (error) {
        reportFailure("loading a MULTI-PLAYER side's PLAYER screen", error)
        return
      }
      loaded = true
      void loadParticles(bank)
      menu.use(bank)
      run(visible)
    },
    leave() {
      visible = false
      run(false)
    },
    enter() {
      visible = true
      driveOn.restart()
      leaving = null
      dim = 0
      menu.reset()
      if (!keep) {
        // The record's enter arm: the light on NEXT PLAYER (0x42D21E), the
        // swap disarmed, the arrows put away.
        selection = SideAction.NextPlayer
        dialRow = 0
        armed = null
        pulse = 0
        arrows.set(0)
        for (const lamp of lamps) lamp.set(0)
      }
      keep = false
      if (handlers.afterRecord()) steamPair()
      draw()
      run(true)
    },
    show(now, side_, count) {
      sides = now
      at = side_
      inPlay = count
    },
    returning() {
      keep = true
    },
    selected: () => selection,
    labels: () => [...labelsOf(), ...pigs().map((pig) => (pig.here ? pig.name : ''))],
    values: () => [...labelsOf().map(() => null), ...pigs().map((pig) => feText(sideClassText(pig.rank)))],
    flipping: () => driveOn.phase() !== 'here',
    board: boardText,
    side: () => at,
    arrows: () => pigOf(selection) !== null && arrows.frame() !== 0,
    menu: {
      selected: () => menu.selected(),
      labels: () => menu.labels(),
      values: () => menu.values(),
      flipping: () => menu.flipping(),
      open: () => menu.state() !== 'closed'
    },
    layout
  }
}
