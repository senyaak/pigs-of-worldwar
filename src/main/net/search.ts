// The games list's SEARCH: the games a connection reaches.
//
// The exe asks DirectPlay's EnumSessions, which returns only once its search
// has ended (no DPENUMSESSIONS_ASYNC, 0x4605F9), lists no game that is full
// or closed to joiners (0x460659), and answers nothing on a failure
// (0x46061E..0x460629) (`frontend/network-connect.md` § Record 48, in the
// disasm repo). Here TCP/IP asks the one address typed, and the local network
// (the exe's IPX row) asks by a broadcast; either ends after `waitMs`.

import { connect } from 'node:net'
import { createSocket } from 'node:dgram'

import { readLine, splitLines, writeLine } from '../../lib/game/network/wire'
import type { Found, FromHost } from '../../lib/game/network/wire'

/** The game a host answers with, kept when it can be joined. */
const kept = (message: FromHost | null, address: string): Found | null =>
  message !== null && message.t === 'session' && message.session.open
    ? { ...message.session, address, port: message.port }
    : null

/** The game at one address, if it can be joined. */
export function searchAddress(address: string, port: number, waitMs: number): Promise<Found[]> {
  return new Promise((resolve) => {
    const socket = connect(port, address)
    let rest = ''
    let found: Found[] = []
    const done = (): void => {
      clearTimeout(timer)
      socket.destroy()
      resolve(found)
    }
    const timer = setTimeout(done, waitMs)
    socket.setEncoding('utf8')
    socket.on('connect', () => socket.write(writeLine({ t: 'enum' })))
    socket.on('data', (chunk: string) => {
      const split = splitLines(rest, chunk)
      rest = split.kept
      for (const line of split.lines) {
        const game = kept(readLine<FromHost>(line), address)
        if (game !== null) found = [game]
      }
    })
    // No game there, or no machine: an empty list, as a failed search is.
    socket.on('error', done)
    socket.on('close', done)
  })
}

/** The games the local network's broadcast reaches in `waitMs`. */
export function searchLocal(broadcast: string, port: number, waitMs: number): Promise<Found[]> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4')
    const found: Found[] = []
    let finished = false
    const done = (): void => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      socket.close()
      resolve(found)
    }
    const timer = setTimeout(done, waitMs)
    socket.on('message', (data, from) => {
      for (const line of data.toString('utf8').split('\n')) {
        if (line === '') continue
        const game = kept(readLine<FromHost>(line), from.address)
        if (game !== null && !found.some((one) => one.address === game.address && one.port === game.port)) found.push(game)
      }
    })
    socket.on('error', done)
    socket.bind(0, () => {
      socket.setBroadcast(true)
      socket.send(JSON.stringify({ t: 'enum' }), port, broadcast)
    })
  })
}
