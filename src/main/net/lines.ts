// One TCP socket read as lines of the network wire (lib/game/network/wire.ts).

import type { Socket } from 'node:net'

import { readLine, splitLines } from '../../lib/game/network/wire'
import type { FromHost, ToHost } from '../../lib/game/network/wire'

/** Hands every whole line the socket brings to `heard`, and a line that is no
 * message to `bad`. */
export function readLines<T extends ToHost | FromHost>(socket: Socket, heard: (message: T) => void, bad: (line: string) => void): void {
  let kept = ''
  socket.setEncoding('utf8')
  socket.on('data', (chunk: string) => {
    const split = splitLines(kept, chunk)
    kept = split.kept
    for (const line of split.lines) {
      const message = readLine<T>(line)
      if (message === null) bad(line)
      else heard(message)
    }
  })
}
