// THE LOBBY'S CHAT (issue #719 R1, R2): the log and how a message is cut into
// it (lib/game/network/chatLog.ts), the box as it is printed and broken into
// lines (ui/textFlow.ts), and who gets a line and when the log empties
// (ui/network/session.ts, on a network object of the spec's own).
//
// Every value asserted is the exe's, cited beside it: `frontend/network-chat.md`
// in the disasm repo.

import { test, expect } from '@playwright/test'

import { EMPTY_LOG, LOG_MOST, LOG_WIDTH, addMessage, chatText, heardName } from '../src/lib/game/network/chatLog'
import type { ChatLog } from '../src/lib/game/network/chatLog'
import { DEFAULT_STATES } from '../src/lib/game/generated/customLevel'
import { LevelSource } from '../src/lib/game/generated/launch'
import { SaidKind } from '../src/lib/game/network/wire'
import type { NetEvent, NetPlayer, Said, StartBlock, TeamRecord } from '../src/lib/game/network/wire'
import { FRONTEND_PITCH, flowText } from '../src/renderer/src/ui/textFlow'
import type { NetSession } from '../src/renderer/src/ui/network/session'

/** PLAY PEN picked off the host's list. */
const LISTED: StartBlock = {
  map: 'PLAY1',
  deathMatch: false,
  seed: 1,
  level: { source: LevelSource.Listed, code: '', states: DEFAULT_STATES }
}

test.describe('R1 the log', () => {
  test('a message is headed [NAME], the text after it on the same line', { tag: '@nodata' }, () => {
    // exe: 0x42E5C4..0x42E5E3 — `[%s] ` (0x4C0E94), the text following it.
    expect(addMessage(EMPTY_LOG, 'PEER', 'hello')).toEqual(['[PEER] hello'])
  })

  test('it is cut every 38 characters, wherever that falls, the head counted', { tag: '@nodata' }, () => {
    // exe: 0x42E5FE, 0x42E62A — a line takes characters while it holds fewer
    // than 0x26; 0x42E5BE — the lines after the first start at the left edge.
    expect(LOG_WIDTH).toBe(38)
    const text = 'abcdefghijklmnopqrstuvwxyz abcdefghijklmnopqrstuvwxyz abcdefghijklmnopqrstuvwxyz'
    const log = addMessage(EMPTY_LOG, 'PEER', text)
    // `[PEER] ` is 7, so 31 of the text go on the first line.
    expect(log).toEqual([`[PEER] ${text.slice(0, 31)}`, text.slice(31, 69), text.slice(69)])
    expect(log[0]).toHaveLength(38)
    expect(log[1]).toHaveLength(38)
    // A text that ends just as its line fills starts no empty one
    // (0x42E644..0x42E64D).
    expect(addMessage(EMPTY_LOG, 'PEER', 'x'.repeat(31))).toEqual([`[PEER] ${'x'.repeat(31)}`])
  })

  test('at most eight lines are kept, the oldest going first', { tag: '@nodata' }, () => {
    // exe: 0x42E510..0x42E547 — a ring of nine, the first one shown pushed on
    // when the one written next catches it up.
    expect(LOG_MOST).toBe(8)
    let log: ChatLog = EMPTY_LOG
    for (let at = 1; at <= 9; at++) log = addMessage(log, 'A', `${at}`)
    expect(log).toEqual(['[A] 2', '[A] 3', '[A] 4', '[A] 5', '[A] 6', '[A] 7', '[A] 8', '[A] 9'])
    // A message of three lines pushes three out, a part of one included.
    log = addMessage(log, 'A', 'x'.repeat(34 + 38 + 1))
    expect(log.slice(0, 5)).toEqual(['[A] 5', '[A] 6', '[A] 7', '[A] 8', '[A] 9'])
    expect(log).toHaveLength(8)
  })

  test('a name of 33 characters or more is one space', { tag: '@nodata' }, () => {
    // exe: 0x42E59D..0x42E5B4 — the length and five against 0x26.
    expect(addMessage(EMPTY_LOG, 'N'.repeat(32), 'hi')).toEqual([`[${'N'.repeat(32)}] hi`])
    expect(addMessage(EMPTY_LOG, 'N'.repeat(33), 'hi')).toEqual(['[ ] hi'])
  })

  test('a slash is kept off the last two places of a line', { tag: '@nodata' }, () => {
    // exe: 0x42E60F..0x42E617 — `/` past the place 0x24 ends the line before
    // it; at 0x24 itself, the third from the end, it goes in.
    const head = '[A] '
    expect(addMessage(EMPTY_LOG, 'A', `${'x'.repeat(33)}/y`)).toEqual([`${head}${'x'.repeat(33)}`, '/y'])
    expect(addMessage(EMPTY_LOG, 'A', `${'x'.repeat(32)}/y`)).toEqual([`${head}${'x'.repeat(32)}/y`])
  })

  test('another machine\'s name is headed as the player list holds it: sixteen characters', { tag: '@nodata' }, () => {
    // exe: 0x460FEF..0x460FF8 — the list's entry; 0x460CBF..0x460D29 — which
    // keeps sixteen, the type's byte 1 after them.
    expect(heardName('PEER')).toBe('PEER')
    expect(heardName('ABCDEFGHIJKLMNO')).toBe('ABCDEFGHIJKLMNO')
    expect(heardName('ABCDEFGHIJKLMNOPQRST')).toBe('ABCDEFGHIJKLMNOP\u0001')
  })
})

test.describe('R1 the box', () => {
  test('the log, then a line left empty, then > and the typed line in capitals and the <', { tag: '@nodata' }, () => {
    // exe: 0x42EA09..0x42EA44 — each kept line, capitals made of it (0x431D90),
    // and a new line; 0x42EA46..0x42EA79 — a new line, `> ` and the typed line;
    // 0x42EA7E..0x42EA9E — `<` while it shows.
    const log = addMessage(addMessage(EMPTY_LOG, 'Peer', 'hello, there'), 'Me', "what's up?")
    expect(chatText({ log, typed: 'not much', marker: true, hostPrompt: null })).toBe(
      "[PEER] HELLO, THERE\n[ME] WHAT'S UP?\n\n> NOT MUCH<"
    )
    expect(chatText({ log: EMPTY_LOG, typed: '', marker: false, hostPrompt: null })).toBe('\n> ')
    // exe: 0x431DA1..0x431DA9 — a to z and no other letter.
    expect(chatText({ log: ['é'], typed: '', marker: false, hostPrompt: null })).toBe('é\n\n> ')
  })

  test('on the host PRESS TAB TO START is under the typed line', { tag: '@nodata' }, () => {
    // exe: 0x42EAA3..0x42EAC9 — a new line and fetext 463.
    expect(chatText({ log: EMPTY_LOG, typed: 'go', marker: false, hostPrompt: 'PRESS TAB TO START' })).toBe(
      '\n> GO\nPRESS TAB TO START'
    )
  })

  test('a glyph that would pass the right edge starts the next line; a space is never asked', { tag: '@nodata' }, () => {
    // Every glyph 7 wide and 3 of tracking, a space 8 and 3 (0x430C28,
    // 0x4316B2).
    const font = { measure: (text: string): number => (text === ' ' ? 11 : 10 * text.length) }
    // exe: 0x4316F9..0x431729 — the pen and the glyph, without its tracking,
    // against the box: 3 glyphs end at 27.
    expect(flowText(font, 'abcdef', 27)).toEqual(['abc', 'def'])
    expect(flowText(font, 'abcdef', 26)).toEqual(['ab', 'cd', 'ef'])
    // exe: 0x4316B2..0x4316CB — a space moves the pen and returns first.
    expect(flowText(font, 'abc  d', 27)).toEqual(['abc  ', 'd'])
    expect(flowText(font, 'a\n\nb', 27)).toEqual(['a', '', 'b'])
    // exe: 0x431AD3..0x431AE4 — the font's 16 and the spacing of 1 (0x430C34).
    expect(FRONTEND_PITCH).toBe(17)
  })
})

test.describe('R2 who gets a line', () => {
  const OWN: NetPlayer = { id: 2, name: 'A NAME OF MORE THAN SIXTEEN', side: null }
  /** An army, of which the session reads nothing but that it is there. */
  const ARMY = { nation: 1, sound: { mode: 1, master: 8, sfx: 8, voices: 1 } } as TeamRecord
  const PEER: NetPlayer = { id: 1, name: 'PEER', side: ARMY }

  interface Table {
    session: NetSession
    said: Said[]
    /** What the network object hands the page. */
    hear(event: NetEvent): void
  }

  /** A joiner's session on a network object of the spec's own. */
  const joined = async (): Promise<Table> => {
    const said: Said[] = []
    let hear: (event: NetEvent) => void = () => {}
    const net = {
      state: async () => ({ held: true, hosting: false, ownId: OWN.id, players: [PEER, OWN] }),
      say: async (one: Said) => void said.push(one),
      setSide: async () => {},
      setOpen: async () => {},
      leave: async () => {},
      onEvent: (listener: (event: NetEvent) => void) => {
        hear = listener
      }
    }
    // The value and not the key: a spec before this one in the worker may have
    // put `window` back as undefined.
    if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
    Object.assign(window, { api: { net } })
    const { createNetSession } = await import('../src/renderer/src/ui/network/session')
    const session = createNetSession({ teams: () => [], random: () => 0, sound: () => ARMY.sound, onStart: () => {}, onLost: () => session.leave() })
    await session.begin()
    return { session, said, hear: (event) => hear(event) }
  }
  const line = (text: string): NetEvent => ({ kind: 'heard', from: PEER.id, said: { kind: SaidKind.Chat, text } })

  test('a line sent goes to the others and into this machine\'s own log, under its name whole', { tag: '@nodata' }, async () => {
    const { session, said } = await joined()
    session.chat('hello')
    // exe: 0x42ED6B — type 6 to everyone; 0x42ED7C..0x42ED82 — then its own
    // log, under `[net+0x2E8]`.
    expect(said).toEqual([{ kind: SaidKind.Chat, text: 'hello' }])
    expect(session.log()).toEqual(['[A NAME OF MORE THAN SIXTEEN] hello'])
  })

  test('a line heard is in the log whatever menu the player is on', { tag: '@nodata' }, async () => {
    // exe: 0x460FD0..0x461001 — the front end's arm asks for no record. This
    // session has never been told of NETWORK: PLAYERS.
    const { session, hear } = await joined()
    hear(line('are you there'))
    expect(session.log()).toEqual(['[PEER] are you there'])
  })

  test('a line that reaches a battle is dropped; the front end\'s log is as it was after it', { tag: '@nodata' }, async () => {
    // exe: 0x46106D — the battle's arm of the pump has nothing for type 6.
    const { session, hear } = await joined()
    session.setSide(ARMY)
    hear({ kind: 'players', players: [PEER, OWN] })
    hear(line('before'))
    hear({ kind: 'heard', from: PEER.id, said: { kind: SaidKind.Start, start: LISTED } })
    hear(line('during'))
    expect(session.log()).toEqual(['[PEER] before'])
    session.afterBattle()
    hear(line('after'))
    expect(session.log()).toEqual(['[PEER] before', '[PEER] after'])
  })

  test('the log empties when a game is joined, hosted, left or lost', { tag: '@nodata' }, async () => {
    // exe: 0x42E7A0 — with the lamps, on hosting, joining, leaving and losing.
    const { session, hear } = await joined()
    hear(line('one'))
    session.leave()
    expect(session.log()).toEqual([])
    await session.begin()
    hear(line('two'))
    expect(session.log()).toHaveLength(1)
    await session.begin()
    expect(session.log()).toEqual([])
    hear(line('three'))
    hear({ kind: 'lost' })
    expect(session.log()).toEqual([])
  })
})
