// PHASE 001 — CREDITS (record 45, kind 16), the screen OPTIONS' CREDITS bar
// goes to (ui/credits.ts). The rules — the clock, the wrap, the ten-tick
// wait, the leave — are `unit/credits.spec.ts`; this opens the screen, times
// the scroll against the wall clock, checks the rows where they are DRAWN, all
// the way to the last, and leaves it by every way it has.

import { existsSync } from 'node:fs'
import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { test } from '../app'
import { tap } from '../controller'
import { choose, goBack, labels, lightBar, values } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

interface Drawn {
  row: number
  y: number
  nameX: number
  roleX: number
  nameWidth: number
  roleWidth: number
  height: number
}

interface CreditsHooks {
  phase(): string
  scroll(): number
  drawn(): Drawn[]
}

const drawn = (page: Page): Promise<Drawn[]> =>
  page.evaluate(() => {
    const found = (window as unknown as { pow?: { credits?: CreditsHooks } }).pow?.credits
    if (!found) throw new Error('window.pow.credits is missing')
    return found.drawn()
  })

const phase = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const found = (window as unknown as { pow?: { credits?: CreditsHooks } }).pow?.credits
    if (!found) throw new Error('window.pow.credits is missing')
    return found.phase()
  })

/** The canvas whole and the rows the same frame drew, read together so the
 * two cannot come from different frames. */
const snapshot = (page: Page): Promise<{ pixels: number[]; rows: Drawn[] }> =>
  page.evaluate(() => {
    const canvas = document.getElementById('credits-screen') as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) throw new Error('#credits-screen has no 2d context')
    const found = (window as unknown as { pow?: { credits?: CreditsHooks } }).pow?.credits
    if (!found) throw new Error('window.pow.credits is missing')
    return {
      pixels: Array.from(context.getImageData(0, 0, canvas.width, canvas.height).data),
      rows: found.drawn()
    }
  })

const WIDTH = 640
const HEIGHT = 480

/** How many pixels of a box differ between two frames. */
function changed(a: number[], b: number[], box: { x: number; y: number; width: number; height: number }): number {
  let count = 0
  for (let y = Math.max(0, box.y); y < Math.min(HEIGHT, box.y + box.height); y++) {
    for (let x = Math.max(0, box.x); x < Math.min(WIDTH, box.x + box.width); x++) {
      const i = (y * WIDTH + x) * 4
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) count++
    }
  }
  return count
}

/** OPTIONS, then its CREDITS bar. */
async function openCredits(page: Page): Promise<void> {
  await lightBar(page, 'CREDITS', 'options')
  await tap(page, 'menuSelect')
  await expect(page.locator('#credits')).toBeVisible()
}

test('CREDITS: the rows scroll by the clock to the last, and SELECT, ESC and a click leave', async ({ app }) => {
  // exe: the last row leaves the top 24.1 s in (frontend/credits.md, the
  // scroll at 0x424AFD), and this waits it out on the wall clock.
  test.setTimeout(90_000)
  const { page } = app
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await page.mouse.move(0, 0)
  await openCredits(page)

  // fetext 503 + 2i and 504 + 2i, 18 rows (0x42911B, 0x42914E; the count
  // [0x4C0EE8 + 4·45] = 18). The first name carries its three leading spaces.
  const names = await labels(page, 'credits')
  const roles = await values(page, 'credits')
  expect(names).toHaveLength(18)
  expect(names[0].trim()).toBe('WAR HEROES')
  expect(names[17]).toBe('MATT DONKIN')
  expect(roles[17]).toBe('VERSION CONTROL')

  // THE SPEED, against the wall clock: one unit every 10 ms of timeGetTime
  // (exe: 0x424AFD..0x424B1A), 100 units a second, squeezed by 480/820 to
  // about 58.5 pixels a second (0x41ADD0).
  await expect.poll(async () => (await drawn(page)).some((one) => one.row === 0), { message: 'the first row is drawn' }).toBe(true)
  const timed = await page.evaluate(async () => {
    const found = (window as unknown as { pow?: { credits?: CreditsHooks } }).pow?.credits
    if (!found) throw new Error('window.pow.credits is missing')
    const read = (): { at: number; y: number; row0: number } => {
      const first = found.drawn().find((one) => one.row === 0)
      if (!first) throw new Error('row 0 is not drawn')
      return { at: performance.now(), y: found.scroll(), row0: first.y }
    }
    const from = read()
    await new Promise((done) => setTimeout(done, 3000))
    const to = read()
    return { from, to }
  })
  const seconds = (timed.to.at - timed.from.at) / 1000
  const units = (timed.to.y - timed.from.y) / seconds
  // A frame's 40 ms either side is at most four units over three seconds.
  expect(units, 'the scroll falls 100 units a second').toBeGreaterThan(-104)
  expect(units).toBeLessThan(-96)
  const pixels = (timed.to.row0 - timed.from.row0) / seconds
  expect(pixels, 'about 58.5 px a second up the screen').toBeGreaterThan(-62)
  expect(pixels).toBeLessThan(-55)
  // The columns at x 100 and 500 of the 1024 squeezed to 640, with no −25 on
  // this kind (0x429131, 0x429160, 0x423E97).
  const first = (await drawn(page))[0]
  expect(first.nameX).toBe(62)
  expect(first.roleX).toBe(312)

  // IT REACHES THE LAST ROW: MATT DONKIN / VERSION CONTROL on the canvas.
  // exe: row 17 is 1360 units under the first and is drawn while its y is
  // −50..900 (0x4290E8, 0x4290EF); on screen once its top is under 480.
  await expect
    .poll(async () => (await drawn(page)).some((one) => one.row === 17 && one.y + one.height < HEIGHT), {
      message: 'the last row comes onto the screen',
      timeout: 25_000
    })
    .toBe(true)
  const withLast = await snapshot(page)
  // …and after it the bare backdrop, nothing drawn until the wrap at −9440
  // (0x424AD8), 104.4 s in.
  await expect
    .poll(async () => (await drawn(page)).length, { message: 'the last row leaves the top', timeout: 15_000 })
    .toBe(0)
  const bare = await snapshot(page)
  expect(bare.rows).toEqual([])
  expect(await phase(page), 'still on the screen, the list over').toBe('here')

  // THE PAINT CHECK: every row the frame says it drew changed the backdrop
  // where it says, and nothing outside those boxes changed at all.
  const last = withLast.rows.find((one) => one.row === 17)
  if (!last) throw new Error('row 17 was not in the frame read with it')
  const nameBox = { x: last.nameX, y: last.y, width: last.nameWidth, height: last.height }
  const roleBox = { x: last.roleX, y: last.y, width: last.roleWidth, height: last.height }
  expect(changed(withLast.pixels, bare.pixels, nameBox), 'MATT DONKIN is painted').toBeGreaterThan(50)
  expect(changed(withLast.pixels, bare.pixels, roleBox), 'VERSION CONTROL is painted').toBeGreaterThan(50)
  const everywhere = changed(withLast.pixels, bare.pixels, { x: 0, y: 0, width: WIDTH, height: HEIGHT })
  const inRows = withLast.rows.reduce(
    (sum, one) =>
      sum +
      changed(withLast.pixels, bare.pixels, { x: one.nameX, y: one.y, width: one.nameWidth, height: one.height }) +
      changed(withLast.pixels, bare.pixels, { x: one.roleX, y: one.y, width: one.roleWidth, height: one.height }),
    0
  )
  expect(inRows, 'every changed pixel is inside a drawn row').toBe(everywhere)

  // THE KEYS. The arrows do nothing (0x42A739, 0x42AAE8, 0x42AC83 → 0x428462);
  // SELECT is the back routine, to OPTIONS (0x42C8C8 → 0x42D790).
  await tap(page, 'menuUp')
  await tap(page, 'menuLeft')
  expect(await phase(page), 'an arrow does not leave').toBe('here')
  await tap(page, 'menuSelect')
  await expect(page.locator('#options'), 'SELECT goes back to OPTIONS').toBeVisible()

  // …and so is BACKSPACE (0x42D790).
  await openCredits(page)
  await goBack(page, 'credits')
  await expect(page.locator('#options'), 'BACKSPACE goes back to OPTIONS').toBeVisible()

  // ESC goes to the MAIN MENU: OPTIONS carries no overlay link (0x47ED5F).
  await openCredits(page)
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu'), 'ESC goes to the main menu').toBeVisible()

  // THE MOUSE (docs/facts/menu.md): a click anywhere is SELECT.
  await choose(page, 'OPTIONS')
  await expect(page.locator('#options')).toBeVisible()
  await page.mouse.move(0, 0)
  await openCredits(page)
  const box = await page.locator('#credits-screen').boundingBox()
  if (!box) throw new Error('#credits-screen is not laid out')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.locator('#options'), 'a click goes back to OPTIONS').toBeVisible()

  // Back to where the next spec expects the app: the main menu.
  await page.mouse.move(0, 0)
  await goBack(page, 'options')
  await expect(page.locator('#menu')).toBeVisible()

  expect(app.errors()).toEqual([])
})
