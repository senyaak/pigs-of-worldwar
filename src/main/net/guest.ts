// A JOINED GAME: one TCP line to the host.
//
// The exe joins through DirectPlay's Open with DPOPEN_JOIN and makes its player
// (0x460990, read whole to 0x460B1D, `frontend/network-connect.md` in the
// disasm repo). Here the host answers a join with this machine's id or a
// refusal, keeps the player list and relays what each machine says. The line
// dropping is the game lost (DPSYS_SESSIONLOST, 0x4613AB).

import { connect } from 'node:net'

import { writeLine } from '../../lib/game/network/wire'
import type { Found, FromHost, NetEvent, NetPlayer, PlayerId, Said, TeamRecord, ToHost } from '../../lib/game/network/wire'
import { readLines } from './lines'

export interface GuestOptions {
  user: string
  /** How long the join may wait for the host's answer, in ms. */
  waitMs: number
  onEvent: (event: NetEvent) => void
  report: (what: string, error: unknown) => void
}

export interface Joined {
  readonly ownId: PlayerId
  players(): NetPlayer[]
  setSide(side: TeamRecord): void
  say(said: Said): void
  close(): void
}

/** Joins a game found by a search, or answers null when it cannot. */
export function joinGame(found: Found, options: GuestOptions): Promise<Joined | null> {
  return new Promise((resolve) => {
    const socket = connect(found.port, found.address)
    let players: NetPlayer[] = []
    let joined: Joined | null = null
    let leaving = false
    const send = (message: ToHost): void => {
      if (!socket.destroyed) socket.write(writeLine(message))
    }
    const timer = setTimeout(() => {
      if (joined !== null) return
      leaving = true
      socket.destroy()
      resolve(null)
    }, options.waitMs)

    readLines<FromHost>(
      socket,
      (message: FromHost) => {
        if (message.t === 'welcome' && joined === null) {
          clearTimeout(timer)
          const ownId = message.id
          joined = {
            ownId,
            players: () => players,
            setSide: (side) => send({ t: 'side', side }),
            say: (said) => send({ t: 'say', said }),
            close() {
              leaving = true
              socket.destroy()
            }
          }
          resolve(joined)
        } else if (message.t === 'refused') {
          clearTimeout(timer)
          leaving = true
          socket.destroy()
          resolve(null)
        } else if (message.t === 'players') {
          players = message.players
          options.onEvent({ kind: 'players', players })
        } else if (message.t === 'heard') {
          options.onEvent({ kind: 'heard', from: message.from, said: message.said })
        } else if (message.t === 'gone') {
          options.onEvent({ kind: 'gone', id: message.id })
        }
      },
      (line) => options.report('reading a message from the host of the joined game', new Error(`not a message: ${line.slice(0, 80)}`))
    )
    socket.on('connect', () => send({ t: 'join', name: options.user }))
    socket.on('error', () => socket.destroy())
    socket.on('close', () => {
      clearTimeout(timer)
      if (joined === null) {
        resolve(null)
        return
      }
      if (!leaving) options.onEvent({ kind: 'lost' })
    })
  })
}
