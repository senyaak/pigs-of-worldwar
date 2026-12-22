// THE BATTLE'S CHAT LINE (issue #719 R3, R4): what it takes and when it shuts
// (lib/game/network/battleLine.ts), where it is drawn (ui/hud/chatLine.ts), the
// key that opens it (input/battleInput.ts) and the characters it is typed with
// (ui/network/battleTyping.ts). That none of it leaves the machine is
// unit/networkLink.spec.ts's.
//
// Every value asserted is the exe's, cited beside it: `frontend/network-chat.md`
// § The battle, in the disasm repo.

import { test, expect } from '@playwright/test'

import { BATTLE_LINE_MOST, SHUT, battleLineShown, pageUp, typeBattleLine } from '../src/lib/game/network/battleLine'
import type { BattleLine } from '../src/lib/game/network/battleLine'
import type { Battle } from '../src/lib/game/battle'
import { CHAT_LINE_Y, drawChatLine } from '../src/renderer/src/ui/hud/chatLine'
import type { Controller } from '../src/renderer/src/input/controller'
import type { Font } from '../src/renderer/src/ui/font'
import type { SkillMenu } from '../src/renderer/src/ui/skillMenu'

const typed = (line: BattleLine, text: string): BattleLine => {
  let at = line
  for (const char of text) at = typeBattleLine(at, char)
  return at
}

test.describe('R3 the line', () => {
  test('Page Up opens it empty, and again shuts it and throws the text away', { tag: '@nodata' }, () => {
    // exe: 0x490293, 0x4902BA — each clears the text (0x497AC0).
    const open = pageUp(SHUT)
    expect(battleLineShown(open)).toBe('...')
    const some = typed(open, 'hello')
    expect(pageUp(some)).toBe(SHUT)
    expect(battleLineShown(pageUp(some))).toBeNull()
    expect(battleLineShown(pageUp(pageUp(some)))).toBe('...')
  })

  test('what is typed is shown as typed, and ... after it', { tag: '@nodata' }, () => {
    // exe: 0x45B80A..0x45B875 — the text, then `...` (0x4CFA50), and no
    // capitals made of it, which the lobby's box does (0x431D90).
    expect(battleLineShown(typed(pageUp(SHUT), 'Go Left!'))).toBe('Go Left!...')
  })

  test('it takes letters, digits and most marks; the slash and a few more do nothing', { tag: '@nodata' }, () => {
    // exe: the list 0x4D1A98, asked by `strchr` (0x480CD0).
    for (const char of 'azAZ09!"#$%&\'()*+,-.\\:;<=>?[]@ \t¡¿ÀÄÇÑÖÜß') expect(typed('', char), char).toBe(char)
    for (const char of '/^_`{|}~àöü\u001b') expect(typed('', char), char).toBe('')
  })

  test('it holds 123; BACKSPACE takes the last off, and on an empty line does nothing', { tag: '@nodata' }, () => {
    // exe: 0x497A56 — `cmp al, 0x7B; jb`.
    expect(BATTLE_LINE_MOST).toBe(123)
    expect(typed('', 'x'.repeat(130))).toBe('x'.repeat(123))
    // exe: 0x497A90.
    expect(typed('ab', '\b')).toBe('a')
    expect(typed('', '\b')).toBe('')
  })

  test('nothing is typed into a line that is shut', { tag: '@nodata' }, () => {
    // exe: 0x47EF9A..0x47EFC0 — the window asks `[game+0x43D]` first.
    expect(typed(SHUT, 'hello\r\b')).toBe(SHUT)
  })

  test('it is centred on the middle of the screen, the top of its letters at 240', { tag: '@nodata' }, () => {
    const drawn: { text: string; x: number; y: number }[] = []
    const font: Font = {
      name: 'BIG',
      height: 45,
      measure: (text) => 5 * text.length,
      draw: (_context, text, x, y) => void drawn.push({ text, x, y })
    }
    // exe: 0x45B838, 0x45B840 — the pen at (320, 240), alignment 4
    // (0x430E60): half the width, toward zero, to the left of it.
    drawChatLine({} as CanvasRenderingContext2D, font, 'abc...x', 640)
    expect(drawn).toEqual([{ text: 'abc...x', x: 320 - 17, y: 240 }])
    expect(CHAT_LINE_Y).toBe(240)
  })
})

test.describe('R4 the defect', () => {
  test('RETURN shuts the line and the text is gone, an empty one too', { tag: '@nodata' }, () => {
    // exe: 0x497AD0..0x497B38 — shut, the send's test failing (0x497ADC, the
    // pointer cleared at 0x42EDDC), and the text cleared.
    expect(typed('hello', '\r')).toBe(SHUT)
    expect(typed('', '\r')).toBe(SHUT)
    expect(pageUp(typed('hello', '\r'))).toBe('')
  })
})

/** The app's input layer hangs its controller on `window.pow` as it is
 * imported (input/controller.ts): Node is handed a window first. The value is
 * asked and not the key: a spec before this one in the worker may have put
 * `window` back as undefined. */
const withWindow = (): void => {
  if (globalThis.window === undefined) Object.assign(globalThis, { window: globalThis })
}

test.describe('R3 the keys', () => {
  const shutMenu: SkillMenu = {
    load: async () => {},
    open: () => false,
    toggle: () => false,
    close: () => {},
    move: () => {},
    chosen: () => null,
    selectable: () => false,
    icon: () => null,
    draw: () => {}
  }

  interface Polled {
    controller: Controller
    poll(): void
    turn: { ours: boolean }
    /** How often the chat key has reached the line. */
    keys(): number
    /** What was asked of the battle. */
    asked: string[]
  }

  /** The poll, over a battle that writes down whatever is asked of it. */
  const polled = async (): Promise<Polled> => {
    withWindow()
    const { createBattleInput } = await import('../src/renderer/src/input/battleInput')
    const { controller } = await import('../src/renderer/src/input/controller')
    controller.releaseAll()
    const asked: string[] = []
    const battle = new Proxy({} as Battle, {
      get: (_target, name) => {
        asked.push(String(name))
        return () => ({ computerTurn: false, ending: false })
      }
    })
    const turn = { ours: false }
    let keys = 0
    const input = createBattleInput({
      battle: () => battle,
      game: () => null,
      emit: () => {},
      skills: shutMenu,
      hold: () => {},
      up: () => true,
      drives: () => turn.ours,
      chatKey: () => {
        keys++
      },
      paused: () => false,
      togglePause: () => {},
      pauseVerb: () => {}
    })
    return { controller, poll: input.poll, turn, keys: () => keys, asked }
  }

  test('a press on another player\'s turn reaches the line once, held or not', { tag: '@nodata' }, async () => {
    const { controller, poll, keys, asked } = await polled()
    // exe: 0x490246..0x4902C6 — a fresh press, set now and clear on the last
    // pass.
    controller.press('chatLine')
    poll()
    poll()
    expect(keys()).toBe(1)
    controller.release('chatLine')
    controller.tap('chatLine')
    poll()
    expect(keys()).toBe(2)
    // exe: 0x45DB73..0x45DB95 — nothing else of the keyboard goes on to the
    // battle.
    controller.press('walkForward')
    controller.tap('fire')
    controller.tap('jump')
    controller.tap('pause')
    poll()
    expect(asked).toEqual([])
    controller.releaseAll()
  })

  test('on this machine\'s own turn it does nothing, then or later', { tag: '@nodata' }, async () => {
    const { controller, poll, keys, turn } = await polled()
    // exe: 0x490293, 0x490744 — opened and shut again in one pass.
    turn.ours = true
    controller.tap('chatLine')
    poll()
    turn.ours = false
    poll()
    expect(keys()).toBe(0)
  })

  test('a key types while the line is open, a bound one as well, and the key goes on', { tag: '@nodata' }, async () => {
    withWindow()
    const { listenBattleLine } = await import('../src/renderer/src/ui/network/battleTyping')
    const keyboard = new EventTarget()
    const before = window
    Object.assign(globalThis, { window: keyboard })
    let line: BattleLine = SHUT
    const seen: string[] = []
    try {
      listenBattleLine(() => ({
        chatShown: () => battleLineShown(line),
        chatType: (char) => {
          line = typeBattleLine(line, char)
        }
      }))
    } finally {
      Object.assign(globalThis, { window: before })
    }
    keyboard.addEventListener('keydown', (event) => seen.push((event as KeyboardEvent).key))
    const strike = (key: string, held: { ctrlKey?: boolean; altKey?: boolean; altGr?: boolean } = {}): boolean => {
      const event = Object.assign(new Event('keydown', { cancelable: true }), {
        key,
        ctrlKey: held.ctrlKey === true,
        altKey: held.altKey === true,
        metaKey: false,
        getModifierState: (name: string) => name === 'AltGraph' && held.altGr === true
      })
      keyboard.dispatchEvent(event)
      return event.defaultPrevented
    }
    // exe: 0x47EF9A..0x47EFC0 — the window's character, and only while the line
    // is open.
    expect(strike('a')).toBe(false)
    expect(line).toBe(SHUT)
    line = pageUp(line)
    for (const key of ['h', 'i', ' ', '7']) expect(strike(key)).toBe(true)
    expect(line).toBe('hi 7')
    // Not characters: the arrows, and a shortcut; ALTGR's are.
    strike('ArrowUp')
    strike('v', { ctrlKey: true })
    strike('@', { ctrlKey: true, altKey: true, altGr: true })
    expect(line).toBe('hi 7@')
    strike('Backspace')
    expect(line).toBe('hi 7')
    // exe: the key itself is DirectInput's too, whatever the window made of it.
    expect(seen).toContain(' ')
    strike('Enter')
    expect(line).toBe(SHUT)
  })
})
