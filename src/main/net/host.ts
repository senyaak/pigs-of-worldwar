// A HOSTED GAME: the TCP server the guests join, and the answer to a local
// network's search.
//
// What the exe's host does through DirectPlay (`frontend/network-connect.md`
// § Record 48, in the disasm repo) is what this keeps: a game named
// `%s's Game`, at most four players (0x4608B4), each machine's team record
// held as its player data (SetPlayerData, 0x460D80), a message one machine
// sends reaching every other (DPID_ALLPLAYERS, 0x461450), and the game closed
// to joiners while a battle runs (0x4619D0). How it crosses — one TCP server
// that relays, one UDP socket that answers a broadcast — is the remake's
// (docs/netplay.md § Transport).

import { createServer } from 'node:net'
import type { Server, Socket } from 'node:net'
import { createSocket } from 'node:dgram'
import type { Socket as UdpSocket } from 'node:dgram'

import { MOST_PLAYERS, gameName } from '../../lib/game/network/lobby'
import { writeLine } from '../../lib/game/network/wire'
import type { FromHost, NetEvent, NetPlayer, PlayerId, Said, Session, ToHost } from '../../lib/game/network/wire'
import type { SetUpSide } from '../../lib/game/multiPlayerSetup'
import { readLines } from './lines'

export interface HostOptions {
  /** The address the server listens on. */
  bind: string
  port: number
  /** The player's user name (`GetUserNameA`, 0x460803). */
  user: string
  onEvent: (event: NetEvent) => void
  report: (what: string, error: unknown) => void
}

export interface Hosted {
  readonly ownId: PlayerId
  players(): NetPlayer[]
  setSide(side: SetUpSide): void
  say(said: Said): void
  /** Open to joiners, or closed while a battle runs (0x4619D0). */
  setOpen(open: boolean): void
  close(): void
}

/** The host is the first player. */
const HOST_ID: PlayerId = 1

/** Hosts a game, or answers null when the server cannot listen: a failed host
 * buzzes (0x42E878..0x42E890). */
export async function hostGame(options: HostOptions): Promise<Hosted | null> {
  const name = gameName(options.user)
  let players: NetPlayer[] = [{ id: HOST_ID, name: options.user, side: null }]
  const guests = new Map<PlayerId, Socket>()
  let nextId = HOST_ID + 1
  let open = true

  const session = (): Session => ({ name, players: players.length, open: open && players.length < MOST_PLAYERS })
  const toGuest = (socket: Socket, message: FromHost): void => {
    if (!socket.destroyed) socket.write(writeLine(message))
  }
  const toAll = (message: FromHost, except: PlayerId | null): void => {
    for (const [id, socket] of guests) if (id !== except) toGuest(socket, message)
  }
  const sendPlayers = (): void => toAll({ t: 'players', players }, null)

  const welcome = (socket: Socket, user: string): PlayerId | null => {
    if (!session().open) {
      toGuest(socket, { t: 'refused' })
      socket.end()
      return null
    }
    const id = nextId++
    players = [...players, { id, name: user, side: null }]
    guests.set(id, socket)
    toGuest(socket, { t: 'welcome', id })
    sendPlayers()
    return id
  }

  const server: Server = createServer((socket) => {
    let id: PlayerId | null = null
    readLines<ToHost>(
      socket,
      (message) => {
        if (message.t === 'enum') {
          toGuest(socket, { t: 'session', session: session(), port: options.port })
          socket.end()
        } else if (message.t === 'join' && id === null) {
          id = welcome(socket, message.name)
        } else if (message.t === 'side' && id !== null) {
          const from = id
          players = players.map((player) => (player.id === from ? { ...player, side: message.side } : player))
          sendPlayers()
        } else if (message.t === 'say' && id !== null) {
          toAll({ t: 'heard', from: id, said: message.said }, id)
          options.onEvent({ kind: 'heard', from: id, said: message.said })
        }
      },
      (line) => options.report('reading a message from a guest of the hosted game', new Error(`not a message: ${line.slice(0, 80)}`))
    )
    // A guest gone, by BACK or by a dropped line, leaves the list; the lobby
    // sees it at its next second's refresh. Every machine still in hears
    // DirectPlay's DPSYS_DESTROYPLAYERORGROUP for it, which a battle lists
    // as leaving (0x4613B2..0x4613CE, `frontend/network-battle-sync.md`
    // § A player who leaves).
    socket.on('close', () => {
      if (id === null) return
      const gone = id
      guests.delete(gone)
      players = players.filter((player) => player.id !== gone)
      sendPlayers()
      toAll({ t: 'gone', id: gone }, null)
      options.onEvent({ kind: 'gone', id: gone })
    })
    socket.on('error', () => socket.destroy())
  })

  const answers: UdpSocket = createSocket({ type: 'udp4', reuseAddr: true })
  answers.on('message', (data, from) => {
    if (data.toString('utf8').trim() !== JSON.stringify({ t: 'enum' })) return
    answers.send(writeLine({ t: 'session', session: session(), port: options.port }), from.port, from.address)
  })

  const listening = await new Promise<boolean>((resolve) => {
    server.once('error', (error) => {
      options.report('hosting a network game', error)
      resolve(false)
    })
    server.listen(options.port, options.bind, () => resolve(true))
  })
  if (!listening) return null
  // The broadcast's answer is the local network's way in only; a game reached
  // by its address still works without it.
  let answering = false
  answers.on('error', (error) => options.report('answering the local network search for the hosted game', error))
  await new Promise<void>((resolve) => {
    answers.once('error', () => resolve())
    answers.bind(options.port, options.bind, () => {
      answering = true
      resolve()
    })
  })

  return {
    ownId: HOST_ID,
    players: () => players,
    setSide(side) {
      players = players.map((player) => (player.id === HOST_ID ? { ...player, side } : player))
      sendPlayers()
    },
    say(said) {
      toAll({ t: 'heard', from: HOST_ID, said }, null)
    },
    setOpen(to) {
      open = to
    },
    close() {
      for (const socket of guests.values()) socket.destroy()
      guests.clear()
      server.close()
      if (answering) answers.close()
    }
  }
}
