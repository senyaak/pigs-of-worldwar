// NETWORK: GAMES, record 48: the games a connection reaches, and HOST GAME
// (`frontend/network-connect.md` § Record 48, in the disasm repo; the rules
// are lib/game/network/lobby.ts and rows.ts).
//
// - The games are searched for on entry and then every 5 s, or every hour once
//   a TCP/IP address was confirmed (0x42F00B..0x42F01C, the defect); at most
//   seven, then `- HOST GAME -`, the light pulled onto the last row when past
//   it (0x42F028..0x42F06F). The search waits for its end (0x4605F9), and the
//   menu stands still meanwhile.
// - SELECT on a game joins it and opens the PLAYER screen, whatever the join
//   answered (0x42E853..0x42E865); on `- HOST GAME -` hosts, and opens the level
//   list, or buzzes with sound 21 at 99 and stays (0x42E878..0x42E8A7).

import { byId } from '../dom'
import { feText, loadFrontend } from '../barScreen'
import { initKindEighteen } from './kindEighteen'
import type { KindEighteen } from './kindEighteen'
import { MOST_GAMES, gamesEvery, gamesRowCount, keptRow, stepRow } from '../../../../lib/game/network/lobby'
import { HOST_GAME_TEXT, gamesRows } from '../../../../lib/game/network/rows'
import type { Found } from '../../../../lib/game/network/wire'
import type { SelectAnswer } from '../../input/controller'
import { reportFailure } from '../../failures/report'

/** Sound 21, `Crunch`, at 99 through 0x43A780: the failed host (0x42E878..0x42E890). */
const HOST_FAILED = { name: 'CRUNCH', gain: 0.99 }

export interface GamesScreen extends KindEighteen {
  /** Whether a search is running. */
  searching(): boolean
}

export function initGamesScreen(handlers: {
  /** Whether a TCP/IP address was confirmed on NETWORK: CONNECT. */
  addressConfirmed: () => boolean
  /** A game joined, or tried: the PLAYER screen. */
  onJoined: () => void
  /** A game hosted: the level list. */
  onHosted: () => void
  /** BACKSPACE: NETWORK: CONNECT, nothing closed (0x42D940). */
  onBack: () => void
  /** ESC: the main menu (0x47ED5F). */
  onEscape: () => void
}): GamesScreen {
  let games: Found[] = []
  let lit = 0
  let searching = false
  let up = false
  let timer: ReturnType<typeof setTimeout> | null = null

  const poll = async (): Promise<void> => {
    searching = true
    try {
      const found = await window.api.net.search()
      if (!up) return
      games = found.slice(0, MOST_GAMES)
      lit = keptRow(lit, gamesRowCount(games.length))
    } catch (error) {
      reportFailure('searching for network games', error)
    } finally {
      searching = false
    }
    if (up) timer = setTimeout(() => void poll(), gamesEvery(handlers.addressConfirmed()))
  }

  const rows = (): string[] => gamesRows(games.map((game) => game.name), feText(HOST_GAME_TEXT))

  /** SELECT: a game joined answers at once (0x42E841), a hosting once it is
   * known, a failed one having taken the action back (0x42E895). */
  const choose = (): SelectAnswer => {
    const game = games[lit]
    if (game !== undefined) {
      // The join's answer is not read (0x42E85A): the PLAYER screen opens as
      // if it worked.
      void window.api.net.join(game).then(
        () => handlers.onJoined(),
        (error: unknown) => reportFailure('joining a network game', error)
      )
      return true
    }
    return window.api.net.host().then(
      (hosted) => {
        if (hosted) handlers.onHosted()
        else void loadFrontend().then((shared) => shared.bank.play(HOST_FAILED.name, { gain: HOST_FAILED.gain }))
        return hosted
      },
      (error: unknown) => {
        reportFailure('hosting a network game', error)
        return false
      }
    )
  }

  const screen = initKindEighteen({
    canvas: byId<HTMLCanvasElement>('netgames-screen'),
    title: 157,
    rows,
    lit: () => lit,
    locked: () => false,
    frozen: () => searching,
    onAction(action) {
      if (action === 'menuUp' || action === 'menuDown') lit = stepRow(lit, action === 'menuUp' ? -1 : 1, rows().length)
      else if (action === 'menuSelect') return choose()
      else if (action === 'menuBack') handlers.onBack()
      else if (action === 'menuEscape') handlers.onEscape()
    },
    onChar: () => {},
    onEnter() {
      up = true
      lit = 0
      void poll()
    },
    onLeave() {
      up = false
      if (timer !== null) clearTimeout(timer)
      timer = null
    }
  })
  return { ...screen, searching: () => searching }
}
