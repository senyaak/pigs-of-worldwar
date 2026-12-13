// PHASE 001 — the MULTI-PLAYER screen, record 16.
//
// Record 16 wears kind 2, SELECT TEAM's layout (`frontend/fifty-two-menus.md`),
// so it is checked against SELECT TEAM's own canvas: the same console, the
// same carriage, the same brackets, and different words in the same boxes.
// The words are the exe's — six rows, a TEAM row printing its slot's word
// and its running number (`frontend/multi-player-rows.md`) — and DONE is the
// one row that leads anywhere today, to a battle with two real squads in it
// (ui/multiPlayer.ts says what the others wait on).

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { GAME_DIR, PHASE_ENV } from '../launch'
import { existsForPlayers, parsePog } from '../../src/lib/formats/pog'
import { isPlayerSpawn, isSpawnMarker, startsInsideAt } from '../../src/lib/game/spawns'
import { recordFor } from '../../src/lib/game/classRecords'
import { FAMILY_HEALTH } from '../../src/lib/game/health'
import { FAMILY_KIT } from '../../src/lib/game/kits'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, debugState, hud, landed, press, release, tap } from '../controller'
import { FIRST_ARMY, choose, doubleClick, labels, lightBar, opens, selection } from '../menu'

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

/** The kind's item box `row`, as both screens draw it — the exe's y and
 * width, x play's (ui/kindTwo.ts), the letters' 16 rows. Cut at x 536 so the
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
  { x: 101, y: 30, width: 425, height: 32 },
  { x: 380, y: 214, width: 164, height: 142 }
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
  await tap(page, 'menuBack')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await tap(page, 'menuBack')
  await expect(page.locator('#menu')).toBeVisible()

  await open(page)
  // exe: frontend/menus.js, record 16 — six items, TEAM A..D, DONE, NETWORK;
  // a TEAM row prints fetext 330 + its slot (0x429325) and a running number
  // per word (0x42935E), never its label. The slots stand at two PLAYERs and
  // two OFF (ui/multiPlayer.ts, senyaak/pigs-of-worldwar#693).
  await expect
    .poll(() => labels(page, 'multiPlayer'))
    .toEqual(['PLAYER 1', 'PLAYER 2', 'OFF', 'OFF', 'DONE', 'NETWORK'])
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

test('NETWORK lit darkens the TEAM rows; a TEAM row and NETWORK stay; BACK returns', async ({ app }) => {
  const { page } = app
  await open(page)

  // exe: 0x4292F2..0x429312 — with the lit row on NETWORK every TEAM row asks
  // for (30, 30, 25), the dark atlas. Read on the canvas: PLAYER 1's letters
  // change when the light goes from DONE (plain) to NETWORK (dark).
  await lightBar(page, 'DONE', 'multiPlayer')
  const plain = await pixels(page, 'mp-screen', await rowBox(page, 0))
  await lightBar(page, 'NETWORK', 'multiPlayer')
  const dark = await pixels(page, 'mp-screen', await rowBox(page, 0))
  expect(differing(plain, dark), 'PLAYER 1 in the dark shade').toBeGreaterThan(20)

  // NETWORK has nothing behind it yet (senyaak/pigs-of-worldwar#701), nor a
  // TEAM row (#693): choosing either stays on the screen.
  await tap(page, 'menuSelect')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await lightBar(page, 'PLAYER 1', 'multiPlayer')
  await tap(page, 'menuSelect')
  await expect(page.locator('#multiplayer')).toBeVisible()

  await tap(page, 'menuBack')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('DONE opens a battle with two real squads in it', async ({ app }) => {
  const { page } = app
  await open(page)
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#battle')).toBeVisible()

  // The point of the screen: two sides, each fielded off the map's own spawn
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

test('the mouse works the screen: hovering lights DONE, a click opens the battle', async ({ app }) => {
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
  await expect(page.locator('#battle')).toBeVisible()
  await page.mouse.move(0, 0)

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('a double click on DONE opens one battle', async ({ app }) => {
  const { page } = app
  await open(page)
  await lightBar(page, 'DONE', 'multiPlayer')

  // The pointer rests on the lit row first, so the first press chooses it on
  // the next tick instead of walking the light there.
  const at = await rowOnPage(page, 4)
  await page.mouse.move(at.x - 3, at.y)
  await page.mouse.move(at.x, at.y)
  await expect.poll(() => selection(page, 'multiPlayer')).toBe(4)
  const before = await opens(page)

  await doubleClick(page, at)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
  // exe: pigmap/notes.md, 0x42C5A0 — a battle is launched by navigating to
  // the frontend's exit door, which the navigate arm moves away from no more
  // and where the frontend loop exits. One choice, one battle.
  expect(await opens(page), 'battles the double click began').toBe(before + 1)

  await page.mouse.move(0, 0)
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('DONE s battle is for two players: every pig is built from its family', async ({ app }) => {
  const { page } = app
  await open(page)
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#battle')).toBeVisible()

  // exe: skills/class-records.md, `Pig::Pig` 0x4669DE..0x466A65 — in a game of
  // more than one player every pig's record is its class's family, 17..22, and
  // its kit (0x466CB7) and health (0x466A8C) are that record's. The picker has
  // no team test, so both squads are dressed so. Two slots are not OFF, so the
  // battle is for two (frontend/multi-player-slots.md, 0x42BFB6;
  // ui/multiPlayer.ts, `playersFielded`).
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
    expect(pig.carrying, `class ${pig.pigClass}`).toEqual(
      (FAMILY_KIT.get(family) ?? []).map(([skill, amount]) => ({ skill, amount }))
    )
  }

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('DONE s battle fields LIBERATE s two-player records, and every player pig drops in', async ({ app }) => {
  const { page } = app
  await open(page)
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#battle')).toBeVisible()

  // exe: 0x4a58cb — the loader builds a record only in the player counts its
  // flags' low byte names, asked with the game's `[0x5206F0]`: two off DONE
  // (frontend/multi-player-slots.md, 0x42BFB6). Measured over LIBERATE.POG,
  // its one- and two-player sets are the same records, so this pins the
  // count reaching the map; the unit spec (unit/twoPlayerBattle.spec.ts)
  // pins the filter on a map where they differ.
  const all = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'LIBERATE.POG')))
  const forTwo = all.filter((object) => existsForPlayers(object, 2))
  const ownMarkers = forTwo.filter((object) => isSpawnMarker(object) && isPlayerSpawn(object))
  expect(ownMarkers).toHaveLength(5)
  // …one of them starts inside with one player (field 28 bit 5, 0x4A5D0F).
  expect(ownMarkers.filter((object) => startsInsideAt(object))).toHaveLength(1)

  const debug = (): Promise<{
    objects: number
    squads: { pigs: { name: string }[] }[]
    dropping: { name: string; canopy: boolean }[]
  }> =>
    page.evaluate(() => {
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
  const seen = await debug()
  expect(seen.objects).toBe(forTwo.length)

  // exe: parachute/drop-heights.md § Who passes the gate, 0x4A6462 and
  // 0x4A644C — with two players every pig of a player's side is added with
  // the drop pushed as 1 and the start-inside as 0: all five come down under
  // a canopy, the one whose marker says inside among them, and nobody is
  // seated. The computer's markers carry no parachute bit (0x4A60C0), so its
  // side stands.
  const [own, other] = seen.squads
  expect(own.pigs).toHaveLength(ownMarkers.length)
  expect(seen.dropping.every((pig) => pig.canopy)).toBe(true)
  expect(seen.dropping.map((pig) => pig.name).sort()).toEqual(own.pigs.map((pig) => pig.name).sort())
  expect(seen.dropping.some((pig) => other.pigs.some((one) => one.name === pig.name))).toBe(false)

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})

test('the pause button pauses a MULTI-PLAYER battle on one machine, as in single player', async ({ app }) => {
  const { page } = app
  await open(page)
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#battle')).toBeVisible()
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
  await press(page, 'walkForward')
  await page.waitForTimeout(1200)
  await release(page, 'walkForward')
  const during = await debugState(page)
  expect(during.x).toBeCloseTo(before.x, 3)
  expect(during.z).toBeCloseTo(before.z, 3)
  expect((await hud(page)).seconds).toBe(clock)

  await tap(page, 'pause')
  expect(await paused()).toBe(false)
  expect(await menu()).toBeNull()
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
