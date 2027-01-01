// PHASE 001 (input) — THE KEYBOARD ON NAME ENTRY (#1317): A to Z and SPACE typed
// on the real screen (ui/nameScreen.ts) with no window and no art, the keys a
// page's key events through the session's own latch (input/keyboard.ts).
//
// Every value is the exe's, read in `frontend/name-entry-back.md` § A key of the
// keyboard and `frontend/pad-menu-poll.md` § Against the keyboard's route (the
// disasm repo), and cited beside its assertion.

import { expect, test } from '@playwright/test'

import type { Action } from '../src/renderer/src/input/actions'
import type { NameScreen, Naming } from '../src/renderer/src/ui/nameScreen'

const page = globalThis as unknown as Record<'window' | 'document', unknown>
const kept = { window: page.window, document: page.document }
/** The file's own window: the screen binds its keys to it, and the keyboard is
 * told to watch it (`watchKeyboard`), whichever spec loaded the modules first. */
const host = Object.assign(new EventTarget(), { api: {} })

const ENTER = 44

/** A key by its virtual key, as Chromium reports it. */
interface Key {
  code: string
  keyCode: number
  key?: string
  altKey?: boolean
  ctrlKey?: boolean
  repeat?: boolean
}
const letter = (capital: string): Key => ({ code: `Key${capital}`, keyCode: capital.charCodeAt(0) })
const SPACE: Key = { code: 'Space', keyCode: 0x20 }

const send = (kind: 'keydown' | 'keyup', key: Key): Event => {
  const event = Object.assign(new Event(kind, { cancelable: true }), { altKey: false, ctrlKey: false, repeat: false, ...key })
  host.dispatchEvent(event)
  return event
}
/** Pressed and let go; whether the screen took it. */
const press = (key: Key): boolean => {
  const { defaultPrevented } = send('keydown', key)
  send('keyup', key)
  return defaultPrevented
}

let screen: NameScreen
/** Every action the controller was given. */
const actions: Action[] = []
let unhook = (): unknown => undefined
let unwatch = (): void => {}

test.beforeAll(async () => {
  page.window = host
  page.document = Object.assign(new EventTarget(), {
    getElementById: () => Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => null })
  })
  const { watchKeyboard } = await import('../src/renderer/src/input/keyboard')
  const { controller } = await import('../src/renderer/src/input/controller')
  const { initNameScreen } = await import('../src/renderer/src/ui/nameScreen')
  // As `main.ts` does, before the screen binds its own.
  unwatch = watchKeyboard(host as unknown as Window)
  unhook = controller.onAction((action) => void actions.push(action))
  screen = initNameScreen({ onName: () => {}, onBack: () => {}, onEscape: () => {} })
  // exe: 0x47EB68..0x47EB6F — the session's first key-up arms the latch.
  send('keyup', SPACE)
})
test.beforeEach(() => {
  actions.length = 0
})
test.afterEach(() => screen.leave())
test.afterAll(() => {
  unhook()
  unwatch()
  Object.assign(page, kept)
})

const open = (which: Naming, old: string | null): void => {
  screen.use(which, old)
  screen.enter()
}

const SCREENS: { which: Naming; old: string | null; max: number }[] = [
  { which: 'team', old: 'PIGS', max: 13 },
  { which: 'pig', old: 'NOBBY', max: 7 },
  { which: 'code', old: null, max: 11 }
]
for (const { which, old, max } of SCREENS) {
  test(`#1317 R1, R2 ${which}: the keyboard's letters and SPACE are typed, the cursor on OK, and no control acts`, { tag: '@nodata' }, () => {
    open(which, old)
    // exe: 0x47EBDC..0x47EBFA, 0x42E440..0x42E4F8.
    for (const key of [letter('A'), SPACE, letter('Z')]) {
      expect(press(key)).toBe(true)
      expect(screen.selected()).toBe(ENTER)
    }
    expect(screen.typed()).toBe('A Z')
    // exe: 0x4C1F40 — the same limit as the grid's.
    for (let i = 0; i < max; i++) press(letter('B'))
    expect(screen.typed()).toBe('A Z' + 'B'.repeat(max - 3))
    // exe: 0x47EBFF — the window returns after the key: no menu key's arm.
    expect(actions).toEqual([])
  })
}

test('#1317 digits and the other keys type nothing, and a menu key stays one', { tag: '@nodata' }, () => {
  open('team', 'PIGS')
  // exe: 0x47EBE3..0x47EBF0 — below A, above Z and not SPACE: the key table.
  for (const key of [
    { code: 'Digit1', keyCode: 0x31 },
    { code: 'Minus', keyCode: 0xbd },
    { code: 'Numpad1', keyCode: 0x61 },
    // A WM_SYSKEYDOWN, which the window does not read here.
    { ...letter('A'), altKey: true }
  ]) {
    expect(press(key), key.code).toBe(false)
  }
  expect(screen.typed()).toBe('')
  expect(press({ code: 'ArrowLeft', keyCode: 0x25 })).toBe(true)
  expect(actions).toEqual(['menuLeft'])
})

test('#1317 the key is the virtual key: the layout\'s letter, a capital, and Latin on a Cyrillic layout', { tag: '@nodata' }, () => {
  open('team', 'PIGS')
  // exe: 0x47EBE3..0x47EBEB compares the message's virtual key with A..Z.
  press({ code: 'KeyY', keyCode: 0x5a, key: 'z' })
  press({ code: 'KeyF', keyCode: 0x46, key: '\u0430' })
  expect(screen.typed()).toBe('ZF')
})

test('#1317 one press a key-up: a key held types once, one pressed over it nothing', { tag: '@nodata' }, () => {
  open('team', 'PIGS')
  // exe: 0x47EB68..0x47EB7B — a key-down acts only once a key-up has armed it.
  send('keydown', letter('A'))
  send('keydown', { ...letter('A'), repeat: true })
  send('keydown', letter('B'))
  expect(screen.typed()).toBe('A')
  send('keyup', letter('A'))
  send('keydown', letter('C'))
  send('keyup', letter('C'))
  expect(screen.typed()).toBe('AC')
})

test('#1317 with the screen gone the letters are the next screen\'s again', { tag: '@nodata' }, () => {
  open('team', 'PIGS')
  press(letter('A'))
  screen.leave()
  const reached: string[] = []
  const hear = (event: Event): void => void reached.push((event as unknown as Key).code)
  host.addEventListener('keydown', hear)
  expect(press(letter('B'))).toBe(false)
  expect(press(SPACE)).toBe(false)
  host.removeEventListener('keydown', hear)
  expect(reached).toEqual(['KeyB', 'Space'])
  expect(screen.typed()).toBe('A')
})
