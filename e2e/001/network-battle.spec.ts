// PHASE 001 — A NETWORK BATTLE (#718): the start's wait for every other
// machine, and a player who leaves while it is their turn; and the chat line
// opened while another player's turn is on (#719).
//
// The other machine is this spec's own process, running the remake's network
// object (src/main/net/network.ts) on the loopback, hosting the game the app
// joins; the app plays side 1, the peer side 0, which acts first. What the
// player sees is the exe's (`frontend/network-battle-sync.md` § What the player
// sees, in the disasm repo); how the machines reach each other is the remake's
// own (docs/netplay.md § Transport).

import { copyFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { GAME_DIR, PHASE_ENV, launchApp } from '../launch'
import type { Launched } from '../launch'
import { tap } from '../controller'
import { choose, engineSound, labels, openGenerate, voices } from '../menu'
import { createNetwork } from '../../src/main/net/network'
import type { Network } from '../../src/main/net/network'
import { Provider, SaidKind } from '../../src/lib/game/network/wire'
import type { NetEvent, StartBlock } from '../../src/lib/game/network/wire'
import type { FrameRecord } from '../../src/lib/game/network/frameRecord'
import { freshSender, putRecord } from '../../src/lib/game/network/records'
import type { SetUpSide } from '../../src/lib/game/multiPlayerSetup'
import type { VolumeSettings } from '../../src/lib/game/volumeControl'
import { buildQuery } from '../../src/lib/game/engine'
import { FIRST_FIELD_STATES, FieldRow } from '../../src/lib/game/fieldConditions'
import { DEFAULT_STATES } from '../../src/lib/game/generated/customLevel'
import { CrtRand } from '../../src/lib/game/generated/crtRand'
import { fieldGenerated } from '../../src/lib/game/generated/fielding'
import { LevelSource, launchFromStart } from '../../src/lib/game/generated/launch'
import { cellsOf } from '../../src/lib/game/mapCells'
import { pigsPerSide } from '../../src/lib/game/multiPlayerFielding'
import { fielded } from '../../src/lib/game/muster'
import { loadGeneratedLevel } from '../../src/main/generatedLevel'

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
    chatLine: { shown(): string | null; type(char: string): void }
    battle: { pause(wanted?: boolean): boolean }
    debug: {
      squads(): { name: string; pigs: { id: number; x: number; z: number }[] }[]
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

/** The sound of the peer's army, the first player's: not the app's 8 and 8 in
 * STEREO. */
const FIRST_SOUND: VolumeSettings = { mode: 2, master: 4, sfx: 6, voices: 1 }

/** PLAY PEN picked off the host's list. */
const LISTED: StartBlock = {
  map: 'PLAY1',
  deathMatch: false,
  seed: 7,
  level: { source: LevelSource.Listed, code: '', states: DEFAULT_STATES }
}

/** The app joins the peer's game and is started into the battle by it, the
 * peer's side 0 first to act. */
async function intoBattle(page: Page, other: ReturnType<typeof peer>, start: StartBlock = LISTED): Promise<void> {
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
  other.network.setSide({ ...own, nation: (own.nation + 1) % 6, sound: FIRST_SOUND })
  other.network.say({ kind: SaidKind.Ready })
  // The host's start (type 3, 0x4613F0), said again until the app's players
  // carry the peer's army, which its once-a-second refresh reads.
  await expect
    .poll(async () => {
      other.network.say({ kind: SaidKind.Start, start })
      return page.locator('#battle').isVisible()
    }, { timeout: 15_000 })
    .toBe(true)
}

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
    await intoBattle(page, other)

    // R1 — exe: 0x47F986..0x47F9D9: the battle stands still, nothing drawn,
    // until every other machine has said HERE.
    await expect.poll(() => link(page), { timeout: 15_000 }).toEqual({ role: 'Waiting', holding: true })
    await shoot(page, 'net-battle-waiting.png')
    // #761 R3 — exe: army/header-fields.md, 0x430802..0x430814: VOICES off at
    // a joiner's machine too, whatever its army holds.
    expect(await voices(page)).toEqual({ army: 'ON', engine: false })

    // #886 R5 — exe: 0x42ECA6..0x42ECB4, 0x4307B0..0x4307FD: MASTER, SFX and
    // MODE are the first player's here too.
    expect(await engineSound(page)).toEqual({ master: 40, sfx: 60, speech: false, mode: 2 })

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

/** The dashboard's band the chat line stands in, 45 tall from the middle of
 * the screen down and clear of the map and the clock, as how many of its
 * pixels are drawn on. */
const lineInk = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement | null
    const context = canvas === null ? null : canvas.getContext('2d')
    if (canvas === null || context === null) throw new Error('no dashboard canvas')
    const scale = canvas.height / 480
    const { data } = context.getImageData(0, Math.round(240 * scale), canvas.width, Math.round(45 * scale))
    let ink = 0
    for (let at = 3; at < data.length; at += 4) if (data[at] > 0) ink++
    return ink
  })

test('#719: Page Up on another player\'s turn opens a line; RETURN shuts it and it goes nowhere', async () => {
  test.setTimeout(150_000)
  const other = peer()
  expect(await other.network.host(), 'the peer hosts on the loopback').toBe(true)
  const launched = await launch()
  const { page } = launched
  try {
    await intoBattle(page, other)
    await expect.poll(async () => (await link(page))?.role, { timeout: 15_000 }).toBe('Waiting')
    other.network.say({ kind: SaidKind.Here })
    await expect.poll(async () => (await link(page))?.role).toBe('Remote')

    // The peer's turn is played by its records, three to a message
    // (0x4611B9): one step in each, with nobody at the keys. The app runs a
    // frame, and reads its own keys, as they come.
    const sender = freshSender<FrameRecord>()
    const play = (): void => {
      for (let record = 0; record < 3; record++) {
        const block = putRecord(sender, 0, {
          commands: [],
          sound: { speaking: false, sargeSpeaking: false, speechOn: false },
          steps: 1
        })
        if (block !== null) other.network.say({ kind: SaidKind.Records, block })
      }
    }
    const shown = (): Promise<string | null> =>
      page.evaluate(() => (window as unknown as NetPow).pow.chatLine.shown())
    /** Read `what` as the peer's turn plays on. */
    const playing = <T>(what: () => Promise<T>) => (): Promise<T> => {
      play()
      return what()
    }
    const type = (text: string): Promise<void> =>
      page.evaluate((typed) => {
        for (const char of typed) (window as unknown as NetPow).pow.chatLine.type(char)
      }, text)

    // R3 — exe: 0x490246..0x490293: a fresh Page Up opens it, and it is drawn
    // on the middle line of the screen (0x45B838, 0x45B840).
    expect(await shown()).toBeNull()
    const bare = await lineInk(page)
    await tap(page, 'chatLine')
    await expect.poll(playing(shown)).toBe('...')
    await expect.poll(playing(() => lineInk(page)), { message: 'the open line is drawn' }).toBeGreaterThan(bare)
    const dots = await lineInk(page)
    // exe: 0x45B80A..0x45B875 — the text as typed and `...`.
    await type('HURRY UP, WILL YOU? 10 SECONDS!')
    expect(await shown()).toBe('HURRY UP, WILL YOU? 10 SECONDS!...')
    await expect.poll(playing(() => lineInk(page)), { message: 'the text is drawn' }).toBeGreaterThan(dots)
    await shoot(page, 'net-battle-chat.png')

    // Page Up again shuts it (0x4902BA), and the next one opens empty.
    await tap(page, 'chatLine')
    await expect.poll(playing(shown)).toBeNull()
    await expect.poll(playing(() => lineInk(page)), { message: 'the shut line is off the screen' }).toBe(bare)
    await tap(page, 'chatLine')
    await expect.poll(playing(shown)).toBe('...')
    await type('Small Letters')
    await expect.poll(playing(() => lineInk(page))).toBeGreaterThan(dots)
    await shoot(page, 'net-battle-chat-small.png')

    // R4 — exe: 0x497AD0..0x497B38: RETURN shuts it and nothing is sent.
    await type('\r')
    expect(await shown()).toBeNull()
    await expect.poll(playing(() => lineInk(page))).toBe(bare)
    expect(other.heard.some((event) => event.kind === 'heard' && event.said.kind === SaidKind.Chat)).toBe(false)
    await leaveBattle(page)
    expect(launched.errors).toEqual([])
  } finally {
    other.network.leave()
    await launched.app.close()
  }
})

/** CUSTOM LEVEL OPTIONS' values as they are drawn. */
const optionValues = (page: Page): Promise<(string | null)[]> =>
  page.evaluate(() => (window as unknown as { pow: { levelSelect: { values(): (string | null)[] } } }).pow.levelSelect.values())

/** Out of the battle and the game, into CUSTOM LEVEL OPTIONS. */
async function leaveForOptions(page: Page, other: ReturnType<typeof peer>): Promise<void> {
  await leaveBattle(page)
  other.network.leave()
  await expect(page.locator('#multiplayer')).toBeVisible()
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  await openGenerate(page)
  await tap(page, 'menuSelect')
  await choose(page, 'SURVIVAL-CUSTOM', 'levelSelect')
}

test('#925 R5: after the host\'s level from a code the joiner\'s THEME is the code\'s set, the other rows the host\'s', async () => {
  test.setTimeout(120_000)
  // The cold start's rows but for LOTS of land: THEME SNOWY at the host.
  const level = { source: LevelSource.Code, code: 'MUDLEVELCDX', states: [1, 0, 1, 2, 1, 0, 0, 1] }
  const other = peer()
  expect(await other.network.host(), 'the peer hosts on the loopback').toBe(true)
  const { app, page, errors } = await launch()
  try {
    await intoBattle(page, other, { map: 'GENMUD', deathMatch: false, seed: 1, level })
    await leaveForOptions(page, other)
    // measured: the code's set is 3, MUDDY. exe: 0x41A756 — the joiner's own
    // launch writes it into THEME; 0x42EC0D..0x42EC5C — the rest are the host's.
    await expect.poll(() => optionValues(page)).toEqual(['LOTS', 'MUDDY', 'SOME', 'HIGH', 'SOME', 'OFF', 'SUNNY', 'SOME', null])
    expect(errors).toEqual([])
  } finally {
    other.network.leave()
    await app.close()
  }
})

test('#925 R5: the host\'s custom level is the joiner\'s: the same ground, objects and pig spots, and its rows the joiner\'s own', async () => {
  test.setTimeout(150_000)
  // Every row off the cold start's own.
  const level = { source: LevelSource.Custom, code: 'ABCDEFGHIJK', states: [1, 3, 2, 0, 2, 1, 2, 2] }
  const seed = 0xfedcba98
  const launched = launchFromStart(level, seed)
  if (launched === null) throw new Error('no generated level')

  const other = peer()
  expect(await other.network.host(), 'the peer hosts on the loopback').toBe(true)
  const { app, page, errors } = await launch()
  try {
    await intoBattle(page, other, { map: launched.map, deathMatch: false, seed, level })
    await expect.poll(() => link(page), { timeout: 30_000 }).toEqual({ role: 'Waiting', holding: true })
    // exe: 0x41A4F3 — the THEME row's set, MUDDY.
    expect(await page.evaluate(() => (window as unknown as { pow: { map(): string } }).pow.map())).toBe('GENMUD')

    // The host's own level, built in this process out of the same block and the
    // same files: every pig is dropped on the ground off the stream its making
    // left (0x45398A..0x4539A2), so a tile or a draw apart is another spot.
    const sides = await page.evaluate(() => (window as unknown as NetPow).pow.sideScreen.sides())
    const pigs = FIRST_FIELD_STATES[FieldRow.Pigs]
    const made = await loadGeneratedLevel(path.join(GAME_DIR, 'Maps'), {
      parameters: launched.parameters,
      seed: launched.seed,
      pigsOnField: pigsPerSide(2, pigs) * 2
    })
    const { squads } = fieldGenerated(
      cellsOf(buildQuery(made.terrain.blocks, made.terrain.textures)),
      fielded(made.objects.objects, 2),
      { sides: [sides[0], sides[0]], pigs },
      { mirrored: true, pickUps: launched.pickUps },
      new CrtRand(made.generator)
    )
    const spots = await page.evaluate(() =>
      (window as unknown as NetPow).pow.debug.squads().map((squad) => squad.pigs.map(({ x, z }) => [x, z]))
    )
    expect(spots).toEqual(squads.map((squad) => squad.spawns.map(({ x, z }) => [x, z])))

    // exe: 0x48F351..0x48F370 — no pregame card in a network game: the peer's
    // HERE and the first turn is on.
    other.network.say({ kind: SaidKind.Here })
    await expect.poll(() => link(page)).toEqual({ role: 'Remote', holding: true })
    // …and once the peer has left and its wait is over (0x48CF5F, above), the
    // battle runs and is drawn: the picture is for Play.
    other.network.say({ kind: SaidKind.Left })
    await expect.poll(async () => (await link(page))?.holding, { timeout: 12_000, intervals: [100] }).toBe(false)
    await shoot(page, 'net-battle-generated.png')

    // exe: 0x42EC0D..0x42EC5C — the host's rows are this machine's own now.
    await leaveForOptions(page, other)
    await expect
      .poll(() => optionValues(page))
      // exe: custom-generated-level.md § The rows — the words of those states.
      .toEqual(['LOTS', 'MUDDY', 'LOTS', 'LOW', 'LOTS', 'ON', 'NIGHT', 'LOTS', null])
    expect(errors).toEqual([])
  } finally {
    other.network.leave()
    await app.close()
  }
})
