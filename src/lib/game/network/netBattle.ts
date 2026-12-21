// WHAT THE NETWORK OBJECT KEEPS FOR A BATTLE: who has been heard at the start,
// how many machines are still in, who has left, this machine's records going
// out, and the ring each other machine's records come into
// (`frontend/network-battle-sync.md`, `frontend/network-messages.md`, in the
// disasm repo). One per network battle, fresh as 0x461920 leaves the network
// object after the last one.
//
// Pure: the state and what each message does to it. The engine reaches the
// part of it a departure reads through `LeavePort`; the page that holds the
// network (renderer/src/ui/network/battleLink.ts) feeds it what is heard.

import { Acting, freshSender, takeRecords } from './records'
import type { RecordBlock, RecordSender } from './records'
import { freshRing, ringPut } from './ring'
import type { Ring } from './ring'
import { freshStartWait, heardFrom } from './startWait'
import type { Position, StartWait } from './startWait'
import { listLeaver, takeLeavers } from './leavers'
import type { PlayerId } from './wire'

export interface NetBattle<P> {
  /** This machine's place, `[net+0x2FC]`. */
  readonly own: Position
  /** The players' ids by place, which maps an id to its side (0x461800). */
  readonly ids: readonly PlayerId[]
  readonly start: StartWait
  /** The machines still in, `[net+0x300]`: the player count, one less for
   * each side departed (0x46177E..0x461789). */
  players: number
  /** The list 0x51D7B0. */
  readonly leavers: PlayerId[]
  readonly sender: RecordSender<P>
  /** The number last kept from each place, `[net+0x30C + 4·position]`. */
  readonly last: number[]
  /** Each place's side's ring (0x48CD40). */
  readonly rings: Ring<P>[]
  /** `[game+0x541]`: set by a departure that ends the turn (0x4617A0,
   * 0x4617E1), read only by the remote clock, which stops waiting
   * (0x48CF40, 0x48CFC5), and cleared by `Game::NextTurn` (0x48F4FC). */
  released: boolean
}

/** A battle's network state for the players `ids` (sorted by id, the slots'
 * order) with this machine `own` among them. */
export function createNetBattle<P>(ids: readonly PlayerId[], own: PlayerId): NetBattle<P> {
  return {
    own: ids.indexOf(own),
    ids,
    start: freshStartWait(ids.length),
    players: ids.length,
    leavers: [],
    sender: freshSender<P>(),
    last: ids.map(() => 0),
    rings: ids.map(() => freshRing<P>()),
    released: false
  }
}

/** The side an id plays, 0x461800 (read whole to 0x461843): the place of its
 * entry; an id of 0, or one not among the players, has none. */
export function sideOfId<P>(net: NetBattle<P>, id: PlayerId): Position | null {
  if (id === 0) return null
  const at = net.ids.indexOf(id)
  return at < 0 ? null : at
}

/** A type 2 from a player (the pump, 0x4610A5). */
export function heardHere<P>(net: NetBattle<P>, from: PlayerId): void {
  const at = sideOfId(net, from)
  if (at === null || at === net.own) return
  heardFrom(net.start, at)
}

/**
 * A type 4 (or a flush, which goes out as one): taken only once everyone is in
 * (the pump's arm 0x461094), then reckoned (`takeRecords`) and its records put
 * in the ring of the side at the sender's place. Answers whether the acting
 * side is taken as departed.
 */
export function heardRecords<P>(net: NetBattle<P>, block: RecordBlock<P>, acting: Acting): boolean {
  if (!net.start.everyoneIn) return false
  const newest = block.slots[block.newest]
  if (newest === null || newest.position < 0 || newest.position >= net.rings.length) return false
  const taken = takeRecords(block, net.last[newest.position], acting)
  for (const record of taken.push) ringPut(net.rings[taken.position], record.entry)
  net.last[taken.position] = taken.last
  return taken.departed
}

/** A type 7's sender, or the player of a DPSYS_DESTROYPLAYERORGROUP: listed
 * while everyone is in (0x46107C, 0x4613B2..0x4613CE). */
export function heardLeft<P>(net: NetBattle<P>, id: PlayerId, over: boolean): void {
  if (!net.start.everyoneIn) return
  listLeaver(net.leavers, id, over)
}

/** What a departure reads and writes of the network object (0x4616B0), for
 * the engine (lib/game/battle/departure.ts). */
export interface LeavePort {
  /** The leavers handled (0x4618B0): the side of each listed id, null for an
   * id with none, and the list emptied; nothing when the game is over. */
  takeLeavers(over: boolean): (Position | null)[]
  /** Whether the side departs now: its player's byte `+0x1B` set, which is
   * then cleared and the machines' count goes down by one
   * (0x461719..0x461789). A side already departed, this machine's own, or
   * one never heard at the start does not. */
  departs(side: Position): boolean
  /** The machines still in, `[net+0x300]`. */
  players(): number
  /** `[game+0x541]` set: the remote clock stops waiting. */
  release(): void
  /** `Game::NextTurn` clears it (0x48F4FC). */
  turnPassed(): void
}

/** A battle of one machine: nobody leaves it. */
export const ONE_MACHINE: LeavePort = {
  takeLeavers: () => [],
  departs: () => false,
  players: () => 1,
  release: () => undefined,
  turnPassed: () => undefined
}

export function leavePortOf<P>(net: NetBattle<P>): LeavePort {
  return {
    takeLeavers: (over) => takeLeavers(net.leavers, over).map((id) => sideOfId(net, id)),
    departs(side) {
      if (side < 0 || side >= net.start.heard.length || !net.start.heard[side]) return false
      net.start.heard[side] = false
      net.players--
      return true
    },
    players: () => net.players,
    release() {
      net.released = true
    },
    turnPassed() {
      net.released = false
    }
  }
}
