// PHASE 001 — the NETWORK screens: NETWORK: CONNECT (record 47), NETWORK: GAMES
// (48) and NETWORK: PLAYERS (49), issue #701, and the last one's chat, #719.
//
// The other machine is this spec's own process: it runs the remake's network
// object (src/main/net/network.ts) on the loopback, hosting a game the app
// joins, or joining the one the app hosts. The app is launched on the same
// loopback port (src/main/net/ipcNet.ts reads POW_NET_*). What each screen
// shows is the exe's (`frontend/network-connect.md`,
// `frontend/network-lobby.md`, `frontend/network-chat.md`, in the disasm repo); how the two machines reach
// each other is the remake's own (docs/netplay.md § Transport).

import { copyFileSync, existsSync } from 'node:fs'
import { userInfo } from 'node:os'
import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { PHASE_ENV, launchApp } from '../launch'
import type { Launched } from '../launch'
import { tap } from '../controller'
import { choose, engineSound, goBack, labels, selection, standing, voices } from '../menu'
import { createNetwork } from '../../src/main/net/network'
import type { Network } from '../../src/main/net/network'
import { Provider, SaidKind } from '../../src/lib/game/network/wire'
import type { NetEvent } from '../../src/lib/game/network/wire'
import type { SetUpSide } from '../../src/lib/game/multiPlayerSetup'
import { ABORTED } from '../../src/lib/game/battleResults'
import type { BattleResults } from '../../src/lib/game/battleResults'
import { LevelSource, launchFromStart } from '../../src/lib/game/generated/launch'

/** A port of the spec's own on the loopback, away from the unit specs' 47700s. */
const PORT = 47811
const LOOPBACK = '127.0.0.1'
const PEER = 'Peer'
/** exe: 0x429835, 0x431DA1..0x431DA9 — what the rows print: a to z in capitals. */
const inCapitals = (text: string): string => text.replace(/[a-z]/g, (letter) => letter.toUpperCase())
/** Where Play's screenshots are kept past the run (test-results/ is emptied). */
const SHOTS = process.env['POW_NET_SHOTS'] ?? ''

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** A battle's page to leave by, as e2e/001/battle-results.spec.ts puts one up. */
const RESULTS: BattleResults = {
  sides: [PEER, 'HOST'].map((name, nation) => ({
    name,
    nation,
    score: 0,
    pigs: [{ name: `${name} PIG`, kills: 0, friends: 0, bestTurn: 0, dealt: 0 }]
  })),
  outcome: ABORTED
}

/** The app, on the loopback. */
const launch = (): Promise<Launched> =>
  launchApp({
    envFile: PHASE_ENV,
    env: { POW_NET_PORT: String(PORT), POW_NET_BIND: LOOPBACK, POW_NET_BROADCAST: LOOPBACK }
  })

/** The other machine, and everything it has heard. */
function peer(): { network: Network; heard: NetEvent[] } {
  const heard: NetEvent[] = []
  const network = createNetwork({
    port: PORT,
    bind: LOOPBACK,
    broadcast: LOOPBACK,
    waitMs: 1500,
    user: PEER,
    onEvent: (event) => heard.push(event),
    report: (what, error) => {
      throw new Error(`the peer failed ${what}: ${String(error)}`)
    }
  })
  return { network, heard }
}

type NetPow = {
  pow: {
    netConnect: { type(char: string): void; entering(): boolean }
    netPlayers: { type(char: string): void; line(): string; log(): string[]; lamps(): boolean[] }
    sideScreen: { sides(): SetUpSide[] }
    results: { open(page: string, results: BattleResults): Promise<void> }
  }
}

/** Characters typed as the window's WM_CHAR would hand them. */
async function typeInto(page: Page, screen: 'netConnect' | 'netPlayers', text: string): Promise<void> {
  for (const char of text) {
    await page.evaluate(({ screen, char }) => (window as unknown as NetPow).pow[screen].type(char), { screen, char })
  }
}

const lamps = (page: Page): Promise<boolean[]> =>
  page.evaluate(() => (window as unknown as NetPow).pow.netPlayers.lamps())

const chatLog = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as NetPow).pow.netPlayers.log())

/** Every line of chat the peer has heard. */
const chatHeard = (heard: NetEvent[]): string[] =>
  heard.flatMap((event) => (event.kind === 'heard' && event.said.kind === SaidKind.Chat ? [event.said.text] : []))

/** The chat box's line `row` as it is drawn, as one number off its pixels: the
 * box stands at (179, 192) of 1024 × 820, a line is 17 (0x42E9E8, 0x431AC0). */
const chatRow = (page: Page, row: number): Promise<number> =>
  page.evaluate((at) => {
    const canvas = document.getElementById('netplayers-screen') as HTMLCanvasElement | null
    const context = canvas === null ? null : canvas.getContext('2d')
    if (context === null) throw new Error('no NETWORK: PLAYERS canvas')
    const { data } = context.getImageData(111, 112 + 17 * at, 426, 16)
    let print = 0
    for (let i = 0; i < data.length; i++) print = (print * 31 + data[i]) | 0
    return print
  }, row)

const shoot = async (page: Page, canvas: string, name: string): Promise<void> => {
  const path = test.info().outputPath(name)
  await page.locator(canvas).screenshot({ path })
  if (SHOTS !== '') copyFileSync(path, `${SHOTS}/${name}`)
}

/** Off the main menu onto NETWORK: CONNECT. */
async function toConnect(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await choose(page, 'NETWORK', 'multiPlayer')
  await expect(page.locator('#netconnect')).toBeVisible()
}

test('a game hosted elsewhere: the address, the games, the join, the army, the lobby, the loss', async () => {
  test.setTimeout(120_000)
  const other = peer()
  expect(await other.network.host(), 'the peer hosts on the loopback').toBe(true)
  const launched = await launch()
  const { page } = launched
  try {
    await toConnect(page)
    // exe: 0x42979F..0x429849 — the two connections as `- TCP/IP -` and
    // `- IPX -` (R1).
    await expect.poll(() => labels(page, 'netConnect')).toEqual(['- TCP/IP -', '- IPX -'])
    await shoot(page, '#netconnect-screen', 'net-connect.png')

    // exe: 0x42E92A..0x42E94F — TCP/IP with no address opens the entry: the
    // question, then the field and its `<` (R2).
    await choose(page, '- TCP/IP -', 'netConnect')
    await expect.poll(() => page.evaluate(() => (window as unknown as NetPow).pow.netConnect.entering())).toBe(true)
    expect((await labels(page, 'netConnect'))[1]).toBe('<')
    // exe: 0x47EC0A..0x47EC15 — no menu key while the entry is open; 0x42E6B6 —
    // only digits, dots, ENTER and BACKSPACE are taken.
    await tap(page, 'menuDown')
    await typeInto(page, 'netConnect', 'x1')
    expect((await labels(page, 'netConnect'))[1]).toBe('1<')
    // exe: 0x42E6E0..0x42E705 — BACKSPACE deletes, and on an empty field gives up.
    await typeInto(page, 'netConnect', '\b\b')
    expect(await page.evaluate(() => (window as unknown as NetPow).pow.netConnect.entering())).toBe(false)
    await expect(page.locator('#netconnect')).toBeVisible()

    await choose(page, '- TCP/IP -', 'netConnect')
    await typeInto(page, 'netConnect', `${LOOPBACK}`)
    expect((await labels(page, 'netConnect'))[1]).toBe(`${LOOPBACK}<`)
    await shoot(page, '#netconnect-screen', 'net-address.png')
    // exe: 0x42E739..0x42E75A — a good address is confirmed and the games list
    // opens on it (R2, R3).
    await typeInto(page, 'netConnect', '\r')
    await expect(page.locator('#netgames')).toBeVisible()
    // exe: 0x42976A..0x429792, 0x429835 — each game as `<user>'s Game` in
    // capitals, then `- HOST GAME -` (R3; #1580 R2).
    await expect.poll(() => labels(page, 'netGames')).toEqual(["PEER'S GAME", '- HOST GAME -'])
    await shoot(page, '#netgames-screen', 'net-games.png')

    // exe: 0x42E853..0x42E865 — a game chosen is joined, and the PLAYER screen
    // opens (R4).
    await choose(page, "PEER'S GAME", 'netGames')
    await expect(page.locator('#sides')).toBeVisible()
    await expect.poll(() => other.network.players().length, { message: 'the app in the peer\'s game' }).toBe(2)
    // exe: 0x428F18..0x428F58 — the PLAYER screen's last action reads START
    // GAME in a network game; it opens NETWORK: PLAYERS (0x42BF39..0x42BF4A, R5).
    await expect.poll(async () => (await labels(page, 'sideScreen'))[3]).toBe('START GAME')
    await choose(page, 'START GAME', 'sideScreen')
    await expect(page.locator('#netplayers')).toBeVisible()

    // exe: 0x460CBF..0x460D29 — the names in id order, the host first, cut at
    // 16, in capitals (0x429835, #1580 R1); the app's own lamp lit while it is
    // on this screen (R6).
    await expect.poll(() => labels(page, 'netPlayers')).toEqual(['PEER', inCapitals(userInfo().username.slice(0, 16))])
    await expect.poll(() => lamps(page)).toEqual([false, true, false, false])
    await expect
      .poll(() => other.heard.some((event) => event.kind === 'heard' && event.said.kind === SaidKind.Ready))
      .toBe(true)
    // exe: 0x461006..0x46103A — the peer's READY lights its slot.
    other.network.say({ kind: SaidKind.Ready })
    await expect.poll(() => lamps(page)).toEqual([true, true, false, false])
    // exe: 0x42ECF0 — letters typed make the line, shown in capitals (R8).
    await typeInto(page, 'netPlayers', 'hi there')
    expect(await page.evaluate(() => (window as unknown as NetPow).pow.netPlayers.line())).toBe('hi there')
    await shoot(page, '#netplayers-screen', 'net-players.png')

    // #719 R2 — exe: 0x42ED4D..0x42ED8A — ENTER sends the line, clears it, and
    // puts it in this machine's own log under its own name; R1 — 0x42E9D0 —
    // drawn from the box's first line down.
    const nothing = await chatRow(page, 0)
    await typeInto(page, 'netPlayers', '\r')
    expect(await page.evaluate(() => (window as unknown as NetPow).pow.netPlayers.line())).toBe('')
    await expect.poll(() => chatHeard(other.heard)).toEqual(['hi there'])
    const sent = `[${userInfo().username}] hi there`
    expect(await chatLog(page)).toEqual([sent])
    await expect.poll(() => chatRow(page, 0), { message: 'the line sent is drawn' }).not.toBe(nothing)
    // exe: 0x460FD0..0x461001 — a line heard goes under it. Its row is the
    // typed line's gap until then.
    const gap = await chatRow(page, 1)
    other.network.say({ kind: SaidKind.Chat, text: 'hello, who is there?' })
    await expect.poll(() => chatLog(page)).toEqual([sent, `[${PEER}] hello, who is there?`])
    await expect.poll(() => chatRow(page, 1), { message: 'the line heard is drawn' }).not.toBe(gap)
    await typeInto(page, 'netPlayers', 'hi there')

    // exe: 0x42ED92..0x42EDA0, 0x42D903..0x42D938 — BACKSPACE empties the line
    // and on an empty line goes back to the PLAYER screen, sending NOT READY.
    const before = other.heard.length
    await typeInto(page, 'netPlayers', '\b'.repeat('hi there'.length + 1))
    await expect(page.locator('#sides')).toBeVisible()
    await expect
      .poll(() =>
        other.heard.slice(before).some((event) => event.kind === 'heard' && event.said.kind === SaidKind.NotReady)
      )
      .toBe(true)

    // #719 R2 — exe: 0x460FD0 — a line that comes while the player is on the
    // PLAYER screen is there when he is back.
    other.network.say({ kind: SaidKind.Chat, text: 'come back' })
    await expect.poll(async () => (await chatLog(page)).length).toBe(3)
    await choose(page, 'START GAME', 'sideScreen')
    await expect(page.locator('#netplayers')).toBeVisible()
    expect((await chatLog(page))[2]).toBe(`[${PEER}] come back`)

    // exe: 0x4613D6..0x4613DF, 0x42EE18 — the game lost puts the player on
    // MULTI-PLAYER, whose BACK is the main menu (R8).
    other.network.leave()
    await expect(page.locator('#multiplayer')).toBeVisible()
    // #719 R2 — exe: 0x42E7A0 — the game lost empties the box.
    expect(await chatLog(page)).toEqual([])
    await goBack(page, 'multiPlayer')
    await expect(page.locator('#menu')).toBeVisible()
    expect(launched.errors).toEqual([])
  } finally {
    other.network.leave()
    await launched.app.close()
  }
})

test('a game hosted here: the level list, a joiner, TAB to the battle, back to the level list', async () => {
  test.setTimeout(120_000)
  const other = peer()
  const launched = await launch()
  const { page } = launched
  try {
    await toConnect(page)
    // exe: 0x42E95A..0x42E9A0 — IPX goes straight to the games list.
    await choose(page, '- IPX -', 'netConnect')
    await expect(page.locator('#netgames')).toBeVisible()
    await expect.poll(() => labels(page, 'netGames')).toEqual(['- HOST GAME -'])
    // exe: 0x42E878..0x42E8A7 — HOST GAME makes a game and opens the level list
    // (R4).
    await choose(page, '- HOST GAME -', 'netGames')
    await expect(page.locator('#levelselect')).toBeVisible()

    // The peer finds it over the local network's search and joins it.
    other.network.connect(Provider.Ipx, '')
    const found = await other.network.search()
    expect(found.map((game) => game.name)).toEqual([`${userInfo().username}'s Game`])
    expect(await other.network.join(found[0])).toBe(true)

    await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
    await choose(page, 'PLAY PEN', 'levelSelect')
    await expect(page.locator('#sides')).toBeVisible()
    await choose(page, 'START GAME', 'sideScreen')
    await expect(page.locator('#netplayers')).toBeVisible()
    await expect.poll(() => labels(page, 'netPlayers')).toEqual([inCapitals(userInfo().username.slice(0, 16)), 'PEER'])
    // exe: 0x42EB1E..0x42EB4A — TAB with a player unlit does nothing, silently
    // (R7).
    await typeInto(page, 'netPlayers', '\t')
    await expect(page.locator('#netplayers')).toBeVisible()

    // #719 R1 — a message from each side, the peer's cut at 38 characters
    // (0x42E580), a long line being typed under them and, on the host, PRESS
    // TAB TO START (0x42EAA3): for Play.
    await typeInto(page, 'netPlayers', 'ready when you are\r')
    other.network.say({ kind: SaidKind.Chat, text: 'give me a minute, my pigs are still putting their boots on' })
    await expect.poll(async () => (await chatLog(page)).slice(1)).toEqual([
      `[${PEER}] give me a minute, my pigs are s`,
      'till putting their boots on'
    ])
    await typeInto(page, 'netPlayers', 'all right, but do hurry up, the sergeant is getting rather cross with us')
    await expect.poll(() => chatHeard(other.heard)).toEqual(['ready when you are'])
    await shoot(page, '#netplayers-screen', 'net-chat.png')

    // The peer sets its army, a nation apart and with a sound of its own, and
    // lights its lamp.
    const own = (await page.evaluate(() => (window as unknown as NetPow).pow.sideScreen.sides()))[0]
    other.network.setSide({ ...own, nation: (own.nation + 1) % 6, sound: { mode: 2, master: 4, sfx: 6, voices: 1 } })
    other.network.say({ kind: SaidKind.Ready })
    await expect.poll(() => lamps(page)).toEqual([true, true, false, false])
    expect(await voices(page)).toEqual({ army: 'ON', engine: true })
    // exe: 0x42EB4F..0x42EBD1 — the host's TAB with every lamp lit closes the
    // game, sends the start and goes to the battle (R7).
    await typeInto(page, 'netPlayers', '\t')
    await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
    const start = other.heard.find((event) => event.kind === 'heard' && event.said.kind === SaidKind.Start)
    expect(start, 'the start reached the peer').toBeDefined()
    const block = start !== undefined && start.kind === 'heard' && start.said.kind === SaidKind.Start ? start.said.start : null
    // PLAY PEN is PLAY1 (e2e/001/multiplayer-sides.spec.ts).
    expect(block).toMatchObject({ map: 'PLAY1', deathMatch: false })
    other.network.connect(Provider.Ipx, '')
    expect(await other.network.search(), 'a started game is closed to joiners').toEqual([])
    // #761 R3 — exe: army/header-fields.md, 0x430802..0x430814: a network
    // battle starts with the engine's VOICES off, the army's byte untouched.
    expect(await voices(page)).toEqual({ army: 'ON', engine: false })
    // #886 R5 — exe: 0x42ECA6..0x42ECB4, 0x4307B0..0x4307FD: at the first
    // player's levels, which are this machine's own: 8 and 8, STEREO, ten times.
    expect(await engineSound(page)).toEqual({ master: 80, sfx: 80, speech: false, mode: 1 })

    // The battle over (its own page, then SPACE): the host back on the level
    // list, the game open to joiners again (0x47E49F..0x47E4A1, R9).
    await leaveBattle(page)
    // exe: 0x430A40..0x430AB6, 0x4271D6..0x427203 — the battle's end is
    // written over the first player's army, which is this one's.
    expect(await voices(page)).toEqual({ army: 'OFF', engine: false })
    await page.evaluate(
      (results) => (window as unknown as NetPow).pow.results.open('skirmish', results),
      RESULTS
    )
    await expect(page.locator('#results')).toBeVisible()
    await tap(page, 'menuSelect')
    await expect(page.locator('#levelselect')).toBeVisible({ timeout: 30_000 })
    // The peer is still in it, two of four: listed again.
    await expect.poll(async () => (await other.network.search()).length).toBe(1)
    expect(launched.errors).toEqual([])
  } finally {
    other.network.leave()
    await launched.app.close()
  }
})

test('#925: a generated level hosted here: BACK from the PLAYER screen is the items; TAB sends what the level is made of', async () => {
  test.setTimeout(120_000)
  const other = peer()
  const launched = await launch()
  const { page } = launched
  const focus = (): Promise<string> =>
    page.evaluate(() => (window as unknown as { pow: { levelSelect: { focus(): string } } }).pow.levelSelect.focus())
  /** The host's BACK from its PLAYER screen: the items, `item` lit. */
  const backToItems = async (item: string): Promise<void> => {
    await goBack(page, 'sideScreen')
    await expect(page.locator('#levelselect')).toBeVisible()
    // exe: 0x42D83F..0x42D847 — record 28 whatever was picked.
    await expect.poll(focus).toBe('items')
    expect((await labels(page, 'levelSelect'))[await selection(page, 'levelSelect')]).toBe(item)
    // exe: 0x42BB38 — SELECT is refused while the screen arrives.
    await standing(page, 'levelSelect')
  }
  try {
    await toConnect(page)
    await choose(page, '- IPX -', 'netConnect')
    await expect(page.locator('#netgames')).toBeVisible()
    await choose(page, '- HOST GAME -', 'netGames')
    await expect(page.locator('#levelselect')).toBeVisible()
    other.network.connect(Provider.Ipx, '')
    const [found] = await other.network.search()
    expect(await other.network.join(found)).toBe(true)

    await choose(page, 'SURVIVAL-EXPERT', 'levelSelect')
    await expect.poll(focus).toBe('list')
    await tap(page, 'menuSelect')
    await expect(page.locator('#sides')).toBeVisible()
    await backToItems('SURVIVAL-EXPERT')

    await choose(page, 'GENERATE', 'levelSelect')
    await choose(page, 'SURVIVAL-CUSTOM', 'levelSelect')
    await expect.poll(focus).toBe('custom')
    await choose(page, 'GENERATE', 'levelSelect')
    await expect(page.locator('#sides')).toBeVisible()
    await backToItems('GENERATE')
    await shoot(page, '#level-screen', 'net-back-to-items.png')

    // SELECT on GENERATE is record 29, not the options left behind.
    await tap(page, 'menuSelect')
    await expect.poll(focus).toBe('generate')
    await choose(page, 'DEATHMATCH-CUSTOM', 'levelSelect')
    await expect.poll(focus).toBe('custom')
    await choose(page, 'THEME', 'levelSelect')
    await choose(page, 'GENERATE', 'levelSelect')
    await expect(page.locator('#sides')).toBeVisible()
    await choose(page, 'START GAME', 'sideScreen')
    await expect(page.locator('#netplayers')).toBeVisible()

    const own = (await page.evaluate(() => (window as unknown as NetPow).pow.sideScreen.sides()))[0]
    other.network.setSide({ ...own, nation: (own.nation + 1) % 6, sound: { mode: 1, master: 8, sfx: 8, voices: 1 } })
    other.network.say({ kind: SaidKind.Ready })
    await expect.poll(() => lamps(page)).toEqual([true, true, false, false])
    await typeInto(page, 'netPlayers', '\t')
    await expect(page.locator('#battle')).toBeVisible({ timeout: 30_000 })

    const start = other.heard.find((event) => event.kind === 'heard' && event.said.kind === SaidKind.Start)
    if (start === undefined || start.kind !== 'heard' || start.said.kind !== SaidKind.Start) throw new Error('no start reached the peer')
    const { map, deathMatch, seed, level } = start.said.start
    expect(deathMatch).toBe(true)
    // exe: custom-generated-level.md § The rows — the cold start's rows, THEME
    // a step on; 0x42D2DC — the code its entry made.
    expect(level).toEqual({
      source: LevelSource.Custom,
      code: expect.stringMatching(/^[A-Z]{11}$/),
      states: [0, 1, 1, 2, 1, 0, 0, 1]
    })
    // The host plays what its block says.
    const played = await page.evaluate(() => (window as unknown as { pow: { map(): string } }).pow.map())
    expect([map, played]).toEqual(['GENDESRT', 'GENDESRT'])
    expect(launchFromStart(level, seed)).toMatchObject({ map: played })
    await leaveBattle(page)
    expect(launched.errors).toEqual([])
  } finally {
    other.network.leave()
    await launched.app.close()
  }
})
