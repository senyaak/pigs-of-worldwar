// A NETWORK game's rules on the front end: how often each screen asks again,
// how many rows each shows, what a game and a player are called, the lamps,
// and when the host's TAB starts the battle (`frontend/network-connect.md` and
// `frontend/network-lobby.md`, in the disasm repo).
//
// Pure: numbers and lists in, numbers and lists out.

import type { Player } from '../game'
import { NATIONS } from '../nations'
import { capitals } from './capitals'
import type { NetPlayer } from './wire'

/** The screens of the network branch, by their records. */
export enum NetRecord {
  /** NETWORK: CONNECT. */
  Connect = 47,
  /** NETWORK: GAMES. */
  Games = 48,
  /** NETWORK: PLAYERS. */
  Players = 49
}

/** How long until the poll asks again on each, in ms, the frontend clock
 * counting hundredths (0x42EED9..0x42F0AC): the connections every 20 s
 * (+2000, 0x42F076); the games every hour once a TCP/IP address was confirmed
 * (+360000, 0x42F00B..0x42F014, the exe's defect) and every 5 s otherwise
 * (+500, 0x42F01C); the players every second (+100, 0x42EF05), and every
 * second on any other record while the game is held (+100, 0x42EEF7). */
export const CONNECTIONS_EVERY_MS = 20_000
export const GAMES_EVERY_MS = 5_000
export const GAMES_AFTER_ADDRESS_EVERY_MS = 3_600_000
export const PLAYERS_EVERY_MS = 1_000

/** The games list's wait, by whether a TCP/IP address was confirmed. */
export const gamesEvery = (addressConfirmed: boolean): number =>
  addressConfirmed ? GAMES_AFTER_ADDRESS_EVERY_MS : GAMES_EVERY_MS

/** At most eight connections (0x42F082..0x42F0AC), seven games (0x42F028) and
 * four players (0x42EF32..0x42EF46, the session's own cap 0x4608B4). */
export const MOST_CONNECTIONS = 8
export const MOST_GAMES = 7
export const MOST_PLAYERS = 4

/** A hosted game's name: `%s's Game` with the player's user name
 * (0x4D01DC; 0x460824..0x46082F). */
export const gameName = (user: string): string => `${user}'s Game`

/** The lobby shows a name's first 16 characters: the entry has 16 bytes before
 * the player's type is written over the 17th (0x460CBF..0x460D29). They are
 * printed in capitals (0x429835). */
export const NAME_SHOWN = 16
export const shownName = (name: string): string => capitals(name.slice(0, NAME_SHOWN))

/** The games list's rows: the games, then `- HOST GAME -`; a light past the
 * last row is pulled onto it (0x42F028..0x42F06F). */
export const gamesRowCount = (games: number): number => Math.min(games, MOST_GAMES) + 1
export const keptRow = (lit: number, rows: number): number => Math.min(lit, rows - 1)

/** UP (−1) and DOWN (+1) on records 47, 48 and 49: the light wraps both ways
 * over the rows the poll last wrote, and a record of no rows ignores both
 * (0x42A739, 0x42A8A9, 0x42A6D8). Each wraps on its own side alone, once: a
 * light left past the last row, two players or more having gone from 49, comes
 * back by steps. */
export function stepRow(lit: number, by: 1 | -1, rows: number): number {
  if (rows === 0) return lit
  const next = lit + by
  if (by < 0) return next < 0 ? next + rows : next
  return next >= rows ? next - rows : next
}

/** The four lamps, 0x51AC38 + 4·slot: lit while that slot's player is on
 * NETWORK: PLAYERS. Kept by slot, not by player (0x42EDB0, 0x42EDC0). */
export type Lamps = readonly [boolean, boolean, boolean, boolean]
export type Slot = 0 | 1 | 2 | 3
export const DARK_LAMPS: Lamps = [false, false, false, false]

/** Slot `slot`'s lamp lit or put out; any other slot as it was. */
export function setLamp(lamps: Lamps, slot: number, lit: boolean): Lamps {
  if (slot < 0 || slot >= MOST_PLAYERS) return lamps
  const next: [boolean, boolean, boolean, boolean] = [...lamps]
  next[slot] = lit
  return next
}

/** The players by slot: sorted by id, which every machine does alike
 * (0x460E40), at most four. */
export const bySlot = (players: readonly NetPlayer[]): NetPlayer[] =>
  [...players].sort((a, b) => a.id - b.id).slice(0, MOST_PLAYERS)

/**
 * The host's TAB (0x42EAF0, read whole to 0x42EBE8): nothing under two players
 * (0x42EB18..0x42EB1B), and nothing while any lamp of the slots they hold is
 * out (0x42EB2C..0x42EB40). No sound either way.
 */
export const startable = (players: number, lamps: Lamps): boolean =>
  players >= 2 && lamps.slice(0, Math.min(players, MOST_PLAYERS)).every((lit) => lit)

/**
 * Keeping the nations apart (0x42D469..0x42D506, 0x42EF4D..0x42EFE8): while
 * another player's team has this machine's nation it moves on to
 * `(nation + 1) mod 6`, and the scan starts again. Each machine moves only its
 * own. The nation it ends on, or the same one when none clashes.
 */
export function apartFrom(nation: Player['nation'], others: readonly Player['nation'][]): Player['nation'] {
  let at = nation
  for (let tries = 0; tries < NATIONS && others.includes(at); tries++) at = (at + 1) % NATIONS
  return at
}
