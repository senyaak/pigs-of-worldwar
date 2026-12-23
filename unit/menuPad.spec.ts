// PHASE 001 (input) — A JOYSTICK IN THE MENUS (#949): the rule
// (lib/game/menuPad.ts), its way in from the browser's pad
// (renderer/src/input/menuPad.ts, pad.ts), and the two network screens whose
// keys are locked and whose pad is not.
//
// Every value is the exe's, read in `frontend/pad-menu-poll.md` (the disasm
// repo), and cited beside its assertion. The pad comes in where a real one does:
// the browser's `getGamepads`. That a press moves a menu on the screen is
// `e2e/001/pad-menus.spec.ts`.

import { expect, test } from '@playwright/test'

import { PAD_DEFAULTS, defaultBindings, padBits, storePad } from '../src/lib/game/controlBindings'
import { captureRead, freshSetup, setupSelect } from '../src/lib/game/controllerSetup'
import { MenuPad, MenuPress } from '../src/lib/game/menuPad'
import type { MenuPadScreen } from '../src/lib/game/menuPad'
import { stepRow } from '../src/lib/game/network/lobby'
import { reopenEntry } from '../src/lib/game/network/address'
import { Provider, SaidKind } from '../src/lib/game/network/wire'
import type { Said } from '../src/lib/game/network/wire'
import type { Action } from '../src/renderer/src/input/actions'
import type { MenuPadHost, MenuPadPoll } from '../src/renderer/src/input/menuPad'

const MENU: MenuPadScreen = { capturing: false, controllerSetup: false }
const SETUP: MenuPadScreen = { capturing: false, controllerSetup: true }

/** The screen's JOY BUTTON n is DirectInput's button n − 1 (0x42DE80). */
const BUTTON_1 = 0
const BUTTON_5 = 4

/** A pad as the browser gives it: the stick's two axes and 32 buttons. */
class FakePad {
  readonly connected = true
  axes: [number, number] = [0, 0]
  readonly buttons = Array.from({ length: 32 }, () => ({ pressed: false }))

  hold(...down: number[]): void {
    this.buttons.forEach((button, index) => (button.pressed = down.includes(index)))
  }
}

const page = globalThis as unknown as Record<'window' | 'document', unknown>
let kept: Pick<typeof page, 'window' | 'document'>

/** What the browser lists. */
let plugged: FakePad[] = []

test.beforeEach(() => {
  kept = { window: page.window, document: page.document }
  plugged = []
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => plugged })
})
test.afterEach(async () => {
  // The pad picked goes with the test: the module outlives it in the worker.
  plugged = []
  const { probePad } = await import('../src/renderer/src/input/pad')
  probePad()
  delete (navigator as unknown as { getGamepads?: unknown }).getGamepads
  page.window = kept.window
  page.document = kept.document
})

/** The menus' poll over a pad plugged in before the main menu was entered. */
async function menus(over: Partial<MenuPadHost> = {}): Promise<{ pad: FakePad; poll: MenuPadPoll; heard: Action[] }> {
  const pad = new FakePad()
  plugged = [pad]
  const { probePad } = await import('../src/renderer/src/input/pad')
  const { createMenuPad } = await import('../src/renderer/src/input/menuPad')
  probePad()
  const heard: Action[] = []
  const poll = createMenuPad({
    screen: () => MENU,
    held: () => false,
    capture: () => {},
    press: (action) => heard.push(action),
    ...over
  })
  return { pad, poll, heard }
}

test('R1 WHEN button 1 or 5 is pressed THEN the menu selects or goes back', { tag: '@nodata' }, async () => {
  const { pad, poll, heard } = await menus()
  // exe: 0x418394, 0x4183B7 — bit 0x20 selects, 0x10 goes back; 0x482340 — by
  // default FIRE // SELECT is button index 0 and ACTION // CANCEL index 4.
  pad.hold(BUTTON_1)
  poll.pass()
  pad.hold()
  poll.pass()
  pad.hold(BUTTON_5)
  poll.pass()
  expect(heard).toEqual(['menuSelect', 'menuBack'])
})

test('R1 WHEN FIRE // SELECT is rebound to another button THEN that button selects', { tag: '@nodata' }, () => {
  // exe: 0x45DA47..0x45DB55 — a pad word with any button down gives its bit.
  const bindings = defaultBindings()
  // Row 5 is FIRE // SELECT; button index 9 is its new one.
  expect(storePad(bindings, 5, 1 << 9)).toBe(true)
  expect(new MenuPad().poll(padBits(bindings.pad, 1 << 9), MENU)).toBe(MenuPress.Select)
  expect(new MenuPad().poll(padBits(bindings.pad, 1 << BUTTON_1), MENU)).toBeNull()
})

test('R2 WHEN the stick or a button is held THEN it acts once until all is let go', { tag: '@nodata' }, async () => {
  const { pad, poll, heard } = await menus()
  // exe: 0x418376 — a poll acts only when the poll before read 0.
  pad.axes = [0, 1]
  for (let frame = 0; frame < 50; frame++) poll.pass()
  expect(heard).toEqual(['menuDown'])
  pad.axes = [0, 0]
  poll.pass()
  expect(heard).toEqual(['menuDown'])
  pad.axes = [0, -1]
  poll.pass()
  expect(heard).toEqual(['menuDown', 'menuUp'])
})

test('R2 WHEN the stick goes straight from down to up THEN nothing more acts', { tag: '@nodata' }, async () => {
  const { pad, poll, heard } = await menus()
  // exe: 0x418376 — the edge is on the whole word, not on a bit: no poll read 0
  // between the two.
  pad.axes = [0, 1]
  poll.pass()
  pad.axes = [0, -1]
  poll.pass()
  expect(heard).toEqual(['menuDown'])
})

test('R3 WHEN a button the menus ignore is held THEN no other push acts', { tag: '@nodata' }, async () => {
  const { pad, poll, heard } = await menus()
  // exe: 0x418394..0x4183EF — bits 0x40..0x8000 act on nothing; 0x418376 — and
  // still make the word not 0. By default they are JUMP, WEAPONS MENU, PAUSE…
  const ignored = PAD_DEFAULTS.slice(6).map((mask) => Math.log2(mask))
  expect(ignored).toHaveLength(10)
  for (const button of ignored) {
    pad.axes = [0, 0]
    pad.hold(button)
    poll.pass()
    pad.axes = [0, 1]
    poll.pass()
    pad.hold(button, BUTTON_1)
    poll.pass()
    expect(heard, `button index ${button}`).toEqual([])
    pad.axes = [0, 0]
    pad.hold()
    poll.pass()
  }
  // A button no word holds makes no bit, so it blocks nothing (0x45DA47).
  pad.hold(20)
  poll.pass()
  pad.hold(20, BUTTON_1)
  poll.pass()
  expect(heard).toEqual(['menuSelect'])
})

test('R3 WHEN the stick rests past the dead zone THEN the pad is dead in the menus', { tag: '@nodata' }, async () => {
  const { pad, poll, heard } = await menus()
  // exe: 0x45DA0B..0x45DA43, 0x45D953..0x45D981 — strictly inside ±2048 of what
  // DirectInput reports the stick is still: past DirectInput's own dead zone of
  // half the travel, 0.52 reads as 1311 and 0.6 as 6553.
  pad.axes = [0.52, 0]
  poll.pass()
  pad.hold(BUTTON_1)
  poll.pass()
  expect(heard).toEqual(['menuSelect'])
  pad.hold()
  poll.pass()

  // exe: 0x418376 — the defect: past it, the first poll steps right and then
  // every other push falls on a word that was not 0.
  pad.axes = [0.6, 0]
  poll.pass()
  expect(heard).toEqual(['menuSelect', 'menuRight'])
  for (const button of [BUTTON_1, BUTTON_5]) {
    pad.hold(button)
    poll.pass()
    pad.hold()
    poll.pass()
  }
  pad.axes = [0.6, 1]
  poll.pass()
  expect(heard).toEqual(['menuSelect', 'menuRight'])
})

test('R4 WHEN the stick is pushed on a diagonal THEN the menu moves up or down only', { tag: '@nodata' }, () => {
  // exe: 0x4183C4..0x4183EF — up, down, left, right, in that order, one a poll.
  // The bits: 1 up, 2 down, 4 left, 8 right (0x45DA0B..0x45DA43).
  expect(new MenuPad().poll(1 | 4, MENU)).toBe(MenuPress.Up)
  expect(new MenuPad().poll(1 | 8, MENU)).toBe(MenuPress.Up)
  expect(new MenuPad().poll(2 | 4, MENU)).toBe(MenuPress.Down)
  expect(new MenuPad().poll(2 | 8, MENU)).toBe(MenuPress.Down)
  expect(new MenuPad().poll(4, MENU)).toBe(MenuPress.Left)
  expect(new MenuPad().poll(8, MENU)).toBe(MenuPress.Right)
})

test('R1 WHEN one press has several bits THEN SELECT goes before BACK and BACK before the stick', { tag: '@nodata' }, () => {
  // exe: 0x418394, 0x4183B7, 0x4183C4 — the order of the tests, one act a poll.
  expect(new MenuPad().poll(0x20 | 0x10 | 1, MENU)).toBe(MenuPress.Select)
  expect(new MenuPad().poll(0x10 | 1, MENU)).toBe(MenuPress.Back)
})

test('R5 WHEN any button is pressed THEN ESC never comes of it', { tag: '@nodata' }, async () => {
  const { pad, poll, heard } = await menus()
  // exe: 0x418394..0x4183EF — no bit gives ESC, PAUSE's 0x4000 included.
  for (let button = 0; button < 32; button++) {
    pad.hold(button)
    poll.pass()
    pad.hold()
    poll.pass()
  }
  // Two presses of 32 are the menus' (R1), and each is its action alone: the
  // click RETURN makes after a select is the key's (0x47EC51..0x47EC5D), and the
  // pad's select drops the answer it hangs on (0x4183AB..0x4183B3).
  expect(heard).toEqual(['menuSelect', 'menuBack'])
})

test('R5 WHEN button 1 is pressed on CONTROLLER SETUP THEN nothing happens', { tag: '@nodata' }, () => {
  // exe: 0x41839E — SELECT is not given on kind 15…
  expect(new MenuPad().poll(0x20, SETUP)).toBeNull()
  // …and falls through to the tests under it, so BACK or a direction in the
  // same press still acts (0x4183B7..0x4183EF).
  expect(new MenuPad().poll(0x20 | 0x10, SETUP)).toBe(MenuPress.Back)
  expect(new MenuPad().poll(0x20 | 2, SETUP)).toBe(MenuPress.Down)
  // It is a press all the same: what follows it while it is held is blocked.
  const pad = new MenuPad()
  pad.poll(0x20, SETUP)
  expect(pad.poll(0x20 | 2, SETUP)).toBeNull()
})

test('R3 WHEN CONTROLLER SETUP waits for a button THEN one pressed is bound, and none under a drifting stick', { tag: '@nodata' }, async () => {
  const bindings = defaultBindings()
  const setup = freshSetup()
  // Row 6, JUMP, armed by RETURN, which is up again.
  setup.lit = 6
  setup.latch = false
  setupSelect(setup)
  const { pad, poll, heard } = await menus({
    screen: () => ({ capturing: setup.armed, controllerSetup: true }),
    capture: () => void captureRead(setup, bindings, [], pressed())
  })
  const pressed = (): number => pad.buttons.reduce((mask, button, index) => (button.pressed ? mask | (1 << index) : mask), 0)
  // exe: 0x418376..0x41838B — the capture is reached only past the test of the
  // poll before, so with the stick resting off centre no button is taken…
  pad.axes = [1, 0]
  poll.pass()
  pad.hold(9)
  poll.pass()
  expect(setup.armed).toBe(true)
  pad.hold()
  pad.axes = [0, 0]
  poll.pass()
  // …and with it centred the button is JUMP's, and no menu hears any of it.
  pad.hold(9)
  poll.pass()
  expect(setup.armed).toBe(false)
  expect(bindings.pad[6]).toBe(1 << 9)
  expect(heard).toEqual([])
})

test('R2 WHEN NETWORK: GAMES searches THEN no poll is made, and a button still down after it acts', { tag: '@nodata' }, async () => {
  let searching = false
  const { pad, poll, heard } = await menus({ held: () => searching })
  // exe: 0x4605F9 — the search holds the front end's loop, the poll with it, so
  // the last word kept is the one before it (0x41836B, 0x418371).
  searching = true
  pad.hold(BUTTON_5)
  poll.pass()
  expect(heard).toEqual([])
  searching = false
  poll.pass()
  expect(heard).toEqual(['menuBack'])
})

test('R1 WHEN no pad answers THEN the menus hear nothing; the first one the browser shows is used at once', { tag: '@nodata' }, async () => {
  const { poll, heard } = await menus()
  const { probePad, watchFirstPad } = await import('../src/renderer/src/input/pad')
  // exe: 0x45D926 — with no pad found the word is always 0.
  plugged = []
  probePad()
  poll.pass()
  expect(heard).toEqual([])
  // exe: 0x426D4E..0x426D70 — a pad plugged in is found on the visit to the main
  // menu. The browser hides one until it is touched, so its first showing is
  // that visit's probe.
  const host = new EventTarget()
  page.window = host
  watchFirstPad()
  const pad = new FakePad()
  pad.hold(BUTTON_1)
  plugged = [pad]
  host.dispatchEvent(new Event('gamepadconnected'))
  poll.pass()
  expect(heard).toEqual(['menuSelect'])
})

test('R6 WHEN players have gone from the lobby THEN the light comes back by the exe\'s own steps', { tag: '@nodata' }, () => {
  // exe: 0x42A739..0x42A746, 0x42A8A9..0x42A8BA — less 1, plus the count when
  // negative; plus 1, less the count when it reaches it. The count follows the
  // players and the light does not (0x42EF46): on the fourth of four with two
  // gone, either way leads to the row past the last.
  expect(stepRow(3, 1, 2)).toBe(2)
  expect(stepRow(3, -1, 2)).toBe(2)
  expect(stepRow(2, -1, 2)).toBe(1)
})

test('R6 WHEN SELECT finds the address entry open THEN it is opened again with what was typed', { tag: '@nodata' }, () => {
  // exe: 0x42E92A..0x42E94F — the state is written again and the clock stamped;
  // the buffer 0x51ABD0 is not touched.
  expect(reopenEntry({ text: '10.0', openedAt: 100 }, 900)).toEqual({ text: '10.0', openedAt: 900 })
})

/** A page with the canvases a screen asks for and nothing drawn on them. */
function blankPage(): void {
  const connections = async (): Promise<Provider[]> => [Provider.TcpIp, Provider.Ipx]
  const host = Object.assign(new EventTarget(), { api: { net: { connections } } })
  page.window = host
  page.document = Object.assign(new EventTarget(), {
    getElementById: () => Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => null })
  })
}

test('R6 WHEN the lobby\'s typing has the keys THEN the pad still walks the light and goes back', { tag: '@nodata' }, async () => {
  blankPage()
  const { controller } = await import('../src/renderer/src/input/controller')
  const { initPlayersScreen } = await import('../src/renderer/src/ui/network/playersScreen')
  let backs = 0
  const lobby = initPlayersScreen({
    players: () => ['A', 'B', 'C'].map((name, id) => ({ id, name, side: null })),
    lamps: () => [true, true, true, false],
    ownSide: () => null,
    ownSlot: () => 0,
    hosting: () => true,
    log: () => [],
    onSend: () => {},
    onTab: () => {},
    onSelect: () => {},
    onBack: () => backs++
  })
  const { pad, poll } = await menus({ press: controller.tap })
  const press = (axes: [number, number], ...buttons: number[]): void => {
    pad.axes = axes
    pad.hold(...buttons)
    poll.pass()
    pad.axes = [0, 0]
    pad.hold()
    poll.pass()
  }
  lobby.enter()
  lobby.type('h')
  lobby.type('i')
  expect(lobby.selected()).toBe(0)
  // exe: 0x418394..0x4183EF — no test of the typing's lock, which the keys have
  // (0x47EC1B..0x47EC22); 0x42A8A9, 0x42A739 — the light wraps over the names.
  press([0, 1])
  expect(lobby.selected()).toBe(1)
  press([0, -1])
  press([0, -1])
  expect(lobby.selected()).toBe(2)
  // exe: 0x42E83A..0x42E9A5, 0x42AAE8, 0x42AC83 — SELECT, LEFT and RIGHT
  // choose nothing there.
  press([0, 0], BUTTON_1)
  press([1, 0])
  press([-1, 0])
  expect(lobby.selected()).toBe(2)
  expect(lobby.line()).toBe('hi')
  expect(backs).toBe(0)
  // exe: 0x42D90D..0x42D938 — BACK goes back, whatever is typed.
  press([0, 0], BUTTON_5)
  expect(backs).toBe(1)
  // exe: 0x42DD97 — the light is on the first row at every entry.
  lobby.leave()
  lobby.enter()
  expect(lobby.selected()).toBe(0)
})

test('R6 WHEN the address is being typed THEN the pad leaves the light and still goes back', { tag: '@nodata' }, async () => {
  blankPage()
  const { controller } = await import('../src/renderer/src/input/controller')
  const { initConnectScreen } = await import('../src/renderer/src/ui/network/connectScreen')
  let backs = 0
  const connect = initConnectScreen({ onConnected: () => {}, onBack: () => backs++, onEscape: () => {} })
  const { pad, poll } = await menus({ press: controller.tap })
  const press = (axes: [number, number], ...buttons: number[]): void => {
    pad.axes = axes
    pad.hold(...buttons)
    poll.pass()
    pad.axes = [0, 0]
    pad.hold()
    poll.pass()
  }
  connect.enter()
  try {
    // The connections are asked for as the screen comes up.
    await expect.poll(() => connect.labels()).toHaveLength(2)
    press([0, 0], BUTTON_1)
    expect(connect.entering(), 'SELECT on TCP/IP asks for the address').toBe(true)
    connect.type('1')
    // exe: 0x428137..0x428144 — the mover steps the row and the
    // selection-changed arm puts it back.
    press([0, 1])
    expect(connect.selected()).toBe(0)
    // exe: 0x42E92A..0x42E94F — SELECT opens the entry again, the address kept.
    press([0, 0], BUTTON_1)
    expect(connect.entering()).toBe(true)
    expect(connect.labels()[1]).toBe('1<')
    // exe: 0x42D88C..0x42D948 — BACK has no test of the entry; the keys do
    // (0x47EC0A..0x47EC15).
    expect(backs).toBe(0)
    press([0, 0], BUTTON_5)
    expect(backs).toBe(1)
  } finally {
    connect.leave()
  }
})

test('R6 WHEN button 1 is pressed in the lobby THEN the game\'s pass runs at once', { tag: '@nodata' }, async () => {
  blankPage()
  const said: Said[] = []
  let reads = 0
  const net = {
    state: async () => {
      reads++
      return { held: true, hosting: false, ownId: 1, players: [{ id: 0, name: 'A', side: null }, { id: 1, name: 'B', side: null }] }
    },
    say: async (one: Said) => void said.push(one),
    leave: async () => {},
    onEvent: () => {}
  }
  Object.assign(page.window as object, { api: { net } })
  const { controller } = await import('../src/renderer/src/input/controller')
  const { PollAt, createNetSession } = await import('../src/renderer/src/ui/network/session')
  const { initPlayersScreen } = await import('../src/renderer/src/ui/network/playersScreen')
  const session = createNetSession({
    teams: () => [],
    random: () => 0,
    sound: () => ({ mode: 1, master: 8, sfx: 8, voices: 1 }),
    onStart: () => {},
    onLost: () => {}
  })
  await session.begin()
  // As main.ts wires the two.
  const lobby = initPlayersScreen({
    players: session.players,
    lamps: session.lamps,
    ownSide: session.side,
    ownSlot: session.ownSlot,
    hosting: session.hosting,
    log: session.log,
    onSend: session.chat,
    onTab: () => {},
    onSelect: () => session.pollAt(PollAt.Players),
    onBack: () => {}
  })
  const { pad, poll } = await menus({ press: controller.tap })
  lobby.enter()
  try {
    const before = reads
    pad.hold(BUTTON_1)
    poll.pass()
    // exe: 0x42E7F9..0x42E804 — the next poll is stamped to now before any test
    // of the record; 0x42EF05..0x42F002, 0x42F0AE..0x42F0D8 — the pass: the
    // players read, READY sent, this machine's lamp lit.
    await expect.poll(() => session.lamps()).toEqual([false, true, false, false])
    expect(reads).toBe(before + 1)
    expect(said).toEqual([{ kind: SaidKind.Ready }])
  } finally {
    lobby.leave()
    session.leave()
  }
})

test('R6 WHEN SELECT is pressed on NETWORK: CONNECT THEN the connections are read again at once', { tag: '@nodata' }, async () => {
  blankPage()
  let reads = 0
  const connections = async (): Promise<Provider[]> => {
    reads++
    return [Provider.TcpIp, Provider.Ipx]
  }
  Object.assign(page.window as object, { api: { net: { connections } } })
  const { controller } = await import('../src/renderer/src/input/controller')
  const { initConnectScreen } = await import('../src/renderer/src/ui/network/connectScreen')
  const connect = initConnectScreen({ onConnected: () => {}, onBack: () => {}, onEscape: () => {} })
  const { pad, poll } = await menus({ press: controller.tap })
  connect.enter()
  try {
    await expect.poll(() => connect.labels()).toHaveLength(2)
    expect(reads).toBe(1)
    // exe: 0x42E7F9..0x42E804 — the stamp; 0x42F076..0x42F0AC — record 47's
    // pass. The press that opens the address entry, and the one that opens it
    // again, read them alike.
    for (const read of [2, 3]) {
      pad.hold(BUTTON_1)
      poll.pass()
      pad.hold()
      poll.pass()
      expect(connect.entering()).toBe(true)
      expect(reads).toBe(read)
    }
  } finally {
    connect.leave()
  }
})

/** The atlases the frontend's two letters come in, told apart by width. */
const LIGHT_ATLAS = 1
const PLAIN_ATLAS = 2

test('R6 WHEN the pad moves the lobby\'s light THEN that player\'s name is the one drawn in the light letters', { tag: '@nodata' }, async () => {
  // The picture is asked for here, not only the row: every letter the screen
  // blits, as the atlas it came out of and the point it went to.
  let blits: { atlas: number; x: number; y: number }[] = []
  let frame: ((now: number) => void) | null = null
  const browser = globalThis as unknown as Record<
    'ImageData' | 'createImageBitmap' | 'requestAnimationFrame' | 'cancelAnimationFrame',
    unknown
  >
  const { ImageData, createImageBitmap, requestAnimationFrame, cancelAnimationFrame } = browser
  const picture = (name: string, width: number): object => ({ name, width, height: 1, rgba: new Uint8Array(4 * width) })
  blankPage()
  Object.assign(page.window as object, {
    api: {
      loadSoundBank: async () => ({ ok: true, bank: { entries: [] } }),
      loadGameText: async () => ({ ok: true, strings: [] }),
      loadFrontendImages: async (names: string[]) => ({ ok: true, images: names.map((name) => picture(name, 9)) }),
      loadFont: async (name: string) => ({
        ok: true,
        font: {
          name,
          atlas: picture(name, name === 'chars2L' ? LIGHT_ATLAS : name === 'CHARS2' ? PLAIN_ATLAS : 3),
          table: { height: 16, space: 8, glyphs: Array.from({ length: 96 }, () => ({ x: 0, y: 0, width: 8, height: 16 })) }
        }
      })
    }
  })
  page.document = Object.assign(new EventTarget(), {
    getElementById: () =>
      Object.assign(new EventTarget(), {
        width: 0,
        height: 0,
        getContext: () => ({
          save: () => {},
          restore: () => {},
          translate: () => {},
          scale: () => {},
          // The nine-argument blit is a letter's or a nation tab's.
          drawImage: (image: { width: number }, ...at: number[]) => {
            if (at.length === 8) blits.push({ atlas: image.width, x: at[4], y: at[5] })
          }
        })
      })
  })
  Object.assign(browser, {
    ImageData: class {
      constructor(
        readonly data: Uint8ClampedArray,
        readonly width: number,
        readonly height: number
      ) {}
    },
    createImageBitmap: async (pixels: { width: number; height: number }) => ({ width: pixels.width, height: pixels.height }),
    requestAnimationFrame: (run: (now: number) => void) => {
      frame = run
      return 1
    },
    cancelAnimationFrame: () => {}
  })
  try {
    const { controller } = await import('../src/renderer/src/input/controller')
    const { initPlayersScreen } = await import('../src/renderer/src/ui/network/playersScreen')
    const { ItemKind, itemBoxes } = await import('../src/renderer/src/ui/itemBox')
    const lobby = initPlayersScreen({
      players: () => ['A', 'B', 'C'].map((name, id) => ({ id, name, side: null })),
      lamps: () => [true, true, true, false],
      ownSide: () => null,
      ownSlot: () => 0,
      hosting: () => false,
      log: () => [],
      onSend: () => {},
      onTab: () => {},
      onSelect: () => {},
      onBack: () => {}
    })
    const { pad, poll } = await menus({ press: controller.tap })
    await lobby.load()
    lobby.enter()
    let now = performance.now()
    /** The atlas each of the three names is drawn out of, in slot order. */
    const drawn = (): (number | undefined)[] => {
      blits = []
      if (frame === null) throw new Error('the lobby asked for no frame')
      now += 1000
      frame(now)
      return itemBoxes(ItemKind.Lobby)
        .slice(0, 3)
        .map((box) => blits.find((blit) => blit.y === box.y && blit.x >= box.x && blit.x < box.x + box.width)?.atlas)
    }
    // exe: 0x4296C8..0x4296F4 — the lit row in the light colour, the rest plain.
    expect(drawn()).toEqual([LIGHT_ATLAS, PLAIN_ATLAS, PLAIN_ATLAS])
    // exe: 0x42A8A9 — down, one name.
    pad.axes = [0, 1]
    poll.pass()
    expect(drawn()).toEqual([PLAIN_ATLAS, LIGHT_ATLAS, PLAIN_ATLAS])
    lobby.leave()
  } finally {
    Object.assign(browser, { ImageData, createImageBitmap, requestAnimationFrame, cancelAnimationFrame })
  }
})
