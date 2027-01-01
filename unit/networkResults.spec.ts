// PHASE 001 (frame) — ESC ON BATTLE RESULTS AFTER A NETWORK BATTLE, issue #1884:
// it closes the page as SPACE does, and nobody plays the battle again
// (ui/battleResults.ts, ui/resultsRoad.ts). `frontend/network-results-esc.md`
// in the disasm repo.
//
// No window: the key comes in at the page's own listener, the pad where the
// browser gives one, and the session is the game's own over a stand-in for the
// main process's network. What the two pages draw then is
// `e2e/001/battle-results.spec.ts`.

import { expect, test } from '@playwright/test'

import { NO_LEADER } from '../src/lib/game/battleResults'
import { defaultBindings } from '../src/lib/game/controlBindings'
import type { NetSession } from '../src/renderer/src/ui/network/session'

/** Where the player stands once the page has let go. */
enum Landing {
  Battle = 'the battle again',
  LevelSelect = 'the level select of one machine',
  HostLevelSelect = 'MULTI-PLAYER SELECT LEVEL, hosting',
  PlayerScreen = 'the PLAYER screen'
}

enum Machine {
  Host = 'the host',
  Joiner = 'a joiner',
  Alone = 'one machine'
}

enum Press {
  Space = 'SPACE',
  Escape = 'ESC',
  PadAction = 'the pad’s ACTION'
}

const browser = globalThis as unknown as Record<
  'window' | 'document' | 'ImageData' | 'createImageBitmap' | 'requestAnimationFrame' | 'cancelAnimationFrame',
  unknown
>
let kept: typeof browser

/** The page's next frame, as it asked the browser for it. */
let frame: ((now: number) => void) | null = null
/** The buttons down on the one pad there is. */
let held: number[] = []
/** Whether this machine's game is held and hosted, as the main process says. */
let game = { held: false, hosting: false }
/** Every time the host's game was opened or closed to joiners. */
let opened: boolean[] = []

test.beforeEach(() => {
  const { window, document, ImageData, createImageBitmap, requestAnimationFrame, cancelAnimationFrame } = browser
  kept = { window, document, ImageData, createImageBitmap, requestAnimationFrame, cancelAnimationFrame }
  frame = null
  held = []
  game = { held: false, hosting: false }
  opened = []
  const picture = (name: string): object => ({ name, width: 1, height: 1, rgba: new Uint8Array(4) })
  const pictures = async (names: string[]): Promise<object> => ({ ok: true, images: names.map(picture) })
  browser.window = Object.assign(new EventTarget(), {
    api: {
      loadDebriefImages: pictures,
      loadTims: () => pictures(['dbpill', 'small', 'big']),
      loadFont: async (name: string) => ({
        ok: true,
        font: { name, atlas: picture(name), table: { height: 12, space: 8, origin: { x: 0, y: 0 }, glyphs: [] } }
      }),
      loadGameText: async () => ({ ok: true, strings: [] }),
      net: {
        onEvent: () => {},
        state: async () => ({ ...game, ownId: game.held ? 1 : null, players: [] }),
        setOpen: async (open: boolean) => void opened.push(open)
      }
    }
  })
  const context = { imageSmoothingEnabled: false, drawImage: () => {} }
  browser.document = Object.assign(new EventTarget(), {
    getElementById: () => Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => context })
  })
  browser.ImageData = class {}
  browser.createImageBitmap = async () => ({})
  browser.requestAnimationFrame = (next: (now: number) => void) => {
    frame = next
    return 1
  }
  browser.cancelAnimationFrame = () => {
    frame = null
  }
  Object.defineProperty(navigator, 'getGamepads', {
    configurable: true,
    value: () => [
      {
        connected: true,
        axes: [0, 0],
        buttons: Array.from({ length: 32 }, (_, index) => ({ pressed: held.includes(index) }))
      }
    ]
  })
})
test.afterEach(async () => {
  // The pad picked goes with the test: the module outlives it in the worker.
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [] })
  const { probePad } = await import('../src/renderer/src/input/pad')
  probePad()
  delete (navigator as unknown as { getGamepads?: unknown }).getGamepads
  Object.assign(browser, kept)
})

type PageName = 'Skirmish' | 'DeathMatch'
const PAGES: readonly PageName[] = ['Skirmish', 'DeathMatch']

interface Left {
  landings: Landing[]
  session: NetSession
}

/** A page up on `machine` after its battle, left by `press`. With `lost` the
 * network game went while the battle was on. */
async function leave(page: PageName, machine: Machine, press: Press, lost = false): Promise<Left> {
  const { ResultsPage, initBattleResults } = await import('../src/renderer/src/ui/battleResults')
  const { leaveResults } = await import('../src/renderer/src/ui/resultsRoad')
  const { createNetSession } = await import('../src/renderer/src/ui/network/session')
  const { bindings } = await import('../src/renderer/src/input/bindings')
  const { probePad } = await import('../src/renderer/src/input/pad')
  Object.assign(bindings, defaultBindings())
  probePad()

  const network = machine !== Machine.Alone
  game = { held: network && !lost, hosting: machine === Machine.Host && !lost }
  const session = createNetSession({
    teams: () => [],
    random: () => 0,
    sound: () => {
      throw new Error('no army is asked for here')
    },
    onStart: () => {},
    onLost: () => {}
  })
  await session.begin()

  const landings: Landing[] = []
  const land = (at: Landing) => () => void landings.push(at)
  const screen = initBattleResults({
    onExit: (exit) =>
      leaveResults(exit, {
        session,
        again: land(Landing.Battle),
        toFrontend: (open) => open(),
        levelSelect: land(Landing.LevelSelect),
        hostLevelSelect: land(Landing.HostLevelSelect),
        playerScreen: land(Landing.PlayerScreen)
      })
  })
  screen.show(ResultsPage[page], { sides: [], outcome: NO_LEADER }, network)
  await screen.load()
  screen.enter()
  expect(landings, 'the page is up').toEqual([])

  if (press === Press.PadAction) held = [4] // JOY BUTTON 5, its default
  else {
    const code = press === Press.Space ? 'Space' : 'Escape'
    window.dispatchEvent(Object.assign(new Event('keydown', { cancelable: true }), { code, repeat: false }))
  }
  // …and a frame, in which the page polls the controls.
  frame?.(performance.now() + 1000)
  screen.leave()
  return { landings, session }
}

for (const page of PAGES) {
  for (const press of [Press.Escape, Press.PadAction, Press.Space]) {
    test(`R1 WHEN the host leaves ${page} by ${press} THEN it is on MULTI-PLAYER SELECT LEVEL, the game held`, { tag: '@nodata' }, async () => {
      const { landings, session } = await leave(page, Machine.Host, press)
      // exe: 0x4845B4, 0x485208 — the answer is 2 with the network flag set,
      // ESC or not; 0x4852AB — ACTION closes as ESC; 0x427207 — the host's
      // level list.
      expect(landings).toEqual([Landing.HostLevelSelect])
      expect(session.held()).toBe(true)
      // exe: 0x47E49F..0x47E4A1 — open to joiners again.
      expect(opened).toEqual([true])
    })

    test(`R1 WHEN a joiner leaves ${page} by ${press} THEN it is on the PLAYER screen, the game held`, { tag: '@nodata' }, async () => {
      const { landings, session } = await leave(page, Machine.Joiner, press)
      // exe: 0x4845B4, 0x485208, 0x4852AB; 0x42721D — the PLAYER screen.
      expect(landings).toEqual([Landing.PlayerScreen])
      expect(session.held()).toBe(true)
      expect(opened).toEqual([])
    })
  }

  test(`R1 WHEN the network game was lost during the battle THEN ESC on ${page} starts no battle either`, { tag: '@nodata' }, async () => {
    // exe: 0x4845B4, 0x485208 — the flag asked is [0x51ABC8], which a lost
    // session leaves at 1 (`frontend/network-results-esc.md`).
    const { landings } = await leave(page, Machine.Joiner, Press.Escape, true)
    expect(landings).not.toContain(Landing.Battle)
    expect(landings).toHaveLength(1)
  })

  test(`UNCHANGED: on one machine ESC and ACTION play again from ${page}, and SPACE is the level select`, { tag: '@nodata' }, async () => {
    // exe: 0x4845BD, 0x485211 — 0 for ESC with the flag clear; 0x47E70E.
    expect((await leave(page, Machine.Alone, Press.Escape)).landings).toEqual([Landing.Battle])
    expect((await leave(page, Machine.Alone, Press.PadAction)).landings).toEqual([Landing.Battle])
    held = []
    expect((await leave(page, Machine.Alone, Press.Space)).landings).toEqual([Landing.LevelSelect])
  })
}
