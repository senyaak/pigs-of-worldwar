// THE NETWORK OBJECT: what the NETWORK screens ask of the transport, one
// call for each DirectPlay call the exe's screens make
// (`frontend/network-connect.md`, the table of routines, in the disasm repo):
//
// | the exe | here |
// | - | - |
// | EnumConnections, 0x460150 | `connections` |
// | InitializeConnection, 0x4604F0 | `connect` |
// | EnumSessions, 0x4605C0 | `search` |
// | Open + CreatePlayer as host, 0x4607A0 | `host` |
// | Open + CreatePlayer as joiner, 0x460990 | `join` |
// | DestroyPlayer + Close, 0x460B20 | `leave` |
// | EnumPlayers, 0x460C20 | `players` |
// | SetPlayerData, 0x460D80 | `setSide` |
// | Send to all, 0x461450 | `say` |
// | SetSessionDesc's join flag, 0x4619D0 | `setOpen` |
//
// It has no Electron in it, so a unit spec runs two of them over a real socket.

import { Provider } from '../../lib/game/network/wire'
import type { Found, NetEvent, NetPlayer, PlayerId, Said } from '../../lib/game/network/wire'
import type { SetUpSide } from '../../lib/game/multiPlayerSetup'
import { hostGame } from './host'
import type { Hosted } from './host'
import { joinGame } from './guest'
import type { Joined } from './guest'
import { searchAddress, searchLocal } from './search'

export interface NetworkOptions {
  /** The port every game is hosted on and searched at. */
  port: number
  /** The address a hosted game listens on. */
  bind: string
  /** Where the local network's search is sent. */
  broadcast: string
  /** How long a search or a join waits, in ms. */
  waitMs: number
  /** The player's user name (`GetUserNameA`, 0x460803). */
  user: string
  onEvent: (event: NetEvent) => void
  report: (what: string, error: unknown) => void
}

export interface Network {
  connections(): Provider[]
  /** The connection the next search goes over, and the address for TCP/IP. */
  connect(provider: Provider, address: string): void
  search(): Promise<Found[]>
  /** Whether hosting worked (0x4607A0 answers 0 on any failure). */
  host(): Promise<boolean>
  /** Whether the join worked; the screens do not look (0x42E85A). */
  join(found: Found): Promise<boolean>
  leave(): void
  /** Whether a game is held, and whether this machine hosts it. */
  held(): boolean
  hosting(): boolean
  ownId(): PlayerId | null
  players(): NetPlayer[]
  setSide(side: SetUpSide): void
  say(said: Said): void
  setOpen(open: boolean): void
}

export function createNetwork(options: NetworkOptions): Network {
  let provider: Provider = Provider.TcpIp
  let address = ''
  let game: { hosted: Hosted } | { joined: Joined } | null = null
  const either = (): Hosted | Joined | null => (game === null ? null : 'hosted' in game ? game.hosted : game.joined)
  /** The game held left, when there is one. */
  const closeHeld = (): void => {
    const held = either()
    if (held !== null) held.close()
    game = null
  }

  return {
    // The remake's transport offers its two, in the order DirectPlay lists
    // the exe's (`- TCP/IP -` over `- IPX -`).
    connections: () => [Provider.TcpIp, Provider.Ipx],
    connect(to, at) {
      provider = to
      address = at
    },
    search: () =>
      provider === Provider.TcpIp
        ? searchAddress(address, options.port, options.waitMs)
        : searchLocal(options.broadcast, options.port, options.waitMs),
    async host() {
      closeHeld()
      const hosted = await hostGame({ bind: options.bind, port: options.port, user: options.user, onEvent: options.onEvent, report: options.report })
      game = hosted === null ? null : { hosted }
      return hosted !== null
    },
    async join(found) {
      closeHeld()
      const joined = await joinGame(found, { user: options.user, waitMs: options.waitMs, onEvent: options.onEvent, report: options.report })
      game = joined === null ? null : { joined }
      return joined !== null
    },
    leave: closeHeld,
    held: () => game !== null,
    hosting: () => game !== null && 'hosted' in game,
    ownId() {
      const held = either()
      return held === null ? null : held.ownId
    },
    players() {
      const held = either()
      return held === null ? [] : held.players()
    },
    setSide(side) {
      const held = either()
      if (held !== null) held.setSide(side)
    },
    say(said) {
      const held = either()
      if (held !== null) held.say(said)
    },
    setOpen(open) {
      if (game !== null && 'hosted' in game) game.hosted.setOpen(open)
    }
  }
}
