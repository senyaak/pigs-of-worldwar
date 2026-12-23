// PHASE 002 (app) — A PAUSE IN THE PRESS WINDOW, on the canvas.
//
// `[exe]` `frontend/pause-camera.md` (the disasm repo): PAUSE between the press
// of 37 TNT and the charge going down flies camera mode 7 over the field while
// the menu is up (0x49205F), and its close gives the press camera back with a
// second argument of 1 (0x491F61, 0x49219E). So the camera is CUT to a place
// 1500 out, 768 up and 135° round from the way the pig faces, and does not move
// again for as long as the press view has it (0x4A36C0..0x4A3894): an exe
// defect, built as the exe has it (docs/facts/exe-fixes.md). The place and what
// ends it are pinned headless (unit/pressPause.spec.ts); this is the wiring —
// the pause key, the menu, the scene's frame — on the proving ground's flat field.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { tap, weaponOut } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS } from '../view'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { SKILL } from '../../src/lib/game/skills'
import { TerrainQuery } from '../../src/lib/game/terrain'

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow`. */
interface PressPow {
  give(skill: number): boolean
  debug: {
    view(): string
    camera(): Spot
    facing(): Spot
    currentPig(): { x: number; z: number }
    currentHeading(): number
  }
}

/** The camera, read in one go. */
interface Look {
  view: string
  eye: Spot
  facing: Spot
  /** Out from the acting pig on the flat, and degrees round from the way it
   * faces. */
  flat: number
  round: number
}

const look = (page: Page): Promise<Look> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: PressPow }).pow
    // World space is the game's with y and z negated (the root's half turn).
    const eye = debug.camera()
    const pig = debug.currentPig()
    const bearing = Math.atan2(eye.x - pig.x, -eye.z - pig.z) - debug.currentHeading()
    return {
      view: debug.view(),
      eye,
      facing: debug.facing(),
      flat: Math.hypot(eye.x - pig.x, -eye.z - pig.z),
      round: Math.abs((((((bearing * 180) / Math.PI + 180) % 360) + 360) % 360) - 180)
    }
  })

const apart = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a pause in the press view flies over the field, and gives the camera back cut to its place and standing still', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await page.evaluate((skill) => (window as unknown as { pow: PressPow }).pow.give(skill), SKILL.TNT)).toBe(true)
  await weaponOut(page)
  await holdClock(page)
  await tap(page, 'fire')
  await advanceUntil(page, 'the press view', async () => (await look(page)).view === 'press')
  // Six frames in: under way, and the fuse not yet burnt.
  await advance(page, 6 * EXE_FRAME_MS)
  const pressed = await look(page)
  expect(pressed.view).toBe('press')
  await page.screenshot({ path: test.info().outputPath('1-pressed.png') })

  await tap(page, 'pause')
  await advanceUntil(page, 'the camera over the field', async () => (await look(page)).view === 'map')
  const flying = await look(page)
  // exe: 0x49205F — mode 7, the figure-eight 11000 out (scanner/map-view.md)…
  expect(apart(flying.eye, pressed.eye), 'gone from the pig').toBeGreaterThan(3000)
  await advance(page, 25 * EXE_FRAME_MS)
  const later = await look(page)
  // …and it moves every frame (0x4A4E5E).
  expect(later.view).toBe('map')
  expect(apart(later.eye, flying.eye), 'the flight is parked').toBeGreaterThan(100)
  await page.screenshot({ path: test.info().outputPath('2-paused.png') })

  await tap(page, 'pause')
  await advanceUntil(page, 'the camera back on the pig', async () => (await look(page)).view !== 'map')
  const back = await look(page)
  await page.screenshot({ path: test.info().outputPath('3-resumed.png') })
  // exe: 0x4A3762..0x4A378F — row 16's 1500 (0x4D9588) along the heading plus
  // 0x600, 135°, there on the first picture: no slide.
  expect(back.flat, 'out from the pig').toBeGreaterThan(1500 - 3)
  expect(back.flat, 'out from the pig').toBeLessThan(1500 + 3)
  expect(Math.abs(back.round - 135), 'degrees round from its facing').toBeLessThan(0.5)
  // exe: 0x4A37F8..0x4A3801 — held at the ground under it plus 0x300.
  const ground = new TerrainQuery(provingGroundBlocks())
  const up = back.eye.y + ground.height(back.eye.x, -back.eye.z)
  expect(Math.abs(up - 768), 'up from the ground').toBeLessThan(3)

  // exe: 0x4A36C5 — settled, the handler returns before it writes a thing, on
  // every frame until the clip is over and mode 4 takes the camera (0x49475E).
  const views: string[] = [back.view]
  let frames = 0
  for (; ; frames++) {
    if (frames > 100) throw new Error('the press view never let the camera go')
    await advance(page, EXE_FRAME_MS)
    const now = await look(page)
    if (now.view !== back.view) {
      views.push(now.view)
      break
    }
    expect(apart(now.eye, back.eye), `frame ${frames}, where it stands`).toBeLessThan(0.01)
    expect(apart(now.facing, back.facing), `frame ${frames}, where it looks`).toBeLessThan(0.0001)
  }
  // The fuse and the clip are 38 frames (weapons/fire/press-camera.md § How long
  // it lasts), less the few before the pause.
  expect(frames, 'frames it stood').toBeGreaterThan(20)
  expect(views[1], 'the weapon in hand again').toBe('blade')
  expect(app.errors()).toEqual([])
})
