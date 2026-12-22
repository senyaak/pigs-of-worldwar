// PHASE 001 — A NETWORK BATTLE (#718): the start's wait for every other
// machine, and a player who leaves while it is their turn.
//
// The other machine is this spec's own process, running the remake's network
// object (src/main/net/network.ts) on the loopback, hosting the game the app
// joins; the app plays side 1, the peer side 0, which acts first. What the
// player sees is the exe's (`frontend/network-battle-sync.md` § What the player
// sees, in the disasm repo); how the machines reach each other is the remake's
// own (docs/netplay.md § Transport).

import { copyFileSync, existsSync } from 'node:fs'
import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { PHASE_ENV, launchApp } from '../launch'
import type { Launched } from '../launch'
import { choose, labels, voices } from '../menu'
import { createNetwork } from '../../src/main/net/network'
import type { Network } from '../../src/main/net/network'
import { Provider, SaidKind } from '../../src/lib/game/network/wire'
import type { NetEvent } from '../../src/lib/game/network/wire'
import type { SetUpSide } from '../../src/lib/game/multiPlayerSetup'

/** A port of the spec's own, away from e2e/001/network.spec.ts's 47811. */
const PORT = 47812
const LOOPBACK = '127.0.0.1'
const PEER = 'PEER'
/** Where Play's screenshots are kept past the run (test-results/ is emptied). */
const SHOTS = process.env['POW_NET_SHOTS'] ?? ''

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

type NetPow = {
  pow: {
    sideScreen: { sides(): SetUpSide[] }
    netBattle(): { role: string; holding: boolean } | null
    barLine(): { text: string; x: number } | null
    battle: { pause(wanted?: boolean): boolean }
    debug: {
      squads(): { name: string; pigs: { id: number }[] }[]
      bodies(): { id: number }[]
    }
  }
}

const launch = (): Promise<Launched> =>
  launchApp({
    envFile: PHASE_ENV,
    env: { POW_NET_PORT: String(PORT), POW_NET_BIND: LOOPBACK, POW_NET_BROADCAST: LOOPBACK }
  })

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

const link = (page: Page): Promise<{ role: string; holding: boolean } | null> =>
  page.evaluate(() => (window as unknown as NetPow).pow.netBattle())

const shoot = async (page: Page, name: string): Promise<void> => {
  const path = test.info().outputPath(name)
  await page.locator('#battle').screenshot({ path })
  if (SHOTS !== '') copyFileSync(path, `${SHOTS}/${name}`)
}

/** The dashboard's top band, where the briefing bar hangs, as one number off
 * every pixel: the bar's frame stands still, so two reads differ only while a
 * line moves through its window. */
const barPrint = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement | null
    if (canvas === null) throw new Error('no dashboard canvas')
    const context = canvas.getContext('2d')
    if (context === null) throw new Error('no 2d context on the dashboard')
    const band = Math.round(canvas.height * 0.15)
    const left = Math.round(canvas.width * 0.2)
    const data = context.getImageData(left, 0, canvas.width - 2 * left, band).data
    let print = 0
    for (let at = 0; at < data.length; at++) print = (print * 31 + data[at]) | 0
    return print
  })

/** The middle of the window a line runs through, 206 wide (`TEXT`,
 * ui/briefingBar.ts). */
const HALF_WAY = 103

/** Steps the battle until the bar is down with a line half way through its
 * window, and then until that line has moved on: what it says, once the canvas
 * has shown it move too. */
const movingLine = async (page: Page, what: string): Promise<string> => {
  const line = (): Promise<{ text: string; x: number } | null> =>
    page.evaluate(() => (window as unknown as NetPow).pow.barLine())
  const past = async (x: number): Promise<boolean> => {
    const now = await line()
    return now !== null && now.x < x
  }
  await holdClock(page)
  await advanceUntil(page, what, () => past(HALF_WAY), 2_000)
  const from = await line()
  if (from === null) throw new Error(`${what}: the bar is empty`)
  const drawn = await barPrint(page)
  await advanceUntil(page, `${what}, and moves on`, () => past(from.x), 200)
  expect(await barPrint(page), `${what}, drawn moving`).not.toBe(drawn)
  return from.text
}

test('a network battle: held until the other machine answers; a leaver gone at the step\'s 5 seconds', async () => {
  test.setTimeout(150_000)
  const other = peer()
  expect(await other.network.host(), 'the peer hosts on the loopback').toBe(true)
  const launched = await launch()
  const { page } = launched
  try {
    await choose(page, 'MULTI-PLAYER')
    await choose(page, 'NETWORK', 'multiPlayer')
    await choose(page, '- IPX -', 'netConnect')
    await expect.poll(() => labels(page, 'netGames')).toEqual([`${PEER}'s Game`, '- HOST GAME -'])
    await choose(page, `${PEER}'s Game`, 'netGames')
    await expect(page.locator('#sides')).toBeVisible()
    await expect.poll(() => other.network.players().length).toBe(2)
    await expect.poll(async () => (await labels(page, 'sideScreen'))[3]).toBe('START GAME')
    await choose(page, 'START GAME', 'sideScreen')
    await expect(page.locator('#netplayers')).toBeVisible()
    const own = (await page.evaluate(() => (window as unknown as NetPow).pow.sideScreen.sides()))[0]
    other.network.setSide({ ...own, nation: (own.nation + 1) % 6 })
    other.network.say({ kind: SaidKind.Ready })
    // The host's start (type 3, 0x4613F0), said again until the app's players
    // carry the peer's army, which its once-a-second refresh reads.
    await expect
      .poll(async () => {
        other.network.say({ kind: SaidKind.Start, start: { map: 'PLAY1', deathMatch: false, seed: 7 } })
        return page.locator('#battle').isVisible()
      }, { timeout: 15_000 })
      .toBe(true)

    // R1 — exe: 0x47F986..0x47F9D9: the battle stands still, nothing drawn,
    // until every other machine has said HERE.
    await expect.poll(() => link(page), { timeout: 15_000 }).toEqual({ role: 'Waiting', holding: true })
    await shoot(page, 'net-battle-waiting.png')
    // #761 R3 — exe: army/header-fields.md, 0x430802..0x430814: VOICES off at
    // a joiner's machine too, whatever its army holds.
    expect(await voices(page)).toEqual({ army: 'ON', engine: false })

    // The peer's battle is up (type 2), and then it is gone (type 7), with its
    // side, 0, acting and no record ever sent.
    other.network.say({ kind: SaidKind.Here })
    await expect.poll(() => link(page)).toEqual({ role: 'Remote', holding: true })
    const heardHere = other.heard.some((event) => event.kind === 'heard' && event.said.kind === SaidKind.Here)
    expect(heardHere, 'the app said HERE (0x461490 at 0x47F974)').toBe(true)
    // exe: frontend/network-pause.md, 0x49208E..0x4920FC — in the network
    // game the pause button sets no mode: nothing stops, and the wait below
    // runs to its 5 seconds as it would without the press.
    expect(await page.evaluate(() => (window as unknown as NetPow).pow.battle.pause(true))).toBe(false)
    other.network.say({ kind: SaidKind.Left })
    const peerPigs = (await page.evaluate(() => (window as unknown as NetPow).pow.debug.squads()))[0].pigs.map((pig) => pig.id)
    const bodies = (): Promise<number[]> =>
      page.evaluate(() => (window as unknown as NetPow).pow.debug.bodies().map((body) => body.id))
    expect((await bodies()).filter((id) => peerPigs.includes(id))).not.toEqual([])

    // R3, R4 — exe: 0x48CF5F, 0x4618B0, 0x4616B0: past 5 seconds of the
    // step's wait the leaver is handled: its line drops in at the top, its
    // pigs go without a sound, and the turn it held ends (0x461798..0x4617B4).
    // Asked often, so the line is still on its way through the bar below.
    await expect.poll(async () => (await link(page))?.holding, { timeout: 12_000, intervals: [100] }).toBe(false)
    expect((await bodies()).filter((id) => peerPigs.includes(id))).toEqual([])
    // The turn it held is over and nothing else is queued before the next one,
    // so what moves through the bar now is the leaver's line.
    expect(await link(page)).toEqual({ role: 'Free', holding: false })
    const said = await movingLine(page, 'the leaver\'s line drops into the bar')
    // exe: 0x461736..0x461779 — one of thirteen lines, the team's name in it.
    const [leaver] = await page.evaluate(() => (window as unknown as NetPow).pow.debug.squads())
    expect(said).toContain(leaver.name)
    await shoot(page, 'net-battle-left.png')
    await letClockGo(page)
    // exe: 0x499170 leaves the side's pigs in state 8, and the verdict calls
    // such a side down (0x4990D0..0x499111, `objects/dead-pig-put-out.md`):
    // with one side up, the change of turn decides the game.
    await expect.poll(async () => (await link(page))?.role, { timeout: 10_000 }).toBe('Over')
    // #761 R3 — exe: 0x4271D6..0x427203: a joiner's army comes home as it
    // went in.
    await leaveBattle(page)
    expect(await voices(page)).toEqual({ army: 'ON', engine: false })
    expect(launched.errors).toEqual([])
  } finally {
    other.network.leave()
    await launched.app.close()
  }
})
