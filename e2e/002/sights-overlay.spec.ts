// PHASE 002 (app) — THE SIGHTS OVERLAY ON THE DASHBOARD'S CANVAS (#722).
//
// `[exe]` in the disasm repo: entering the rifle cam (mode 0x0E) or the barrel
// cam (0x11) raises the HUD's sights flag, leaving either drops it
// (`library/sights-switches.md`, 0x49F8D6..0x49F8DE, 0x49F87D..0x49F8A9). While
// it is up the overlay 0x457EB0 lays, on foot, `chars\sight.mad`'s black screen
// with its round hole, 190.5 to 192 pixels open about a centre 9 above the
// screen's (`library/sights-art.md`, 0x454A14..0x454C1B, `sights-mask.py`); in a
// building or a vehicle two black bars 240 wide down the left and right edges
// (`weapons/fire/barrel-cam-sights.md`, 0x457EEB..0x457F85); and in both the
// 48 by 48 `target` at the centre, its 82 dark grey texels on transparent
// (`sights-art.md`, 0x457F8E..0x457F95, `sights-art.py`). The layout is pinned
// headless in unit/sightsOverlay.spec.ts; this reads the canvas.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, holding, press, release, swapMap, tap, warp } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { drawnIn, drawnOutOf } from '../view'
import { boxOf } from '../../src/lib/game/obstacles'
import { PROVING_GROUND, provingGroundObjects } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

/** What this spec asks of the app's own `pow.debug`. */
interface SightsDebug {
  shelter(): { inside: number | null; doorway: number | null }
}

interface Pow {
  debug: SightsDebug
  give(skill: number): boolean
}

type Rgba = [number, number, number, number]

/** The dashboard's canvas, read at spots given as offsets from its centre,
 * and the size it is. */
interface Read {
  width: number
  height: number
  /** How many pixels of the 48 by 48 box at W/2 − 24, H/2 − 24 are the
   * crosshair's dark grey — a name plate's arrow may cross the box, but in
   * blue and black. */
  grey: number
  at: Rgba[]
}

const readHud = (page: Page, spots: readonly (readonly [number, number])[]): Promise<Read> =>
  page.evaluate((spots) => {
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (!context) throw new Error('the dashboard has no 2d context')
    const { width, height } = canvas
    const box = context.getImageData(width / 2 - 24, height / 2 - 24, 48, 48).data
    let grey = 0
    for (let i = 0; i < box.length; i += 4) {
      // 6/31 on each channel, opaque (sights-art.md § `target`).
      if (box[i + 3] === 255 && box[i] === box[i + 1] && box[i + 1] === box[i + 2] && box[i] >= 40 && box[i] <= 60) grey++
    }
    const at = spots.map(([x, y]) => {
      const pixel = context.getImageData(Math.round(x), Math.round(y), 1, 1).data
      return [pixel[0], pixel[1], pixel[2], pixel[3]] as [number, number, number, number]
    })
    return { width, height, grey, at }
  }, spots)

const black = (pixel: Rgba): boolean => pixel[3] === 255 && pixel[0] + pixel[1] + pixel[2] === 0
const clear = (pixel: Rgba): boolean => pixel[3] === 0

const shelterOf = (page: Page): Promise<{ inside: number | null; doorway: number | null }> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.shelter())
const sizeOf = (page: Page): Promise<{ width: number; height: number }> =>
  readHud(page, []).then(({ width, height }) => ({ width, height }))

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('the rifle cam lays the black mask with its round hole, and the crosshair', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  expect(await page.evaluate((skill) => (window as unknown as { pow: Pow }).pow.give(skill), SKILL.RIFLE)).toBe(true)
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, SKILL.RIFLE), 'the rifle is not in the menu').toBe(true)

  const { width, height } = await sizeOf(page)
  // exe: sights-art.md — the hole's centre is (W/2, H/2 − 9), open 190.5..192.
  const [cx, cy] = [width / 2, height / 2 - 9]
  const spots: [number, number][] = [
    [cx - 200, cy],
    [cx + 200, cy],
    [cx, cy + 200],
    [cx - 150, cy],
    [cx + 150, cy],
    [cx, cy + 150]
  ]

  // exe: 0x492DFA — the aim view held with a gun on foot is mode 0x0E.
  await holdClock(page)
  await press(page, 'aimMode')
  try {
    await drawnIn(page, 'scope')
    await page.screenshot({ path: test.info().outputPath('views-rifle-mask.png') })
    const up = await readHud(page, spots)
    // Outside the hole: opaque black (0xFF000000, 0x454BC3..0x454BFC).
    for (const one of up.at.slice(0, 3)) expect(black(one), `black past the hole: ${one}`).toBe(true)
    // Inside it: the picture under the dashboard.
    for (const one of up.at.slice(3)) expect(clear(one), `open inside the hole: ${one}`).toBe(true)
    // exe: sights-art.md § `target` — 82 dark grey texels, one a pixel.
    expect(up.grey, 'the crosshair’s dark grey pixels').toBe(82)
    // exe: weapons/fire/sights-sway.md § The shot goes where the picture showed — it
    // is the view that sways, and the cross stays where it is.
    await advance(page, 1000)
    expect((await readHud(page, spots)).grey, 'the crosshair a second on').toBe(82)
  } finally {
    await release(page, 'aimMode')
  }
  // exe: 0x49F8A9 — leaving 0x0E drops the flag: the overlay goes.
  await drawnOutOf(page, 'scope')
  const down = await readHud(page, spots)
  for (const one of down.at.slice(0, 3)) expect(clear(one), `no mask left: ${one}`).toBe(true)
  expect(down.grey, 'no crosshair left').toBe(0)

  expect(app.errors()).toEqual([])
})

test('down a pillbox’s gun the barrel cam lays two black bars 240 wide, and the crosshair', async ({ app }) => {
  const { page } = app
  await openBattle(page)
  expect(await swapMap(page, 'PROVING')).toBe(true)

  // In through its door, the way e2e/002/camera.spec.ts gets in.
  const pillbox = provingGroundObjects().find((one) => one.name === 'PILLBOX')
  if (!pillbox) throw new Error('the proving ground places no PILLBOX')
  const box = boxOf(pillbox)
  const reach = box.halfX + 40
  const at = { x: box.x + Math.cos(box.turn) * reach, z: box.z - Math.sin(box.turn) * reach }
  await warp(page, at.x, at.z, Math.atan2(box.x - at.x, box.z - at.z))
  await expect.poll(() => shelterOf(page).then((one) => one.doorway), { timeout: 4000 }).toBe(pillbox.id)
  await tap(page, 'action')
  await expect
    .poll(() => shelterOf(page).then((one) => one.inside), { timeout: 6000, message: 'he never got in' })
    .toBe(pillbox.id)
  expect(await chooseSkill(page, 45), 'the HMG is not in the pillbox menu').toBe(true)

  const { width, height } = await sizeOf(page)
  const mid = height / 2
  const spots: [number, number][] = [
    [2, mid + 60],
    [237, mid + 60],
    [width - 237, mid + 60],
    [width - 3, mid + 60],
    [243, mid + 60],
    [width - 243, mid + 60],
    [width / 2, 20]
  ]
  // exe: barrel-cam.md — the aim view held with 45 is mode 0x11 (0x492E46).
  await holdClock(page)
  await press(page, 'aimMode')
  try {
    await drawnIn(page, 'barrel')
    await page.screenshot({ path: test.info().outputPath('views-barrel-bars.png') })
    const up = await readHud(page, spots)
    // exe: barrel-cam-sights.md — the pig is in its pillbox, state 4: the bars,
    // x 0..239 and W − 240..W − 1, opaque black (0x457EEB..0x457F85)…
    for (const one of up.at.slice(0, 4)) expect(black(one), `black in a bar: ${one}`).toBe(true)
    // …the strip between them open, and no mask over it (0x457ED5..0x457EDD).
    for (const one of up.at.slice(4)) expect(clear(one), `open between the bars: ${one}`).toBe(true)
    expect(up.grey, 'the crosshair’s dark grey pixels').toBe(82)
  } finally {
    await release(page, 'aimMode')
  }
  // exe: 0x49F8A9 — leaving 0x11 drops the flag: the bars and the crosshair go.
  await drawnOutOf(page, 'barrel')
  const down = await readHud(page, spots)
  for (const one of down.at.slice(0, 4)) expect(clear(one), `no bar left: ${one}`).toBe(true)
  expect(down.grey, 'no crosshair left').toBe(0)

  expect(app.errors()).toEqual([])
})
