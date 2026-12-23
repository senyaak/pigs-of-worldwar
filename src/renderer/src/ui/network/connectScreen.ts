// NETWORK: CONNECT, record 47: the connections, and the address TCP/IP asks
// for (`frontend/network-connect.md` § Record 47, in the disasm repo; the rules
// are lib/game/network/address.ts and rows.ts).
//
// - Entering empties the address and closes its entry (0x42D415..0x42D434);
//   the connections are asked for at once and every 20 s after
//   (0x42EDF0, +2000 at 0x42F076).
// - SELECT on TCP/IP with no address confirmed opens ENTER TARGET IP ADDRESS
//   (0x42E92A..0x42E94F); on IPX, or once an address is confirmed, the
//   connection is made and NETWORK: GAMES opens (0x42E95A..0x42E9A0). What the
//   connection answers is not read (0x42E986): it opens as if it worked.
// - While the entry is open only characters reach it from the keyboard; a
//   refused address plays sound 21 at 100 (0x42E739..0x42E73D). The pad still
//   works the menu under it (`frontend/pad-menu-poll.md` § The pad past the two
//   network locks): UP and DOWN leave the light, SELECT opens the entry again
//   and BACK leaves the screen.
// - SELECT also asks for the connections again at once, whatever it chooses, and
//   the 20 s count from there (0x42E7F9..0x42E804).

import { byId } from '../dom'
import { feText, loadFrontend } from '../barScreen'
import { initKindEighteen } from './kindEighteen'
import type { KindEighteen } from './kindEighteen'
import { Typed, openEntry, reopenEntry, searchedAddress, takesChar, typeAddress } from '../../../../lib/game/network/address'
import type { AddressEntry } from '../../../../lib/game/network/address'
import { CONNECTIONS_EVERY_MS, MOST_CONNECTIONS, stepRow } from '../../../../lib/game/network/lobby'
import { ENTER_ADDRESS_TEXT, asksAddress, connectionRow, entryRows } from '../../../../lib/game/network/rows'
import type { Provider } from '../../../../lib/game/network/wire'
import { reportFailure } from '../../failures/report'

/** Sound 21, `Crunch`, at 100: the refused address (0x42E739..0x42E73D). */
const REFUSED = { name: 'CRUNCH', gain: 1 }

export interface ConnectScreen extends KindEighteen {
  /** Whether the address entry is open. */
  entering(): boolean
}

export function initConnectScreen(handlers: {
  /** The connection made: on to NETWORK: GAMES, saying whether a TCP/IP
   * address was confirmed (`[0x51ABCC]` = 2), which sets its search's pace. */
  onConnected: (addressConfirmed: boolean) => void
  /** BACKSPACE, the back routine; from here it ends the network poll
   * (0x42D940..0x42D948). */
  onBack: () => void
  /** ESC: the main menu (0x47ED5F). */
  onEscape: () => void
}): ConnectScreen {
  let connections: Provider[] = []
  let lit = 0
  let entry: AddressEntry | null = null
  let confirmed = false
  let timer: ReturnType<typeof setTimeout> | null = null
  let up = false

  const poll = async (): Promise<void> => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    try {
      const listed = await window.api.net.connections()
      if (!up) return
      connections = listed.slice(0, MOST_CONNECTIONS)
    } catch (error) {
      reportFailure('listing the network connections', error)
    }
    // One count at a time: a poll SELECT made meanwhile may have started its own.
    if (timer !== null) clearTimeout(timer)
    if (up) timer = setTimeout(() => void poll(), CONNECTIONS_EVERY_MS)
  }

  const rows = (): string[] =>
    entry === null ? connections.map(connectionRow) : entryRows(feText(ENTER_ADDRESS_TEXT), entry.text)

  /** SELECT (0x42E8DE..0x42E9A5): true when it goes on to NETWORK: GAMES, not
   * when it opens the address entry (0x42E933). */
  const choose = (): boolean => {
    void poll()
    const provider = connections[lit]
    if (provider === undefined) return false
    if (asksAddress(provider) && !confirmed) {
      entry = entry === null ? openEntry(performance.now()) : reopenEntry(entry, performance.now())
      return false
    }
    const address = entry === null ? '' : searchedAddress(entry)
    void window.api.net.connect(provider, asksAddress(provider) ? address : '').then(
      () => handlers.onConnected(confirmed),
      (error: unknown) => reportFailure('making the network connection', error)
    )
    return true
  }

  const screen = initKindEighteen({
    canvas: byId<HTMLCanvasElement>('netconnect-screen'),
    title: 155,
    rows,
    // During the entry the selection-changed arm keeps the light where it was
    // (0x428137..0x428144) and the rows are the question and the field.
    lit: () => lit,
    locked: () => entry !== null,
    frozen: () => false,
    onAction(action) {
      if (action === 'menuUp' || action === 'menuDown') {
        // With the entry open the selection-changed arm puts the light back
        // (0x428137..0x428144).
        if (entry === null) lit = stepRow(lit, action === 'menuUp' ? -1 : 1, rows().length)
      } else if (action === 'menuSelect') return choose()
      else if (action === 'menuBack') handlers.onBack()
      else if (action === 'menuEscape') handlers.onEscape()
    },
    onChar(char) {
      if (entry === null || !takesChar(char)) return
      const typed = typeAddress(entry, char, performance.now())
      entry = typed.entry
      if (typed.typed === Typed.Refused) {
        void loadFrontend().then((shared) => shared.bank.play(REFUSED.name, { gain: REFUSED.gain }))
      } else if (typed.typed === Typed.Closed) {
        entry = null
      } else if (typed.typed === Typed.Confirmed) {
        confirmed = true
        choose()
      }
    },
    onEnter() {
      up = true
      lit = 0
      entry = null
      confirmed = false
      void poll()
    },
    onLeave() {
      up = false
      if (timer !== null) clearTimeout(timer)
      timer = null
    }
  })
  return { ...screen, entering: () => entry !== null }
}
