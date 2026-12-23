// PHASE 002 (app) — A SNIPER INSIDE A TANK ON THE BATTLE'S MAP: a PAINT CHECK on
// the dashboard's canvas (#812).
//
// The rule is pinned pure in `unit/insideBlip.spec.ts`. What is here is the
// wiring: that the scene tells the map who is inside, and that the marker is
// painted at the hull's middle, white off its turn and in its side's colour on it.

import { readFileSync } from 'node:fs'
import path from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { beginTurn, hud, skipTurn, tap, warp } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { parsePog } from '../../src/lib/formats/pog'
import type { MapObject } from '../../src/lib/formats/pog'
import { boxOf } from '../../src/lib/game/obstacles'
import { SCANNER_CENTRE, SCANNER_REACH, SCANNER_SCALE, projectScanner } from '../../src/lib/game/scanner'
import { AUTHORED_HEIGHT } from '../../src/renderer/src/ui/hud/layout'

/** exe: scanner/visibility.md, 0x440C67 — SNIPER, the middle one of 8..10. */
const SNIPER = 9

/** [measured] OASIS.POG places six TANKs, three to a side of the map; these two
 * stand 28,000 apart. */
const FIRST = 14
const SECOND = 10

const RECORDS = parsePog(readFileSync(path.join(GAME_DIR, 'Maps', 'OASIS.POG')))

/** The TANK the map files under this number. */
function tank(id: MapObject['id']): MapObject {
  const found = RECORDS.find((one) => one.id === id && one.name.toUpperCase() === 'TANK')
  if (found === undefined) throw new Error(`OASIS places no TANK #${id}`)
  return found
}

/** exe: scanner/blips.md — the marker is 10 × 11. */
const WIDTH = 10
const HEIGHT = 11

interface Marker {
  /** Texels of the art's own light greys, (192, 192, 192) and (248, 248, 248). */
  grey: number
  /** …and of those two greys under the first side's colour, British green
   * (exe: dll 0x1002BE70, (0, 255, 0)). */
  green: number
}

/** What is painted on the map where a pig inside this hull stands, on the last
 * frame drawn. The clock is held, so the camera is where that frame had it. */
async function markerAt(page: Page, hull: MapObject): Promise<Marker> {
  const { eye } = await page.evaluate(() => window.pow!.debug!.map())
  const at = projectScanner((hull.x * SCANNER_SCALE) / SCANNER_REACH, (hull.z * SCANNER_SCALE) / SCANNER_REACH, eye.heading)
  return page.evaluate(
    ({ x, y, width, height, authored }) => {
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const context = canvas.getContext('2d')
      if (!context) throw new Error('the dashboard has no 2d context')
      const scale = canvas.height / authored
      let grey = 0
      let green = 0
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      for (let row = 0; row < height; row++) {
        for (let column = 0; column < width; column++) {
          const px = Math.floor((x + column + 0.5) * scale)
          const py = Math.floor((y + row + 0.5) * scale)
          const [r, g, b] = data.slice((py * canvas.width + px) * 4)
          if (Math.min(r, g, b) > 180 && Math.max(r, g, b) - Math.min(r, g, b) < 6) grey++
          else if (g > 180 && r < 20 && b < 20) green++
        }
      }
      return { grey, green }
    },
    {
      x: Math.round(SCANNER_CENTRE.left + at.x - WIDTH / 2),
      y: Math.round(AUTHORED_HEIGHT - SCANNER_CENTRE.fromBottom + at.y - HEIGHT / 2),
      width: WIDTH,
      height: HEIGHT,
      authored: AUTHORED_HEIGHT
    }
  )
}

/** Every pig stood in the open between the two hulls, so that no other marker is
 * painted over the one looked at. */
const clearOfTheHulls = (page: Page): Promise<void> =>
  page.evaluate(() => {
    const { debug } = window.pow!
    debug!.faces().forEach((pig, index) => debug!.standPig(pig.id, 8640 - index * 400, 3456))
  })

/** The acting pig made a sniper and stood at the hull's side, facing it. */
async function sniperAt(page: Page, hull: MapObject): Promise<void> {
  await page.evaluate((pigClass) => window.pow!.debug!.asClass(pigClass), SNIPER)
  const box = boxOf(hull)
  const x = box.x + Math.cos(box.turn) * (box.halfX + 60)
  const z = box.z - Math.sin(box.turn) * (box.halfX + 60)
  await warp(page, x, z, Math.atan2(box.x - x, box.z - z))
}

/** …and in through its door: ACTION, and the climb played out. */
async function climbIn(page: Page): Promise<void> {
  const shelter = (): Promise<{ inside: number | null; doorway: number | null }> =>
    page.evaluate(() => window.pow!.debug!.shelter())
  await advanceUntil(page, 'the hull in reach', async () => (await shelter()).doorway !== null)
  await tap(page, 'action')
  await advanceUntil(page, 'the sniper inside', async () => (await shelter()).inside !== null)
}

/** The turn skipped, and the other side's begun. */
async function passTurn(page: Page): Promise<void> {
  const { side } = await hud(page)
  await skipTurn(page)
  await advanceUntil(page, 'the turn passing', async () => (await hud(page)).side !== side, 10_000)
  await beginTurn(page)
  await advance(page, EXE_FRAME_MS)
}

/** For the reviewer's eye, never judged here (docs/testing.md). */
const shot = async (page: Page, name: string): Promise<void> => {
  await page.screenshot({ path: test.info().outputPath(`${name}.png`) })
}

test("a sniper inside a TANK is a white marker on the other side's turn, and a coloured one on its own", async ({ app }) => {
  const { page } = app
  await openBattle(page, 'OASIS')
  // Both sides on the keyboard, so nobody else moves.
  await page.evaluate(() => window.pow!.hotseat!(true))
  await holdClock(page)
  await clearOfTheHulls(page)
  const [first, second] = [tank(FIRST), tank(SECOND)]

  // The map's entrance played out, before anything is read off it.
  await advance(page, 1000)
  await sniperAt(page, first)
  await climbIn(page)
  await passTurn(page)
  // exe: 0x440E0F, dll 0x1000493A, 0x100049A1 — drawn, in white; measured
  // (scanner/iconpig.py): 30 texels of the marker are its two light greys.
  const oursOffTurn = await markerAt(page, first)
  await shot(page, 'ours-inside-off-turn')
  expect(oursOffTurn, "the player's sniper on the enemy's turn").toEqual({ grey: 30, green: 0 })

  // The other way round: the enemy's sniper, on the player's turn.
  await sniperAt(page, second)
  await climbIn(page)
  await passTurn(page)
  const theirs = await markerAt(page, second)
  const ours = await markerAt(page, first)
  await shot(page, 'enemy-inside-off-turn')
  expect(theirs, "the enemy's sniper on the player's turn").toEqual({ grey: 30, green: 0 })
  // exe: 0x440C81, 0x440C95 — on its own side's turn, the side's colour.
  expect(ours, "the player's own on the player's turn").toEqual({ grey: 0, green: 30 })
})
