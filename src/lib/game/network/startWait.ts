// THE START OF A NETWORK BATTLE: every machine waits until it has heard a type
// 2 from every other, or ends its battle after 61 seconds
// (`frontend/network-battle-sync.md` § The start, in the disasm repo).
//
// Pure: who has been heard, and the clock's test. The clock itself is the
// caller's, in milliseconds as the exe's `timeGetTime` (0x4AE530).

import { MOST_PLAYERS } from './lobby'

/** The whole seconds of waiting the driver puts up with: it gives up when
 * `(now − start) / 1000`, toward zero, is more than 60 (`cmp edx, 0x3C; jg`,
 * 0x47F9C9), so at 61 seconds. */
export const START_WAIT_SECONDS = 60

/** Milliseconds, as `timeGetTime` answers them. */
export type Millis = number

/** Whether the start's wait has run out (0x47F986..0x47F9D9): the battle then
 * ends at this machine (0x47F9D9, 0x47FC6C..0x47FC80). */
export const startGivenUp = (since: Millis, now: Millis): boolean =>
  Math.trunc((now - since) / 1000) > START_WAIT_SECONDS

/** A place in the players sorted by id, which is also its side
 * (`frontend/network-lobby.md` § The players and their order). */
export type Position = number

export interface StartWait {
  /** Each player's byte `+0x1B` in the player list: set by its type 2
   * (0x461654), cleared when its side departs (0x461726). */
  heard: boolean[]
  /** Whether a type 2 from that position was taken, `[net+0x430 + position]`:
   * only the first is (0x4610C1..0x4610DD). */
  marked: boolean[]
  /** The players still to be heard from, `[net+0x4B0]`: the count less one
   * (0x460C68..0x460C74). */
  left: number
  /** Everyone in, `[net+0x438]` (0x46169C). */
  everyoneIn: boolean
}

export const freshStartWait = (players: number): StartWait => ({
  heard: Array.from({ length: MOST_PLAYERS }, () => false),
  marked: Array.from({ length: MOST_PLAYERS }, () => false),
  left: players - 1,
  everyoneIn: false
})

/**
 * A type 2 heard from `position` (the pump's arm 0x4610A5, then 0x461640 read
 * whole to 0x4616A5): the first from a position marks it, sets its player's
 * byte, and counts the players still to come down; at 0 everyone is in.
 */
export function heardFrom(wait: StartWait, position: Position): void {
  if (position < 0 || position >= wait.marked.length || wait.marked[position]) return
  wait.marked[position] = true
  wait.heard[position] = true
  wait.left--
  if (wait.left === 0) wait.everyoneIn = true
}
