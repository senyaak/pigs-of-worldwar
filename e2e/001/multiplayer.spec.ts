// PHASE 001 — the MULTI-PLAYER screen, record 16.
//
// Record 16 wears kind 2, SELECT TEAM's layout (`frontend/fifty-two-menus.md`),
// so it is checked against SELECT TEAM's own canvas: the same console, the
// same carriage, the same brackets, and different words in the same boxes.
// The words are the exe's — six rows, a TEAM row printing its slot's word
// and its running number (`frontend/multi-player-rows.md`). A TEAM row steps
// its slot, DONE goes on to MULTI-PLAYER SELECT LEVEL or refuses
// (`frontend/multi-player-setup.md`), and a level picked there opens each
// side's PLAYER screen, record 34, then a battle with real squads in it.

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { existsForPlayers, parsePog } from '../../src/lib/formats/pog'
import { isPlayerSpawn, isSpawnMarker } from '../../src/lib/game/spawns'
import { recordFor } from '../../src/lib/game/classRecords'
import { FAMILY_HEALTH } from '../../src/lib/game/health'
import { FAMILY_KIT } from '../../src/lib/game/kits'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, debugState, hud, landed, press, release, tap } from '../controller'
import { advance, holdClock, letClockGo } from '../heldClock'
import { changedCentre, readRegion } from '../ink'
import {
  FIRST_ARMY,
  choose,
  doubleClick,
  goBack,
  labels,
  lightBar,
  lightRow,
  nameTeam,
  passSides,
  selection,
  setSlots,
  sideOnScreen,
  standing,
  startSkirmish,
  values
} from '../menu'
import type { SetUpSide } from '../../src/lib/game/multiPlayerSetup'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** Off the main menu and onto MULTI-PLAYER, the way a player gets there. */
async function open(page: Page): Promise<void> {
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await expect(page.locator('#menu')).toBeHidden()
}

interface Box {
  x: number
  y: number
  width: number
  height: number
}

/** Every pixel of `box` on a canvas, packed RGB, row by row. */
const pixels = (page: Page, canvas: string, box: Box): Promise<number[]> =>
  page.evaluate(
    ({ id, at }) => {
      const element = document.getElementById(id) as HTMLCanvasElement
      const context = element.getContext('2d')
      if (!context) throw new Error(`${id} has no 2d context`)
      const data = context.getImageData(at.x, at.y, at.width, at.height).data
      const out: number[] = []
      for (let i = 0; i < data.length; i += 4) out.push((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
      return out
    },
    { id: canvas, at: box }
  )

/** How many pixels two equal-sized reads disagree on. */
const differing = (a: number[], b: number[]): number => a.filter((pixel, i) => pixel !== b[i]).length

/** The kind's item box `row`, as both screens draw it (ui/itemBox.ts),
 * the letters' 16 rows. Cut at x 536 so the
 * lamp's blink (x 537) is never in it. */
const rowBox = (page: Page, row: number): Promise<Box> =>
  page.evaluate((i) => {
    const layout = (
      window as unknown as {
        pow: { screen: { layout: { multiplayer: { text: { rows: { x: number; y: number; width: number }[] } } } } }
      }
    ).pow.screen.layout.multiplayer
    const box = layout.text.rows[i]
    return { x: box.x, y: box.y, width: Math.min(box.width, 536 - box.x), height: 16 }
  }, row)

/** The middle of item box `row` on the page, for the pointer: the canvas is
 * laid out `object-fit: contain`, so the letterbox comes off first
 * (ui/mouseRows.ts). */
const rowOnPage = async (page: Page, row: number): Promise<{ x: number; y: number }> => {
  const box = await rowBox(page, row)
  return page.evaluate((b) => {
    const canvas = document.getElementById('mp-screen') as HTMLCanvasElement
    const rect = canvas.getBoundingClientRect()
    const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height)
    return {
      x: rect.left + (rect.width - canvas.width * scale) / 2 + (b.x + b.width / 2) * scale,
      y: rect.top + (rect.height - canvas.height * scale) / 2 + (b.y + b.height / 2) * scale
    }
  }, box)
}

/** The whole screen. */
const SCREEN: Box = { x: 0, y: 0, width: 640, height: 480 }

/** Where the two records may differ: record 3's pig and turntable left of
 * x 290 (ui/teamScreen.ts), the title's box and the six rows' words
 * (ui/kindTwo.ts, the kind's boxes). Everything else is the kind's. */
const OWN: Box[] = [
  { x: 0, y: 0, width: 290, height: 480 },
  // exe: frontend/title-origin.md — kind 2's title box folds to (75, 38) 425
  // wide, and its letters are CHARS3, 30 tall (0x427BD4).
  { x: 75, y: 38, width: 425, height: 30 },
  { x: 379, y: 214, width: 165, height: 142 }
]

/** The pixels of a whole-screen read that lie outside every box in `OWN`. */
const furniture = (all: number[]): number[] =>
  all.filter((_, i) => {
    const x = i % SCREEN.width
    const y = Math.floor(i / SCREEN.width)
    return !OWN.some((box) => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height)
  })

test('MULTI-PLAYER wears SELECT TEAM s layout, with six rows of its own', async ({ app }) => {
  const { page } = app

  // SELECT TEAM first, settled on its first row, for the kind's own picture.
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'NEW GAME', 'onePlayer')
  await expect(page.locator('#team')).toBeVisible()
  await lightBar(page, FIRST_ARMY, 'teamScreen')
  const team = furniture(await pixels(page, 'team-screen', SCREEN))
  const teamRows: number[][] = []
  for (let row = 0; row < 8; row++) teamRows.push(await pixels(page, 'team-screen', await rowBox(page, row)))
  await goBack(page, 'teamScreen')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await goBack(page, 'onePlayer')
  await expect(page.locator('#menu')).toBeVisible()

  await open(page)
  // exe: frontend/menus.js, record 16 — six items, TEAM A..D, DONE, NETWORK;
  // a TEAM row prints fetext 330 + its slot (0x429325) and a running number
  // per word (0x42935E), never its label. The slots as the program starts
  // them, A and B PLAYER, C CPU, D OFF (0x41AA77..0x41AAAB).
  await setSlots(page, ['PLAYER', 'PLAYER', 'CPU', 'OFF'])
  await expect
    .poll(() => labels(page, 'multiPlayer'))
    .toEqual(['PLAYER 1', 'PLAYER 2', 'CPU 1', 'OFF', 'DONE', 'NETWORK'])
  await lightBar(page, 'PLAYER 1', 'multiPlayer')

  // The PAINT: everything but the pig, the title and the words is SELECT
  // TEAM's to the pixel — the panel, the rack, the console, the carriage, the
  // army plate and the lamp on row 0 (exe: the one kind-2 arm 0x41CBE1 and
  // the widget pass's kind-2 case, frontend/select-team-machinery.md). The
  // lamp blinks on its own clock, hence the one per cent. The main menu's
  // machine stood here before; it shared none of these pixels.
  const mine = furniture(await pixels(page, 'mp-screen', SCREEN))
  expect(differing(mine, team), 'the kind-2 furniture').toBeLessThan(mine.length / 100)

  // …and the WORDS are its own in the same boxes: the six rows differ from
  // SELECT TEAM's six names, and the two boxes neither screen writes in
  // (kind 2 carries eight, 0x4C16C8) are alike.
  for (let row = 0; row < 8; row++) {
    const here = await pixels(page, 'mp-screen', await rowBox(page, row))
    const there = teamRows[row]
    if (row < 6) expect(differing(here, there), `row ${row} is written`).toBeGreaterThan(20)
    else expect(differing(here, there), `row ${row} is empty on both`).toBeLessThan(here.length / 100)
  }

  expect(app.errors()).toEqual([])
})

test('NETWORK lit darkens the TEAM rows; NETWORK opens NETWORK: CONNECT; BACK returns', async ({ app }) => {
  const { page } = app
  await open(page)
  await setSlots(page, ['PLAYER', 'PLAYER', 'CPU', 'OFF'])

  // exe: 0x4292F2..0x429312 — with the lit row on NETWORK every TEAM row asks
  // for (30, 30, 25), the dark atlas. Read on the canvas: PLAYER 1's letters
  // change when the light goes from DONE (plain) to NETWORK (dark).
  await lightBar(page, 'DONE', 'multiPlayer')
  // The console's whole width between its brackets, so the words are found
  // wherever they stand in it.
  const row = { x: 345, y: 216, width: 190, height: 16 }
  const plain = await readRegion(page, 'mp-screen', row)
  await lightBar(page, 'NETWORK', 'multiPlayer')
  const dark = await readRegion(page, 'mp-screen', row)
  expect(differing(plain, dark), 'PLAYER 1 in the dark shade').toBeGreaterThan(20)
  // exe: 0x424131 — kind 2's items stand 50 pixels left of their boxes, so
  // PLAYER 1 is centred across 379..541 (unit/itemBox.spec.ts).
  expect(Math.abs((changedCentre(plain, dark, row) ?? 0) - 460), 'PLAYER 1 is off its box').toBeLessThan(3)
  await page.locator('#mp-screen').screenshot({ path: test.info().outputPath('multi-player.png') })

  // exe: frontend/multi-player-rows.md — NETWORK is action 1 to record 47,
  // NETWORK: CONNECT (e2e/001/network.spec.ts goes on from there); BACKSPACE
  // follows the link back.
  await tap(page, 'menuSelect')
  await expect(page.locator('#netconnect')).toBeVisible()
  await goBack(page, 'netConnect')
  await expect(page.locator('#multiplayer')).toBeVisible()

  await goBack(page, 'multiPlayer')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('a level picked opens a battle with two real squads in it', async ({ app }) => {
  const { page } = app
  await open(page)
  await startSkirmish(page, 'SURVIVAL-NOVICE', 'PLAY PEN')

  // The point of the screens: two sides, each fielded off the map's own spawn
  // markers, so a turn can actually be handed from one player to another.
  const squads = await page.evaluate(() =>
    (
      window as unknown as {
        pow: { debug: { squads(): { name: string; pigs: unknown[] }[] } }
      }
    ).pow.debug.squads()
  )
  expect(squads.length, 'a two-sided map').toBe(2)
  for (const squad of squads) expect(squad.pigs.length).toBeGreaterThan(0)

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('the mouse works the screen: hovering lights DONE, a click opens the level select', async ({ app }) => {
  const { page } = app
  await open(page)
  await lightBar(page, 'PLAYER 1', 'multiPlayer')

  // The pointer on DONE's box walks the light there a row a tick, and a click
  // on the lit row chooses it (ui/mouseRows.ts, docs/facts/menu.md).
  const at = await rowOnPage(page, 4)
  await page.mouse.move(at.x - 3, at.y)
  await page.mouse.move(at.x, at.y)
  await expect.poll(() => selection(page, 'multiPlayer')).toBe(4)
  await page.mouse.click(at.x, at.y)
  await expect(page.locator('#levelselect')).toBeVisible()
  await page.mouse.move(0, 0)
  expect(app.errors()).toEqual([])
})

test('a double click on DONE opens the level select and goes no further', async ({ app }) => {
  const { page } = app
  await open(page)
  await lightBar(page, 'DONE', 'multiPlayer')

  // The pointer rests on the lit row first, so the first press chooses it on
  // the next tick instead of walking the light there.
  const at = await rowOnPage(page, 4)
  await page.mouse.move(at.x - 3, at.y)
  await page.mouse.move(at.x, at.y)
  await expect.poll(() => selection(page, 'multiPlayer')).toBe(4)

  await doubleClick(page, at)
  await expect(page.locator('#levelselect')).toBeVisible()
  // exe: 0x42DCA0 — a navigation lights the first item of the record it goes
  // to; one choice, one screen, and the cursor is among its items.
  await lightBar(page, 'SURVIVAL-NOVICE', 'levelSelect')
  expect(await labels(page, 'levelSelect')).toHaveLength(6)

  await page.mouse.move(0, 0)
  expect(app.errors()).toEqual([])
})

test('the battle is for two players: every pig is built from its family', async ({ app }) => {
  const { page } = app
  await open(page)
  await startSkirmish(page, 'SURVIVAL-NOVICE', 'PLAY PEN')

  // exe: skills/class-records.md, `Pig::Pig` 0x4669DE..0x466A65 — in a game of
  // more than one player every pig's record is its class's family, 17..22, and
  // its kit (0x466CB7) and health (0x466A8C) are that record's. The picker has
  // no team test, so both squads are dressed so. Two slots are not OFF, so the
  // battle is for two (frontend/multi-player-slots.md, 0x42BFB6).
  const squads = await page.evaluate(() =>
    (
      window as unknown as {
        pow: {
          debug: {
            squads(): {
              pigs: {
                pigClass: number
                record: number
                health: number
                carrying: { skill: number; amount: number }[]
              }[]
            }[]
          }
        }
      }
    ).pow.debug.squads()
  )
  const pigs = squads.flatMap((squad) => squad.pigs)
  expect(pigs.length).toBeGreaterThan(0)
  for (const pig of pigs) {
    const family = recordFor(pig.pigClass, 2)
    expect(pig.record, `class ${pig.pigClass}`).toBe(family)
    expect(pig.health, `class ${pig.pigClass}`).toBe(FAMILY_HEALTH.get(family))
    // exe: skills/slot-resort.md, 0x466D10 — re-sorted by skill once copied.
    expect(pig.carrying, `class ${pig.pigClass}`).toEqual(
      (FAMILY_KIT.get(family) ?? []).map(([skill, amount]) => ({ skill, amount })).sort((a, b) => a.skill - b.skill)
    )
  }

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('FRIENDLY FIRE fields BOOM s two-player records, and every pig of both players drops in', async ({ app }) => {
  const { page } = app
  await open(page)
  await startSkirmish(page, 'SURVIVAL-STRATEGY', 'FRIENDLY FIRE')

  // exe: 0x4a58cb — the loader builds a record only in the player counts its
  // flags' low byte names, asked with the game's `[0x5206F0]`: two off DONE
  // (frontend/multi-player-slots.md, 0x42BFB6). BOOM is the map whose sets
  // differ: its one-player records are not all in the two-player game.
  const all = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'BOOM.POG')))
  const forTwo = all.filter((object) => existsForPlayers(object, 2))
  expect(forTwo.length).toBeLessThan(all.length)
  const markers = forTwo.filter((object) => isSpawnMarker(object))
  // …and every spawn marker that is left is a player's (field 28 bit 0,
  // 0x4A5D2A): four sides of five, of which the battle fields two.
  expect(markers).toHaveLength(20)
  expect(markers.every((object) => isPlayerSpawn(object))).toBe(true)

  const seen = await page.evaluate(() => {
    const pow = (
      window as unknown as {
        pow: {
          debug: {
            props(): { objects: number }
            squads(): { pigs: { name: string }[] }[]
            dropIn(): { pigs: { name: string; canopy: boolean }[] }
          }
        }
      }
    ).pow.debug
    return { objects: pow.props().objects, squads: pow.squads(), dropping: pow.dropIn().pigs }
  })
  expect(seen.objects).toBe(forTwo.length)

  // exe: parachute/drop-heights.md § Who passes the gate, 0x4A6462 — with two
  // players every pig of a player's side is added with the drop pushed as 1:
  // all eight come down under a canopy, four a side at the default field
  // conditions (`row − teams + 5`, 0x4A6328; objects/multi-player-fielding.md).
  expect(seen.squads.map((squad) => squad.pigs.length)).toEqual([4, 4])
  expect(seen.dropping.every((pig) => pig.canopy)).toBe(true)
  expect(seen.dropping.map((pig) => pig.name).sort()).toEqual(
    seen.squads.flatMap((squad) => squad.pigs.map((pig) => pig.name)).sort()
  )

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('the pause button pauses a MULTI-PLAYER battle on one machine, as in single player', async ({ app }) => {
  const { page } = app
  await open(page)
  await startSkirmish(page, 'SURVIVAL-NOVICE', 'PLAY PEN')
  await landed(page)
  await beginTurn(page)

  const paused = (): Promise<boolean> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow?: { battle?: { paused(): boolean } } }).pow
      return pow?.battle?.paused() ?? false
    })
  const menu = (): Promise<{ row: number; players: number } | null> =>
    page.evaluate(() => {
      const pow = (window as unknown as { pow?: { battle?: { menu(): unknown } } }).pow
      return (pow?.battle?.menu() ?? null) as { row: number; players: number } | null
    })

  const before = await debugState(page)
  const clock = (await hud(page)).seconds
  // exe: frontend/network-pause.md, 0x45BF43..0x45BF55 — only the NETWORK
  // game ([game+0x320] = 1) skips the pause; every other game, MULTI-PLAYER
  // on one machine included, pauses as single player does
  // (frontend/escape-and-pause.md, the toggle 0x491F18).
  await tap(page, 'pause')
  expect(await paused()).toBe(true)
  // …and it is the two-player battle the menu is opened over: DONE fields two
  // (frontend/multi-player-slots.md, 0x42BFB6), on the menu's first row.
  expect(await menu()).toMatchObject({ row: 0, players: 2 })

  // The world is stopped: the pig does not walk and the turn clock stands
  // (frontend/escape-and-pause.md: the tick and the world step are not run
  // while paused, 0x47FA80, 0x47FBB2).
  await holdClock(page)
  await press(page, 'walkForward')
  await advance(page, 1200)
  await release(page, 'walkForward')
  const during = await debugState(page)
  expect(during.x).toBeCloseTo(before.x, 3)
  expect(during.z).toBeCloseTo(before.z, 3)
  expect((await hud(page)).seconds).toBe(clock)
  await letClockGo(page)

  await tap(page, 'pause')
  expect(await paused()).toBe(false)
  expect(await menu()).toBeNull()
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

/** What the front end's bank has played so far. */
const heard = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const view = (window as unknown as { pow?: { multiPlayer?: { heard(): string[] } } }).pow?.multiPlayer
    if (!view) throw new Error('window.pow.multiPlayer is missing')
    return view.heard()
  })

/** The sides as their PLAYER screens have set them up. */
const setUp = (page: Page): Promise<SetUpSide[]> =>
  page.evaluate(() => {
    const view = (window as unknown as { pow?: { sideScreen?: { sides(): SetUpSide[] } } }).pow?.sideScreen
    if (!view) throw new Error('window.pow.sideScreen is missing')
    return view.sides()
  })

/** A side's screen read: its board's lines, its arrows, its pig menu. */
const sideView = (page: Page): Promise<{ board: string[]; arrows: boolean; menu: boolean; menuLabels: string[]; flipping: boolean }> =>
  page.evaluate(() => {
    const view = (
      window as unknown as {
        pow?: {
          sideScreen?: {
            board(): string[]
            arrows(): boolean
            flipping(): boolean
            menu: { open(): boolean; labels(): string[] }
          }
        }
      }
    ).pow?.sideScreen
    if (!view) throw new Error('window.pow.sideScreen is missing')
    return { board: view.board(), arrows: view.arrows(), menu: view.menu.open(), menuLabels: view.menu.labels(), flipping: view.flipping() }
  })

/** Side `side`'s screen up and standing. */
async function sideStands(page: Page, side: number): Promise<void> {
  await expect(page.locator('#sides')).toBeVisible()
  await expect.poll(() => sideOnScreen(page)).toBe(side)
  await expect.poll(async () => (await sideView(page)).flipping, { message: 'the side screen is still driving in' }).toBe(false)
}

test('R1 MULTI-PLAYER opens on DONE; a TEAM row steps PLAYER > CPU > OFF on SELECT and RIGHT, back on LEFT', async ({ app }) => {
  const { page } = app
  await open(page)
  // exe: the record's entry lights row 4, DONE (0x42CFA4).
  await expect.poll(() => selection(page, 'multiPlayer')).toBe(4)
  await setSlots(page, ['PLAYER', 'PLAYER', 'CPU', 'OFF'])

  // exe: 0x42B738..0x42B757 — SELECT (0x42C82E) and RIGHT (0x42AAE3) step the
  // lit slot +1, LEFT (0x42AC7E) −1, mod 3; the row reads its new word
  // (0x42931F..0x42939D).
  await lightRow(page, 0, 'multiPlayer')
  const box = { x: 345, y: 216, width: 190, height: 16 }
  const asPlayer = await readRegion(page, 'mp-screen', box)
  const played = (await heard(page)).length
  await tap(page, 'menuSelect')
  await expect.poll(async () => (await labels(page, 'multiPlayer'))[0]).toBe('CPU 1')
  // exe: a step plays entry 0 at 50 (0x42B6E5) and record 16's own entry 0x0C
  // at 100 (0x42B75E).
  await expect.poll(async () => (await heard(page)).slice(played)).toEqual(['INDU006', 'INDU037'])
  // The paint: the row's letters change on the next tick.
  await expect.poll(async () => differing(asPlayer, await readRegion(page, 'mp-screen', box))).toBeGreaterThan(20)
  await tap(page, 'menuRight')
  await expect.poll(async () => (await labels(page, 'multiPlayer'))[0]).toBe('OFF')
  await tap(page, 'menuRight')
  await expect.poll(async () => (await labels(page, 'multiPlayer'))[0]).toBe('PLAYER 1')
  await tap(page, 'menuLeft')
  await expect.poll(async () => (await labels(page, 'multiPlayer'))[0]).toBe('OFF')
  await tap(page, 'menuLeft')
  await expect.poll(async () => (await labels(page, 'multiPlayer'))[0]).toBe('CPU 1')

  // exe: on DONE and NETWORK the keys step two numbers no row shows
  // (0x520794, 0x520798): nothing on the screen changes.
  await lightRow(page, 4, 'multiPlayer')
  const rows = await labels(page, 'multiPlayer')
  await tap(page, 'menuRight')
  await tap(page, 'menuLeft')
  expect(await labels(page, 'multiPlayer')).toEqual(rows)
  expect(await selection(page, 'multiPlayer')).toBe(4)

  await setSlots(page, ['PLAYER', 'PLAYER', 'CPU', 'OFF'])
  expect(app.errors()).toEqual([])
})

test('R6 DONE refuses with a crunch, or closes the slots up and goes on', async ({ app }) => {
  const { page } = app
  await open(page)
  // exe: 0x42BFCD..0x42BFD8 — fewer than two slots not OFF, or no PLAYER, and
  // DONE plays FESounds 0x15 at 100 (0x42C08D..0x42C0A1) and goes nowhere.
  for (const slots of [['CPU', 'CPU', 'OFF', 'OFF'], ['PLAYER', 'OFF', 'OFF', 'OFF']] as const) {
    await setSlots(page, slots)
    const played = (await heard(page)).length
    await choose(page, 'DONE', 'multiPlayer')
    await expect.poll(async () => (await heard(page)).slice(played)).toContain('CRUNCH')
    await expect(page.locator('#multiplayer')).toBeVisible()
  }
  // exe: 0x42BFE9..0x42C02D — otherwise the slots not OFF close up into A, B, …
  await setSlots(page, ['OFF', 'CPU', 'OFF', 'PLAYER'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await goBack(page, 'levelSelect')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await expect.poll(async () => (await labels(page, 'multiPlayer')).slice(0, 4)).toEqual(['CPU 1', 'PLAYER 1', 'OFF', 'OFF'])

  await setSlots(page, ['PLAYER', 'PLAYER', 'CPU', 'OFF'])
  expect(app.errors()).toEqual([])
})

test('R2 R3 R4 every side gets its PLAYER screen, set up there, and the battle fields it so', async ({ app }) => {
  const { page } = app
  await open(page)
  await setSlots(page, ['PLAYER', 'CPU', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  await choose(page, 'PLAY PEN', 'levelSelect')

  // R2 — exe: frontend/multi-player-setup.md § Entering record 34: the light on
  // NEXT PLAYER (0x42D21E), the five slots COMMANDO, GUNNER, SCOUT, SAPPER,
  // GRUNT (0x4D2A30), the team named for its nation and its pigs with the
  // nation's names (0x42A080); nothing on the board with an action lit
  // (0x428A95..0x428AEF).
  await sideStands(page, 0)
  expect(await selection(page, 'sideScreen')).toBe(3)
  const words = await labels(page, 'sideScreen')
  expect(words.slice(0, 4)).toEqual(['RENAME TEAM', 'CHANGE TEAM', 'CHANGE RANKS', 'NEXT PLAYER'])
  let sides = await setUp(page)
  expect(sides).toHaveLength(2)
  expect(sides[0].pigs.slice(0, 5).map((pig) => pig.rank)).toEqual([4, 1, 8, 5, 0])
  expect(words.slice(4)).toEqual(sides[0].pigs.slice(0, 5).map((pig) => pig.name))
  expect((await values(page, 'sideScreen')).slice(4).every((one) => one !== null && one.length > 0)).toBe(true)
  expect((await sideView(page)).board).toEqual([])
  await page.locator('#sides-screen').screenshot({ path: test.info().outputPath('side-0.png') })
  const plate = { x: 440, y: 371, width: 150, height: 40 }
  const nextPlayer = await readRegion(page, 'sides-screen', plate)

  // R3 — CHANGE TEAM: the next nation no side set up has, and its names
  // (0x42B914..0x42B94D, 0x42A080).
  const first = sides[0]
  await lightRow(page, 1, 'sideScreen')
  await tap(page, 'menuSelect')
  await expect.poll(async () => (await setUp(page))[0].nation).toBe((first.nation + 1) % 6)
  sides = await setUp(page)
  expect(sides[0].name).not.toBe(first.name)

  // CHANGE RANKS: the light onto the first pig, its arrows blinking either side
  // of its badge (0x427F0E..0x427F4D, 0x41EDCA..0x41EE24) and its name, class
  // and counts on the board (0x428978..0x428A8B).
  await lightRow(page, 2, 'sideScreen')
  const arrowsAt = { x: 148, y: 116, width: 75, height: 24 }
  const noArrows = await readRegion(page, 'sides-screen', arrowsAt)
  await tap(page, 'menuSelect')
  await expect.poll(() => selection(page, 'sideScreen')).toBe(4)
  await expect.poll(async () => (await sideView(page)).arrows).toBe(true)
  await expect.poll(async () => differing(noArrows, await readRegion(page, 'sides-screen', arrowsAt))).toBeGreaterThan(20)
  expect((await sideView(page)).board).toEqual([sides[0].pigs[0].name, (await values(page, 'sideScreen'))[4], '0 0'])
  await page.locator('#sides-screen').screenshot({ path: test.info().outputPath('side-0-ranks.png') })
  // RIGHT and LEFT step the lit pig's class (0x42B7C6..0x42B822).
  await tap(page, 'menuRight')
  await expect.poll(async () => (await setUp(page))[0].pigs[0].rank).toBe(1)
  await tap(page, 'menuLeft')
  await expect.poll(async () => (await setUp(page))[0].pigs[0].rank).toBe(4)
  // SELECT on a pig: record 32, RENAME and SWAP POSITION (0x42BC83..0x42BCE5).
  await tap(page, 'menuSelect')
  await expect.poll(async () => (await sideView(page)).menu).toBe(true)
  expect((await sideView(page)).menuLabels).toEqual(['RENAME', 'SWAP POSITION'])
  // RENAME and OK at once: the pig's name stands, and its slot is not marked as
  // named by hand (0x42B118..0x42B11E); the light is on the pig still.
  const unnamed = (await setUp(page))[0]
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()
  await standing(page, 'nameScreen')
  await tap(page, 'menuSelect')
  await sideStands(page, 0)
  expect((await setUp(page))[0]).toEqual(unnamed)
  expect(await selection(page, 'sideScreen')).toBe(4)
  await tap(page, 'menuSelect')
  await expect.poll(async () => (await sideView(page)).menu).toBe(true)
  await tap(page, 'menuBack')
  await expect.poll(async () => (await sideView(page)).menu).toBe(false)
  // BACK on a pig puts the light on NEXT PLAYER (0x42DA14..0x42DA32).
  await tap(page, 'menuBack')
  await expect.poll(() => selection(page, 'sideScreen')).toBe(3)

  // RENAME TEAM and OK at once keeps the side's name (0x42B033 → 0x42B085).
  await lightRow(page, 0, 'sideScreen')
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()
  await standing(page, 'nameScreen')
  await tap(page, 'menuSelect')
  await sideStands(page, 0)
  expect((await setUp(page))[0]).toEqual(unnamed)

  // RENAME TEAM: the team-name entry over the screen; the light stays where it
  // was when it closes (0x42DC47..0x42DC4C).
  await lightRow(page, 0, 'sideScreen')
  await tap(page, 'menuSelect')
  await expect(page.locator('#name')).toBeVisible()
  await nameTeam(page, 'SWINE')
  await sideStands(page, 0)
  expect((await setUp(page))[0].name).toBe('SWINE')
  expect(await selection(page, 'sideScreen')).toBe(0)

  // R4 — NEXT PLAYER: the next side's screen, the computer's, which is the last
  // and reads START GAME (0x428F18..0x428F58).
  await lightRow(page, 3, 'sideScreen')
  await tap(page, 'menuSelect')
  await sideStands(page, 1)
  expect((await labels(page, 'sideScreen'))[3]).toBe('START GAME')
  await expect.poll(async () => differing(nextPlayer, await readRegion(page, 'sides-screen', plate))).toBeGreaterThan(20)
  sides = await setUp(page)
  expect(sides[1].nation).not.toBe(sides[0].nation)
  expect(sides[1].pigs.slice(0, 5).map((pig) => pig.rank)).toEqual([4, 1, 8, 5, 0])
  await page.locator('#sides-screen').screenshot({ path: test.info().outputPath('side-1.png') })

  // BACK: the side before, and from the first the level list (0x42DA3A..0x42DAD2).
  await tap(page, 'menuBack')
  await sideStands(page, 0)
  await tap(page, 'menuBack')
  await expect(page.locator('#levelselect')).toBeVisible()
  expect(await page.evaluate(() => (window as unknown as { pow: { levelSelect: { focus(): string } } }).pow.levelSelect.focus())).toBe('list')

  // The level again: the sides stand as they were left (0x42D130, 0x42D19C).
  await choose(page, 'PLAY PEN', 'levelSelect')
  await sideStands(page, 0)
  expect((await setUp(page))[0].name).toBe('SWINE')
  sides = await setUp(page)
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
  // R5 — the battle fields each side as its screen left it.
  const squads = await page.evaluate(() =>
    (window as unknown as { pow: { debug: { squads(): { name: string; pigs: { name: string }[] }[] } } }).pow.debug.squads()
  )
  expect(squads.map((squad) => squad.name)).toEqual(sides.map((side) => side.name))
  for (const [at, squad] of squads.entries()) {
    expect(squad.pigs.map((pig) => pig.name)).toEqual(sides[at].pigs.slice(0, squad.pigs.length).map((pig) => pig.name))
  }

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
