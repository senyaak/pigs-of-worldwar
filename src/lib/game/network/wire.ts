// THE REMAKE'S OWN WIRE for a network game: what crosses between machines and
// between the main process and the page (docs/netplay.md § Transport).
//
// The exe's network object rides DirectPlay (`frontend/network-connect.md`,
// `frontend/network-messages.md` in the disasm repo). The transport is the
// remake's to choose; what the players see is the exe's. So the shapes below
// carry exactly what the screens show and the starts need, nothing of
// DirectPlay's own:
//
// - a SESSION as a games list shows it: its name, and whether it can be joined
//   (EnumSessions with DPENUMSESSIONS_AVAILABLE lists no full game, and the
//   callback skips one whose flags hold DPSESSION_JOINDISABLED, 0x460659);
// - a PLAYER as the lobby shows it: its id, which orders the slots (0x460E40),
//   its name, and its data, the team record it set (SetPlayerData, 0x460D80);
// - what one machine SAYS to the others: READY and NOT READY (types 0 and 1,
//   0x461450), a line of the lobby's chat (type 6, 0x461430) and the start
//   block (type 3, 0x4613F0); in the battle, HERE (type 2), the acting machine's records (types 4 and 5, carrying the
//   remake's own record, lib/game/network/frameRecord.ts) and LEFT (type 7)
//   (`frontend/network-messages.md`);
// - a player GONE from the game, DirectPlay's DPSYS_DESTROYPLAYERORGROUP
//   (0x4613B2).
//
// Newline-delimited JSON over TCP, one message a line.
//
// Pure: shapes, and the two functions that read and write a line.

import type { StartLevel } from '../generated/launch'
import type { SetUpSide } from '../multiPlayerSetup'
import type { VolumeSettings } from '../volumeControl'
import type { FrameRecord } from './frameRecord'
import type { RecordBlock } from './records'

/** The connections the remake's transport offers, by the short name the
 * connection list searches (0x42979F..0x429849): a direct address over TCP,
 * and the local network's broadcast, which stands where the exe's IPX did. */
export enum Provider {
  TcpIp = 'TCP/IP',
  Ipx = 'IPX'
}

/** A player's id: the order of the slots (0x460E40). The host is the first. */
export type PlayerId = number

/** A game as a GAMES list shows it. */
export interface Session {
  /** `%s's Game` with the host's user name (0x460824..0x46082F). */
  name: string
  /** The players in it. */
  players: number
  /** Not full and not closed to joiners (0x4608B4, 0x4619D0). */
  open: boolean
}

/** A game found by a search, with where to reach it. */
export interface Found extends Session {
  address: string
  port: number
}

/** The team record a machine sets as its player data (0x460D80): its side, and
 * the army's sound, which the record holds with it (`army/header-fields.md`). */
export interface TeamRecord extends SetUpSide {
  sound: VolumeSettings
}

/** A player as the lobby shows it. */
export interface NetPlayer {
  id: PlayerId
  name: string
  /** The team record it set, or null before it reached NETWORK: PLAYERS
   * (0x42D50C..0x42D519). */
  side: TeamRecord | null
}

/** What the host's start hands every machine: the level, the game, and the
 * seed it drew (the 0x148-byte block from 0x5206F0, 0x42EB42..0x42EBA6). Read
 * at a joiner by ./startBlock.ts. */
export interface StartBlock {
  /** The map: the level picked, or a generated one's set. */
  map: string
  deathMatch: boolean
  seed: number
  /** Where the level comes from, and what a generated one is made of. */
  level: StartLevel
}

/** The kinds of message one machine says to the others. */
export enum SaidKind {
  /** Type 0: this machine is on NETWORK: PLAYERS (0x42F0B3). */
  Ready = 'ready',
  /** Type 1: it is on another record of the session (0x42F0E9). */
  NotReady = 'notReady',
  /** Type 3: the host started the battle (0x4613F0). */
  Start = 'start',
  /** Type 6: a line of the lobby's chat (0x461430 at 0x42ED6B). */
  Chat = 'chat',
  /** Type 2: this machine's battle is up, sent at the driver's first pass
   * (0x461490 at 0x47F974). */
  Here = 'here',
  /** Types 4 and 5: the acting machine's records (0x45DC12, and the flush
   * at 0x48F4C9). */
  Records = 'records',
  /** Type 7: this machine's battle is over, whatever ended it (0x4614C0 at
   * 0x47E494). */
  Left = 'left'
}

export type Said =
  | { kind: SaidKind.Ready }
  | { kind: SaidKind.NotReady }
  | { kind: SaidKind.Start; start: StartBlock }
  | { kind: SaidKind.Chat; text: string }
  | { kind: SaidKind.Here }
  | { kind: SaidKind.Records; block: RecordBlock<FrameRecord> }
  | { kind: SaidKind.Left }

/** A guest to the host. */
export type ToHost =
  | { t: 'enum' }
  | { t: 'join'; name: string }
  | { t: 'side'; side: TeamRecord }
  | { t: 'say'; said: Said }

/** The host to a guest. */
export type FromHost =
  | { t: 'session'; session: Session; port: number }
  | { t: 'welcome'; id: PlayerId }
  | { t: 'refused' }
  | { t: 'players'; players: NetPlayer[] }
  | { t: 'heard'; from: PlayerId; said: Said }
  | { t: 'gone'; id: PlayerId }

/** What reaches the page: a message heard, the host's player list as a joiner
 * is sent it, in order with the messages, a player gone from the game, or the
 * game lost. */
export type NetEvent =
  | { kind: 'players'; players: NetPlayer[] }
  | { kind: 'heard'; from: PlayerId; said: Said }
  | { kind: 'gone'; id: PlayerId }
  | { kind: 'lost' }

/** One message as a line on the wire. */
export const writeLine = (message: ToHost | FromHost): string => `${JSON.stringify(message)}\n`

/** A line off the wire, or null when it is not a message: the caller reports
 * it and drops it. */
export function readLine<T extends ToHost | FromHost>(line: string): T | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(line)
  } catch {
    // not a failure: a line that does not parse is answered by the null, which
    // the caller reports as a bad line from its peer
    return null
  }
  if (typeof parsed !== 'object' || parsed === null || !('t' in parsed) || typeof parsed.t !== 'string') return null
  return parsed as T
}

/** Cuts a stream into lines: whole ones out, the rest kept for the next chunk. */
export function splitLines(kept: string, chunk: string): { lines: string[]; kept: string } {
  const all = (kept + chunk).split('\n')
  return { lines: all.slice(0, -1).filter((line) => line !== ''), kept: all[all.length - 1] }
}
