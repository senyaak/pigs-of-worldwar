// PHASE 001 (input) — RETURN'S CLICK on the front end (#817): `click3` at 60
// after a select that came to something, for the key alone
// (renderer/src/input/returnKey.ts), and what the screens that need no canvas
// answer their select with. The other screens are `e2e/001/return-click.spec.ts`.
//
// Every value is the exe's, read in `frontend/return-click.md` (the disasm
// repo), and cited beside its assertion.

import { expect, test } from '@playwright/test'

import type { Bank } from '../src/renderer/src/audio/bank'
import type { Controller } from '../src/renderer/src/input/controller'
import type { PromoteResult } from '../src/renderer/src/ui/pigMenu'
import { Provider } from '../src/lib/game/network/wire'

const page = globalThis as unknown as Record<'window' | 'document', unknown>
let kept: Pick<typeof page, 'window' | 'document'>
let pads: unknown[] = []
/** Takes the test's RETURN off the controller, which the module keeps. */
let unbind = (): void => {}

/** A page with the canvases a screen asks for and nothing drawn on them. */
function blankPage(net: object): void {
  page.window = Object.assign(new EventTarget(), { api: { net } })
  page.document = Object.assign(new EventTarget(), {
    getElementById: () => Object.assign(new EventTarget(), { width: 0, height: 0, getContext: () => null })
  })
}

test.beforeEach(() => {
  kept = { window: page.window, document: page.document }
  pads = []
  Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads })
  blankPage({})
})
test.afterEach(async () => {
  pads = []
  const { probePad } = await import('../src/renderer/src/input/pad')
  probePad()
  unbind()
  unbind = () => {}
  delete (navigator as unknown as { getGamepads?: unknown }).getGamepads
  page.window = kept.window
  page.document = kept.document
})

interface Keyed {
  controller: Controller
  /** RETURN, and the pad's button 1 let go again. */
  key: () => void
  pad: () => void
  /** Every sound in order, each at its level. */
  heard: string[]
  /** A bank that says what it is asked for. */
  bank: Bank
}

/** RETURN and the pad on a controller, wired as main.ts does: a fresh one, or
 * the app's, which the screens listen to. */
async function keyed(of: 'fresh' | 'app' = 'fresh'): Promise<Keyed> {
  const { controller: app, createController } = await import('../src/renderer/src/input/controller')
  const { bindReturnKey } = await import('../src/renderer/src/input/returnKey')
  const controller = of === 'app' ? app : createController()
  const { SILENT } = await import('../src/renderer/src/audio/bank')
  const { createMenuPad } = await import('../src/renderer/src/input/menuPad')
  const { probePad } = await import('../src/renderer/src/input/pad')
  const heard: string[] = []
  const say = (name: string, gain = 1): void => void heard.push(`${name} ${Math.round(100 * gain)}`)
  const bank: Bank = {
    ...SILENT,
    play(name, options = {}) {
      say(name, options.gain)
      return SILENT.play(name)
    }
  }
  unbind = bindReturnKey(controller, ({ name, gain }) => say(name, gain))
  const button = { pressed: false }
  pads = [{ connected: true, axes: [0, 0], buttons: [button, ...Array.from({ length: 31 }, () => ({ pressed: false }))] }]
  probePad()
  const poll = createMenuPad({
    screen: () => ({ capturing: false, controllerSetup: false }),
    held: () => false,
    capture: () => {},
    press: controller.tap
  })
  return {
    controller,
    heard,
    bank,
    key: () => void controller.tap('menuReturn'),
    pad: () => {
      button.pressed = true
      poll.pass()
      button.pressed = false
      poll.pass()
    }
  }
}

test.describe('R1 the key', () => {
  test('WHEN RETURN selects and it comes to something THEN click3 plays at 60, after the select\'s own sounds', { tag: '@nodata' }, async () => {
    const { controller, heard, bank, key } = await keyed()
    let answer = true
    controller.onAction((action) => {
      if (action !== 'menuSelect') return
      bank.play('INDU006', { gain: 0.5 })
      return answer
    })
    key()
    // exe: frontend/return-click.md, 0x47EC51..0x47EC5D — entry 13 at 0x3C = 60,
    // called after the select has returned.
    expect(heard).toEqual(['INDU006 50', 'CLICK3 60'])
    // exe: 0x47EC51..0x47EC53 — an answer of 0 returns with no sound.
    heard.length = 0
    answer = false
    key()
    expect(heard).toEqual(['INDU006 50'])
  })

  test('WHEN the pad selects THEN the same row is chosen and nothing clicks', { tag: '@nodata' }, async () => {
    const { controller, heard, key, pad } = await keyed()
    let chosen = 0
    controller.onAction((action) => {
      if (action !== 'menuSelect') return
      chosen++
      return true
    })
    // exe: 0x4183AB..0x4183B3 — the pad's select drops the answer.
    pad()
    expect(chosen).toBe(1)
    expect(heard).toEqual([])
    key()
    expect(chosen).toBe(2)
    expect(heard).toEqual(['CLICK3 60'])
  })

  test('WHEN the select hands the view over THEN its answer still clicks', { tag: '@nodata' }, async () => {
    const { controller, heard, key } = await keyed()
    controller.onAction((action) => {
      if (action !== 'menuSelect') return
      controller.stopDispatch()
      return true
    })
    controller.onAction((action) => {
      if (action === 'menuSelect') throw new Error('the screen arriving heard the press that opened it')
    })
    key()
    expect(heard).toEqual(['CLICK3 60'])
  })
})

test.describe('R1 the pig menu, record 19', () => {
  const GRUNT = 0
  /** A class with one way up, and the HERO, who has none (lib/game/ranks.ts). */
  const GUNNER = 1
  const HERO = 14

  /** The menu open on a pig of `rank`, whose PROMOTE comes out as `result`. */
  async function menu(rank: number, result: PromoteResult, down = 0): Promise<Keyed> {
    const it = await keyed()
    const { SQUAD_PIG_MENU, initPigMenu } = await import('../src/renderer/src/ui/pigMenu')
    const { controller } = it
    const box = initPigMenu(SQUAD_PIG_MENU, {
      onSwap: () => {},
      onRename: () => {},
      promotion: { promote: () => result, onSpent: () => {}, onCareer: () => {} }
    })
    box.use(it.bank)
    controller.onAction((action) => box.handle(action))
    box.open(0, rank)
    for (let row = 0; row < down; row++) controller.tap('menuDown')
    it.heard.length = 0
    return it
  }

  test('PROMOTE clicks but where a GRUNT is too poor for his four ways', { tag: '@nodata' }, async () => {
    const { promotionsFrom } = await import('../src/lib/game/ranks')
    expect([GRUNT, GUNNER, HERO].map((rank) => promotionsFrom(rank).length)).toEqual([4, 1, 0])

    // exe: 0x42BE6E..0x42BE7A — four ways, too dear: Crunch at 100, the action 0.
    const poor = await menu(GRUNT, { kind: 'refused' })
    poor.key()
    expect(poor.heard).toEqual(['CRUNCH 100'])
    // exe: 0x42BDDE → 0x42C095 — one way, too dear: Crunch, the action stays 10.
    const dear = await menu(GUNNER, { kind: 'refused' })
    dear.key()
    expect(dear.heard).toEqual(['CRUNCH 100', 'CLICK3 60'])
    // exe: 0x42BE44 — a HERO's PROMOTE does nothing and answers 10.
    const hero = await menu(HERO, { kind: 'none' })
    hero.key()
    expect(hero.heard).toEqual(['CLICK3 60'])
    // exe: 0x42BE2E..0x42BE3F — one way, paid: Promo at 80, the action 10.
    const paid = await menu(GUNNER, { kind: 'promoted', cost: 2 })
    paid.key()
    expect(paid.heard[0]).toBe('PROMO 80')
    expect(paid.heard.at(-1)).toBe('CLICK3 60')
    // exe: 0x42BE87 — four ways, affordable: CAREER PATH, the action 3.
    const career = await menu(GRUNT, { kind: 'career' })
    career.key()
    expect(career.heard.at(-1)).toBe('CLICK3 60')
  })

  test('SWAP POSITION is its steam alone, RENAME clicks', { tag: '@nodata' }, async () => {
    // exe: 0x42C7F7..0x42C829 — steam1 at 100, and the answer is 0.
    const swap = await menu(GRUNT, { kind: 'none' }, 1)
    swap.key()
    expect(new Set(swap.heard)).toEqual(new Set(['STEAM1 100']))
    // exe: 0x42C6D4 — RENAME is action 3.
    const rename = await menu(GRUNT, { kind: 'none' }, 2)
    rename.key()
    expect(rename.heard.at(-1)).toBe('CLICK3 60')
  })
})

test.describe('R1 the network screens', () => {
  test('NETWORK: CONNECT clicks going on to the games, not opening the address entry', { tag: '@nodata' }, async () => {
    blankPage({ connections: async () => [Provider.TcpIp, Provider.Ipx], connect: async () => {} })
    const { controller, key, heard } = await keyed('app')
    const { initConnectScreen } = await import('../src/renderer/src/ui/network/connectScreen')
    const connect = initConnectScreen({ onConnected: () => {}, onBack: () => {}, onEscape: () => {} })
    connect.enter()
    try {
      await expect.poll(() => connect.labels()).toHaveLength(2)
      // exe: 0x42E92A..0x42E94F — TCP/IP with no address: the entry, and 0.
      key()
      expect(connect.entering()).toBe(true)
      expect(heard).toEqual([])
      connect.type('\b')
      // exe: 0x42E95A, 0x42E96A — IPX goes on to record 48.
      controller.tap('menuDown')
      key()
      expect(heard).toEqual(['CLICK3 60'])
    } finally {
      connect.leave()
    }
  })

  test('NETWORK: GAMES clicks on a game joined or hosted, not on a hosting that failed', { tag: '@nodata' }, async () => {
    let hosts = true
    let asked = 0
    blankPage({
      search: async () => [{ name: 'A' }],
      join: async () => {},
      host: async () => {
        asked++
        return hosts
      }
    })
    // The failed hosting's Crunch waits for the front end's bank, which never
    // comes here: what is asked is whether the click does.
    const never = (): Promise<never> => new Promise(() => {})
    Object.assign((page.window as { api: object }).api, {
      loadSoundBank: never,
      loadFrontendImages: never,
      loadGameText: never,
      loadFont: never
    })
    const { controller, key, heard } = await keyed('app')
    const { initGamesScreen } = await import('../src/renderer/src/ui/network/gamesScreen')
    let hosted = 0
    const screen = initGamesScreen({
      addressConfirmed: () => true,
      onJoined: () => {},
      onHosted: () => hosted++,
      onBack: () => {},
      onEscape: () => {}
    })
    screen.enter()
    try {
      await expect.poll(() => screen.searching()).toBe(false)
      expect(screen.labels()).toHaveLength(2)
      // exe: 0x42E841, 0x42E85F — a session row joins, 1.
      key()
      expect(heard).toEqual(['CLICK3 60'])
      heard.length = 0
      controller.tap('menuDown')
      // exe: 0x42E841, 0x42E8A7 — the last row hosts, 1.
      key()
      await expect.poll(() => heard).toEqual(['CLICK3 60'])
      expect(hosted).toBe(1)
      heard.length = 0
      hosts = false
      // exe: 0x42E878..0x42E89B — the hosting failed: the action is 0 again.
      // The pad's select after it is answered after it, so RETURN's is in by then.
      key()
      expect(await controller.tap('menuSelect')).toBe(false)
      expect(asked).toBe(3)
      expect(hosted).toBe(1)
      expect(heard).toEqual([])
    } finally {
      screen.leave()
    }
  })
})
