// PHASE 002 — A MISSION LOST, AND ESC OFF ITS PAGE (#707): the dead are
// R.I.P. on MISSION FAILED!, and EDIT SQUAD brings all eight back to the
// squad screen with the same mission waiting. The rules are pinned pure in
// unit/editSquad.spec.ts; this is the wiring, from the battle through the
// page to the squad. `[exe]` the disasm repo's `debrief/edit-squad.md`.

import fs from 'node:fs'
import path from 'node:path'
import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { SAVE_DIR } from '../launch'
import { beginTurn, landed, tap } from '../controller'
import { passLoadingPig } from '../loadingPig'
import { choose, labels, squadStands } from '../menu'
import { newArmySettings } from '../../src/lib/game/armySettings'
import { fieldedAt } from '../../src/lib/game/missions'
import { SQUAD_SIZE, newSquad } from '../../src/lib/game/roster'
import { newGame, serialise } from '../../src/lib/game/save'
import type { DebriefRowDrawn } from '../../src/renderer/src/ui/debrief'

const NAMES = ['JONES', 'DEN', 'BASIL', 'GINGER', 'MONTY', 'SMITH', 'PONSONBY', 'PERCY']
/** The second real mission: the first that fields all five (0x450AB0). */
const POSITION = 2
/** The two of ours the battle kills, by roster slot. */
const DEAD = [1, 3]

type Pow = {
  debug?: { squads(): { pigs: { id: number }[] }[]; fell(id: number): void }
  debrief?: { paint(angle: number, tokens: boolean, rows: boolean): void; drawn(): DebriefRowDrawn[] }
  map?: () => string
  pigMap?: { phase(): string }
  briefing?: { ready(): boolean }
}

/** The load screen, the world map's three pages and the briefing, up to the
 * squads on the ground. */
async function intoTheMission(page: Page): Promise<void> {
  await passLoadingPig(page)
  for (const phase of ['world', 'zoom', 'region']) {
    await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.pigMap?.phase())).toBe(phase)
    await tap(page, 'menuSelect')
  }
  await expect(page.locator('#briefing')).toBeVisible()
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.briefing?.ready()), {
      message: 'the briefing is still loading the level',
      timeout: 20_000
    })
    .toBe(true)
  await tap(page, 'menuSelect')
  await expect(page.locator('#battle')).toBeVisible()
  await landed(page)
  await beginTurn(page)
}

/** The page painted bare and with its rows, in one task, and the ink each
 * row's portrait laid down between the two. */
const portraitInk = (page: Page): Promise<{ ink: number[]; drawn: DebriefRowDrawn[] }> =>
  page.evaluate(() => {
    const debrief = (window as unknown as { pow: Pow }).pow.debrief
    const canvas = document.getElementById('debrief-screen') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!debrief || !canvas || !context) throw new Error('no debrief canvas')
    const read = (): Uint8ClampedArray => context.getImageData(0, 0, canvas.width, canvas.height).data
    debrief.paint(0, false, false)
    const bare = read()
    debrief.paint(0, false, true)
    const rows = read()
    // exe: debrief/notes.md § What it draws — rows at y = 77 + 74·i, the face
    // at (82, y − 12); `r_i_p` sits at (94, y). A 70 × 60 box holds either.
    const ink = [0, 1, 2, 3, 4].map((row) => {
      let count = 0
      const top = 77 + 74 * row - 12
      for (let y = top; y < top + 60; y++) {
        for (let x = 82; x < 152; x++) {
          const at = (y * canvas.width + x) * 4
          if (bare[at] !== rows[at] || bare[at + 1] !== rows[at + 1] || bare[at + 2] !== rows[at + 2]) count++
        }
      }
      return count
    })
    return { ink, drawn: debrief.drawn() }
  })

test('a mission lost with two dead: R.I.P. on the page, all eight back after ESC, the same mission waiting', async ({ app }) => {
  const { page } = app
  // The menus, two walks through the map and the briefing, and three load
  // screens (CROSSING_MS each, e2e/loadingPig.ts).
  test.setTimeout(180_000)

  const save = {
    ...newGame('LOSERS', 0, newSquad(NAMES, [0, 1, 2, 3, 4, 5, 6, 7], 0), new Date().toISOString()),
    position: POSITION,
    tokens: 3,
    careerChosen: true
  }
  fs.mkdirSync(SAVE_DIR, { recursive: true })
  fs.writeFileSync(path.join(SAVE_DIR, 'savearmy6.json'), serialise(save, newArmySettings()))
  await choose(page, 'ONE PLAYER')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await choose(page, 'LOAD GAME', 'onePlayer')
  await expect(page.locator('#load')).toBeVisible()
  await choose(page, 'LOSERS', 'loadScreen')
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  expect((await labels(page, 'playerScreen')).slice(0, SQUAD_SIZE)).toEqual(NAMES)

  await choose(page, 'START MISSION', 'playerScreen')
  await intoTheMission(page)
  const map = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map?.())
  const ours = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug?.squads()[0].pigs.map((pig) => pig.id) ?? [])
  expect(ours).toHaveLength(fieldedAt(POSITION))
  await page.evaluate((ids) => {
    for (const id of ids) (window as unknown as { pow: Pow }).pow.debug?.fell(id)
  }, DEAD.map((slot) => ours[slot]))

  // Out through the pause menu's ABORT, which is a loss and lands on the same
  // page (debrief/notes.md, 0x47E629..0x47E652).
  await tap(page, 'pause')
  for (let row = 0; row < 4; row++) await tap(page, 'walkBack')
  await tap(page, 'fire')
  await tap(page, 'turnLeft')
  await tap(page, 'fire')
  await passLoadingPig(page)
  await expect(page.locator('#debrief')).toBeVisible()

  // exe: 0x4848DE..0x4848EB — an emptied slot is R.I.P., an occupied one wounded.
  const { ink, drawn } = await portraitInk(page)
  expect(drawn.map((row) => row.name)).toEqual(NAMES.slice(0, 5))
  for (let row = 0; row < 5; row++) {
    const dead = DEAD.includes(row)
    expect(drawn[row], `row ${row + 1}: what it blitted (a debug read)`).toMatchObject({
      face: dead ? 'r_i_p' : `facepcw${row + 1}`,
      // exe: § What it draws — the uniform is skipped for R.I.P.
      uniform: dead ? null : expect.any(String)
    })
    expect(ink[row], `row ${row + 1}: its portrait is on the canvas`).toBeGreaterThan(500)
  }
  await page.screenshot({ path: 'test-results/edit-squad-lost.png' })

  // ESC is EDIT SQUAD (0x484F5A..0x484F63): no rollback, the squad screen.
  await tap(page, 'menuEscape')
  await passLoadingPig(page)
  await expect(page.locator('#player')).toBeVisible()
  await squadStands(page)
  // exe: 0x4848DB, 0x482827 — every slot marked occupied, so the fill drafts
  // nobody: the dead stand in their own rows under their own names.
  expect((await labels(page, 'playerScreen')).slice(0, SQUAD_SIZE)).toEqual(NAMES)
  await page.screenshot({ path: 'test-results/edit-squad-squad.png' })

  // exe: § EDIT SQUAD — no step of `+0x53`: START MISSION plays the same map.
  await choose(page, 'START MISSION', 'playerScreen')
  await intoTheMission(page)
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.map?.())).toBe(map)
  expect(await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug?.squads()[0].pigs.length)).toBe(fieldedAt(POSITION))
  expect(app.errors()).toEqual([])
})
