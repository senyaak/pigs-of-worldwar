// PHASE 002 (domain) — WHICH KEY DOES WHAT IN A BATTLE: the sixteen bindings
// in force, by the action each is to the battle (renderer input/bindings.ts),
// and the menus' own keys, which no binding moves (input/actions.ts).
//
// `[exe]`, the disasm repo: `frontend/control-bindings.md` — the defaults
// 0x482340 writes for a new team (called from the team's constructor,
// 0x45DC30) and the live block `[0x5208D8]` the battle reads
// (0x485CB9..0x485CFE); `frontend/battle-input-bits.md`;
// `frontend/escape-and-pause.md`.

import { expect, test } from '@playwright/test'

import { KEY_DEFAULTS, defaultBindings, storeKey } from '../src/lib/game/controlBindings'
import { ACTIONS, DEBUG_ACTIONS, MENU_BINDINGS } from '../src/renderer/src/input/actions'
import type { Action } from '../src/renderer/src/input/actions'
import { anyKey, battleKeys, bindings } from '../src/renderer/src/input/bindings'
import { SCAN_CODES } from '../src/renderer/src/input/scanCodes'

/** What a press of this key is to the battle. */
const key = (code: string): readonly Action[] => battleKeys({ code })

test.beforeEach(() => {
  Object.assign(bindings, defaultBindings())
})

test.describe('R1 the defaults', () => {
  /** Word by word as 0x482345..0x4823C9 writes the keys, and the rows of
   * CONTROLLER SETUP that name what each does (0x4D3010). */
  const DEFAULTS: readonly [string, Action][] = [
    ['ArrowUp', 'walkForward'], // exe: word 0, FORWARD, UP
    ['ArrowDown', 'walkBack'], // exe: word 1, BACK, DOWN
    ['ArrowLeft', 'turnLeft'], // exe: word 2, LEFT
    ['ArrowRight', 'turnRight'], // exe: word 3, RIGHT
    ['Backspace', 'action'], // exe: word 4, ACTION // CANCEL, BACKSPACE
    ['Space', 'fire'], // exe: word 5, FIRE // SELECT, SPACE
    ['ShiftRight', 'jump'], // exe: word 6, JUMP, R.SHIFT
    ['Enter', 'skills'], // exe: word 7, WEAPONS MENU, RETURN
    ['ControlRight', 'aimMode'], // exe: word 8, AIM // LOOK, R.CTRL
    ['Numpad7', 'idle'], // exe: word 9, KEYPAD 7 — nothing of its own
    ['PageDown', 'aimDown'], // exe: word 10, ANGLE DOWN, PAGE DOWN
    ['PageUp', 'aimUp'], // exe: word 11, ANGLE UP, PAGE UP
    ['NumpadDivide', 'aimMode'], // exe: word 12, KEYPAD / — AIM // LOOK again
    ['NumpadMultiply', 'idle'], // exe: word 13, KEYPAD * — nothing of its own
    ['Escape', 'pause'], // exe: word 14, PAUSE, ESC
    ['NumpadDecimal', 'idleOwnTurn'] // exe: word 15, KEYPAD . (0x490315..0x490325)
  ]

  test('each of the sixteen words answers its own key', { tag: '@nodata' }, () => {
    expect(DEFAULTS.map(([code]) => SCAN_CODES.get(code))).toEqual(KEY_DEFAULTS)
    // PAGE UP is the network battle's chat key too, the test below.
    for (const [code, action] of DEFAULTS) {
      expect(key(code), code).toEqual(code === 'PageUp' ? [action, 'chatLine'] : [action])
    }
  })

  test('R3 every other key is bound to nothing: C, G, F11 and F12 among them', { tag: '@nodata' }, () => {
    // exe: 0x482340 writes sixteen keys and no more.
    const bound = DEFAULTS.map(([code]) => code)
    const others = [...SCAN_CODES.keys()].filter((code) => !bound.includes(code))
    expect(others).toEqual(expect.arrayContaining(['KeyC', 'KeyG', 'KeyW', 'KeyR', 'F11', 'F12']))
    for (const code of others) expect(key(code), code).toEqual([])
    // …and none of the remake's own tools is reached by a battle's key.
    const given = DEFAULTS.flatMap(([code]) => key(code))
    for (const tool of DEBUG_ACTIONS) expect(given).not.toContain(tool)
  })
})

test.describe('the bindings in force', () => {
  test('a key rebound on CONTROLLER SETUP is answered, and the one it replaced is not', { tag: '@nodata' }, () => {
    // exe: 0x42E1F5 writes the live block `[0x5208D8]`, and the battle reads
    // its keys out of it. Row 6 is JUMP (0x4D3010), KeyJ is scan code 0x24.
    storeKey(bindings, 6, 0x24)
    expect(key('KeyJ')).toEqual(['jump'])
    expect(key('ShiftRight')).toEqual([])
  })

  test('a key another row held changes places with it', { tag: '@nodata' }, () => {
    // exe: 0x42E1F5..0x42E240 — FIRE (row 5) takes RETURN, WEAPONS MENU's.
    storeKey(bindings, 5, 0x1c)
    expect(key('Enter')).toEqual(['fire'])
    expect(key('Space')).toEqual(['skills'])
  })

  test('PAGE UP is the chat key whatever it is bound to, and no other key is', { tag: '@nodata' }, () => {
    // exe: 0x45D8F2..0x45D918 — DirectInput's key 0xC9 asked for by itself,
    // beside the sixteen words. ANGLE UP (row 10) goes to KeyJ here.
    storeKey(bindings, 10, 0x24)
    expect(key('PageUp')).toEqual(['chatLine'])
    expect(key('KeyJ')).toEqual(['aimUp'])
  })

  test('one key can hold two words, and does both', { tag: '@nodata' }, () => {
    // exe: 0x42E215..0x42E223 — the swap passes word 12 over, so FORWARD on
    // KEYPAD / leaves it AIM // LOOK too; 0x45D74C..0x45D8EB tests each word
    // by itself.
    storeKey(bindings, 0, 0xb5)
    expect(key('NumpadDivide')).toEqual(['walkForward', 'aimMode'])
  })
})

test.describe('the menus', () => {
  test('R2 RETURN is its own key, BACKSPACE goes back and ESC is its own key; no letter and no SPACE', { tag: '@nodata' }, () => {
    // exe: the window procedure's byte map 0x47F08C into 0x47F06C — the four
    // arrows, RETURN, BACKSPACE (0x42D790) and ESC (0x47ECC0). F1 is the
    // remake's own tool, the asset browsers.
    expect(MENU_BINDINGS).toEqual({
      ArrowUp: 'menuUp',
      ArrowDown: 'menuDown',
      ArrowLeft: 'menuLeft',
      ArrowRight: 'menuRight',
      Enter: 'menuReturn',
      Backspace: 'menuBack',
      Escape: 'menuEscape',
      F1: 'assets'
    })
  })

  test('the pages of a mission turn on any key at all, but not on one pressed with ALT', { tag: '@nodata' }, () => {
    // exe: 0x47EBAD → 0x47ED8B raises the latch `[0x520840]` on every key-down
    // while no menu is up (`pigmap/films.md`).
    expect(anyKey({ altKey: false })).toEqual(['menuSelect'])
    // …one pressed with ALT is the system's key-down and not that one.
    expect(anyKey({ altKey: true })).toEqual([])
  })
})

test('every action a binding names exists', { tag: '@nodata' }, () => {
  for (const code of SCAN_CODES.keys()) {
    for (const action of key(code)) expect(ACTIONS).toContain(action)
  }
})
