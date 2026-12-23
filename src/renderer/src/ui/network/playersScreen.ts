// NETWORK: PLAYERS, record 49: the four-slot board, the players' names, the
// typed line, and the host's TAB (`frontend/network-lobby.md`, in the disasm
// repo; the session is ./session.ts).
//
// - The board, the arm 0x41E365: `netcha2` under everything at (−2, 0); for
//   each of the four slots its lamp, `light1` out and `light3` lit, 38 tall,
//   once straight at (a, b) and once mirrored at (c, d); for a slot a player
//   holds, a 22 × 17 tab stretched from the two columns of `nations` at
//   9·nation + 2, at (c + 10, d + 15).
// - The rows, kind 22's four boxes (0x4C1EE8): each player's name, cut at 16;
//   the lit row light, the rest plain (0x4296C8..0x4296F4). The keys never
//   move the light here (0x47EC1B..0x47EC22), so it stays on the first slot
//   until the PAD moves it.
// - The chat box (0x42E9D0) at (179, 192), 682 wide, left-aligned: the log's
//   lines, the line typed as `> ` and the text in capitals, a `<` on 10 passes
//   of every 21, and on the host PRESS TAB TO START (fetext 463) under it
//   (lib/game/network/chatLog.ts). A typed line too long for the box goes on
//   the next one (ui/textFlow.ts).
// - The keys (0x47EE9F..0x47EF37): a letter, a space, `, . ? '`, BACKSPACE,
//   ENTER or ESC go to the line (0x42ECF0), and ENTER sends it; TAB on the
//   host starts; anything else, the arrows and digits included, does nothing.
// - The pad has no such lock (0x418394; `frontend/pad-menu-poll.md` § The pad
//   past the two network locks), the exe's own defect: UP and DOWN walk the
//   light over the names, BACK goes back whatever is typed, SELECT makes the
//   game's one-second pass at once and chooses nothing (0x42E7F9..0x42E804),
//   and LEFT and RIGHT do nothing.
//
// What is not built here: record 49's arrival motion (its update, unread),
// named in senyaak/pigs-of-worldwar#701's PR.

import { byId } from '../dom'
import { SCREEN, feText, loadFrontend } from '../barScreen'
import type { Font } from '../font'
import { loadSprites } from '../sprites'
import type { SpriteSet } from '../sprites'
import { ItemKind, itemBoxes } from '../itemBox'
import { TitledKind, titleBox } from '../titleBox'
import { titleFont } from '../titlePrinter'
import { foldBox } from '../frontendBox'
import { FRONTEND_PITCH, flowText } from '../textFlow'
import { typedChar } from './typing'
import { controller } from '../../input/controller'
import { reportFailure } from '../../failures/report'
import { FRAME_SECONDS } from '../../../../lib/game/ballistics'
import { shownName, stepRow } from '../../../../lib/game/network/lobby'
import type { Lamps } from '../../../../lib/game/network/lobby'
import { chatText } from '../../../../lib/game/network/chatLog'
import type { ChatLog } from '../../../../lib/game/network/chatLog'
import { LineTyped, chatTakes, typeLine } from '../../../../lib/game/network/line'
import type { NetPlayer } from '../../../../lib/game/network/wire'
import type { SetUpSide } from '../../../../lib/game/multiPlayerSetup'

const ART = ['netcha2', 'light1', 'light3', 'nations']
/** NETWORK: PLAYERS, fetext 159, and PRESS TAB TO START, 463. */
const TITLE = 159
const PRESS_TAB = 463
/** Where the board stands, editable from the console like every screen's:
 * `netcha2`'s corner (0x41E365) and the four slots' numbers (a, b, c, d),
 * 0x41E37E..0x41E40B. */
export interface PlayersLayout {
  board: { x: number; y: number }
  slots: [number, number, number, number][]
}
const playersLayout = (): PlayersLayout => ({
  board: { x: -2, y: 0 },
  slots: [
    [272, 363, 40, 363],
    [272, 401, 40, 401],
    [601, 363, 371, 363],
    [601, 401, 371, 401]
  ]
})
/** A lamp's height, and a tab's size (0x41E4DE, 0x41E476..0x41E47C). */
const LAMP_HEIGHT = 38
const TAB = { width: 22, height: 17, columns: 2 }
/** The chat box, (179, 192) in the frontend's own units (0x42E9E8..0x42E9FC). */
const CHAT = foldBox({ x: 179, y: 192, width: 682 }, 0, { x: 0, y: 0 })
/** The `<` shows on 10 passes of every 21, a counter running −10..10
 * (0x42EA7E..0x42EA9E, 0x42EACE..0x42EAD7). */
const BLINK = { from: -10, to: 10 }
const TICK_MS = FRAME_SECONDS * 1000

export interface PlayersScreen {
  load(): Promise<void>
  enter(): void
  leave(): void
  selected(): number
  labels(): string[]
  values(): (string | null)[]
  flipping(): boolean
  layout: PlayersLayout
  type(char: string): void
  /** The line being typed. */
  line(): string
}

export function initPlayersScreen(handlers: {
  players: () => NetPlayer[]
  lamps: () => Lamps
  /** This machine's own army, which its own slot shows. */
  ownSide: () => SetUpSide | null
  ownSlot: () => number
  hosting: () => boolean
  /** The chat's log. */
  log: () => ChatLog
  /** ENTER on a line that holds something. */
  onSend: (text: string) => void
  /** TAB on the host. */
  onTab: () => void
  /** The pad's SELECT: the game's pass is due now. */
  onSelect: () => void
  /** ESC, or BACKSPACE on an empty line: back to the PLAYER screen. */
  onBack: () => void
}): PlayersScreen {
  const canvas = byId<HTMLCanvasElement>('netplayers-screen')
  canvas.width = SCREEN.width
  canvas.height = SCREEN.height
  let art: SpriteSet | null = null
  let fonts: { lit: Font; plain: Font; titled: Font } | null = null
  let loaded = false
  let visible = false
  let line = ''
  let lit = 0
  let blink = BLINK.from
  const layout = playersLayout()
  const boxes = itemBoxes(ItemKind.Lobby)
  const titleAt = titleBox(TitledKind.Lobby)

  const names = (): string[] => handlers.players().map((player) => shownName(player.name))

  const typed = (char: string): void => {
    if (char === '\t') {
      if (handlers.hosting()) handlers.onTab()
      return
    }
    if (!chatTakes(char)) return
    const next = typeLine(line, char)
    if (next.typed === LineTyped.Sent) handlers.onSend(line)
    line = next.line
    if (next.typed === LineTyped.Back) handlers.onBack()
  }

  // The pad's, and no key's: see below.
  controller.onAction((action) => {
    if (!visible) return
    if (action === 'menuUp') lit = stepRow(lit, -1, names().length)
    else if (action === 'menuDown') lit = stepRow(lit, 1, names().length)
    else if (action === 'menuSelect') handlers.onSelect()
    else if (action === 'menuBack') handlers.onBack()
  })

  // The window's key-down returns before its key table here (0x47EC1B): only
  // characters act, so no menu binding is made at all.
  window.addEventListener('keydown', (event) => {
    if (!visible) return
    const char = typedChar(event)
    if (char === null) return
    event.preventDefault()
    typed(char)
  })

  const nationOf = (slot: number, player: NetPlayer): number | null => {
    const side = slot === handlers.ownSlot() ? handlers.ownSide() : player.side
    return side === null ? null : side.nation
  }

  const draw = (): void => {
    const context = canvas.getContext('2d')
    if (!context || !art || !fonts) return
    const { lit: light, plain, titled } = fonts
    context.drawImage(art.get('netcha2').image, layout.board.x, layout.board.y)
    const lamps = handlers.lamps()
    const players = handlers.players()
    const sprites = art
    const nations = sprites.get('nations')
    layout.slots.forEach(([a, b, c, d], slot) => {
      const player = players[slot]
      const nation = player === undefined ? null : nationOf(slot, player)
      if (nation !== null) {
        context.drawImage(nations.image, 9 * nation + 2, 0, TAB.columns, nations.height, c + 10, d + 15, TAB.width, TAB.height)
      }
      const lamp = sprites.get(lamps[slot] ? 'light3' : 'light1')
      context.drawImage(lamp.image, a, b, lamp.width, LAMP_HEIGHT)
      // The width negated: the same lamp mirrored, from c back to c − width.
      context.save()
      context.translate(c, d)
      context.scale(-1, 1)
      context.drawImage(lamp.image, 0, 0, lamp.width, LAMP_HEIGHT)
      context.restore()
    })
    names().forEach((name, row) => {
      const box = boxes[row]
      if (box === undefined) return
      const font = row === lit ? light : plain
      font.draw(context, name, Math.round(box.x + (box.width - font.measure(name)) / 2), box.y)
    })
    const title = feText(TITLE)
    titled.draw(context, title, Math.round(titleAt.x + (titleAt.width - titled.measure(title)) / 2), titleAt.y)
    const chat = chatText({
      log: handlers.log(),
      typed: line,
      marker: blink > 0,
      hostPrompt: handlers.hosting() ? feText(PRESS_TAB) : null
    })
    flowText(plain, chat, CHAT.width).forEach((row, at) => plain.draw(context, row, CHAT.x, CHAT.y + at * FRONTEND_PITCH))
  }

  let frame = 0
  let ticked = 0
  const paint = (now: number): void => {
    frame = requestAnimationFrame(paint)
    const due = Math.floor((now - ticked) / TICK_MS)
    if (due <= 0) return
    ticked += due * TICK_MS
    for (let i = 0; i < due; i++) blink = blink >= BLINK.to ? BLINK.from : blink + 1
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
        fonts = { lit: shared.lit, plain: shared.plain, titled: titleFont(TitledKind.Lobby, shared) }
        art = sprites
      } catch (error) {
        reportFailure('loading the NETWORK: PLAYERS screen', error)
        return
      }
      loaded = true
      run(visible)
    },
    enter() {
      visible = true
      // Entering a record of layout 18 or 22 clears the typing line (0x42E9B0,
      // 0x42CD83), and the navigation puts the light on the first row
      // (0x42DD97).
      line = ''
      lit = 0
      run(true)
    },
    leave() {
      visible = false
      run(false)
    },
    selected: () => lit,
    labels: names,
    values: () => names().map(() => null),
    flipping: () => !loaded,
    layout,
    type(char) {
      if (visible) typed(char)
    },
    line: () => line
  }
}
