// THE LOBBY'S CHAT: the log NETWORK: PLAYERS shows, and the whole box as it is
// printed (`frontend/network-chat.md` § The lobby: a line arriving, in the
// disasm repo).
//
// - The log is a ring of nine lines of which at most eight are kept
//   (0x42E510..0x42E547).
// - A message is headed `[NAME] ` and cut every 38 characters, wherever that
//   falls (0x42E580, read whole to 0x42E657).
// - The box prints every kept line, the oldest first, each with a new line
//   after it; a new line, `> ` and the typed line; the `<` when it shows; and
//   on the host a new line and PRESS TAB TO START (0x42E9D0, read whole to
//   0x42EAE2).
//
// Pure: a log and a message in, a log out; a log and a line in, the text out.

import type { NetPlayer } from './wire'
import { NAME_SHOWN } from './lobby'

/** The lines the box shows, the oldest first. */
export type ChatLog = readonly string[]
export const EMPTY_LOG: ChatLog = []

/** The most lines kept: the ring of nine always has one free, the one written
 * next (0x42E516, 0x42E52D..0x42E53B). */
export const LOG_MOST = 8
/** The characters a line holds (`cmp ecx, 0x26`, 0x42E5FE, 0x42E62A). */
export const LOG_WIDTH = 38
/** A name this long or longer is written over with one space: its length and
 * five is 38 or more (0x42E59D..0x42E5B4). */
export const NAME_TOO_LONG = 33
/** A `/`, the printer's escape, goes in no place past this one, so in neither
 * of a line's last two (`cmp ecx, 0x24; jg`, 0x42E60F..0x42E617). */
const SLASH = '/'
const SLASH_LAST_AT = 0x24

/** The byte after a name cut at sixteen: the player's type, 1, written over
 * the seventeenth (0x460D07..0x460D29). It counts in the line it stands in. */
const TYPE_BYTE = '\u0001'

/**
 * The name another machine's message is headed with: the player list's entry
 * (0x460FEF..0x460FF8), which keeps sixteen characters and the byte after
 * them. This machine's own message takes its name whole (`[net+0x2E8]`,
 * 0x460D60).
 */
export const heardName = (name: NetPlayer['name']): string =>
  name.length < NAME_SHOWN ? name : name.slice(0, NAME_SHOWN) + TYPE_BYTE

/** One message put in the log (0x42E580). */
export function addMessage(log: ChatLog, name: string, text: string): ChatLog {
  const lines: string[] = []
  let line = `[${name.length >= NAME_TOO_LONG ? ' ' : name}] `
  let at = 0
  do {
    while (line.length < LOG_WIDTH && at < text.length) {
      if (text[at] === SLASH && line.length > SLASH_LAST_AT) break
      line += text[at]
      at++
    }
    lines.push(line)
    line = ''
  } while (at < text.length)
  return [...log, ...lines].slice(-LOG_MOST)
}

/** Capitals as 0x431D90 makes them: a to z and nothing else. */
const capitals = (text: string): string => text.replace(/[a-z]/g, (letter) => letter.toUpperCase())

/** What the box holds besides its log. */
export interface ChatBox {
  log: ChatLog
  /** The line being typed. */
  typed: string
  /** Whether the `<` shows this pass. */
  marker: boolean
  /** PRESS TAB TO START on the host, null at a joiner's machine. */
  hostPrompt: string | null
}

/** The box as one text, `\n` a new line (0x42EA09..0x42EAC9). */
export function chatText({ log, typed, marker, hostPrompt }: ChatBox): string {
  const kept = log.map((line) => `${capitals(line)}\n`).join('')
  const typing = `\n> ${capitals(typed)}${marker ? '<' : ''}`
  return kept + typing + (hostPrompt === null ? '' : `\n${hostPrompt}`)
}
