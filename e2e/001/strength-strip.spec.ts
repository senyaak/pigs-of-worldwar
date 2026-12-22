// PHASE 001 — THE BAR'S STRENGTH STRIP (#729): in a death match a pig killed
// drops the tall bar with a slice of each side's health across it and every
// team's score at the top left, and it goes up again after 4 seconds; a round's
// first turn drops it too. `turns/strength-strip.md` in the disasm repo.
// Checked on the dashboard's canvas, `#battle-hud`.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { TEAM_COLOURS } from '../../src/lib/game/nations'
import { STRIP_WIDTH } from '../../src/lib/game/strengthStrip'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, hud, landed, skipTurn } from '../controller'
import { advance, advanceUntil, holdClock, letClockGo } from '../heldClock'
import { choose, startSkirmish } from '../menu'
import { EXE_FRAME_MS } from '../view'

type Page = import('@playwright/test').Page

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** What the spec reads of the battle's debug surface (three/debug.ts). */
type StripWindow = {
  pow: {
    debug: {
      squads(): { name: string; skin: number; pigs: { id: number; health: number }[] }[]
      fell(id: number): void
      aftermath(): boolean
    }
  }
}

type Colour = readonly [number, number, number]

/** The dashboard is laid out in 640 × 480 units (ui/hud/layout.ts). */
const AUTHORED_HEIGHT = 480
/** The bar's left end, the screen's centre − 120 (`tutorial/bar.md`, 0x45E567),
 * and the strip a pixel in from it (0x45F035..0x45F03E). */
const STRIP_LEFT = -120 + 1
/** The strip's two rows meet 8 under its top, which is 30 at rest
 * (0x45EFB3..0x45EFF6, 0x45F152): there both rows are the side's own colour. */
const STRIP_SEAM = 30 + 8

/** The side a pixel of the strip's seam belongs to, by its colour, or −1. Read
 * two frames on, or off the frame a held clock stands on. */
const stripSeam = (page: Page, colours: readonly Colour[]): Promise<number[]> =>
  page.evaluate(
    async ({ authored, left, seam, width, colours }) => {
      if (!window.heldClock || !window.heldClock.held()) {
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      }
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const scale = canvas.height / authored
      const centre = canvas.width / scale / 2
      const row = canvas.getContext('2d')!.getImageData(0, Math.floor(seam * scale), canvas.width, 1).data
      const out: number[] = []
      for (let x = 0; x < width; x++) {
        const at = 4 * Math.floor((centre + left + x + 0.5) * scale)
        const [r, g, b] = [row[at], row[at + 1], row[at + 2]]
        out.push(colours.findIndex(([cr, cg, cb]) => Math.abs(r - cr) + Math.abs(g - cg) + Math.abs(b - cb) < 40))
      }
      return out
    },
    { authored: AUTHORED_HEIGHT, left: STRIP_LEFT, seam: STRIP_SEAM, width: STRIP_WIDTH, colours }
  )

/** Pixels of `colour` in a band of the screen's top left, in authored units. */
const inkAt = (page: Page, colour: Colour, top: number, bottom: number): Promise<number> =>
  page.evaluate(
    ({ authored, colour, top, bottom }) => {
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const scale = canvas.height / authored
      const y = Math.floor(top * scale)
      const pixels = canvas.getContext('2d')!.getImageData(0, y, Math.floor(320 * scale), Math.floor((bottom - top) * scale)).data
      let count = 0
      for (let i = 0; i < pixels.length; i += 4) {
        const near = Math.abs(pixels[i] - colour[0]) + Math.abs(pixels[i + 1] - colour[1]) + Math.abs(pixels[i + 2] - colour[2])
        if (pixels[i + 3] > 200 && near < 60) count++
      }
      return count
    },
    { authored: AUTHORED_HEIGHT, colour, top, bottom }
  )

/** Each side's longest unbroken run along the seam: a slice is one, where the
 * name plates, lettered in the same colours on the same canvas (ui/hud/plates.ts),
 * leave only a letter's width. */
interface Run {
  start: number
  length: number
}
const runs = (seam: readonly number[], sides: number): Run[] =>
  Array.from({ length: sides }, (_, side) => {
    let best: Run = { start: -1, length: 0 }
    let start = -1
    seam.forEach((one, x) => {
      if (one !== side) {
        start = -1
        return
      }
      if (start < 0) start = x
      if (x - start + 1 > best.length) best = { start, length: x - start + 1 }
    })
    return best
  })
/** The page's clock, ms: the game's own time while it is held. */
const clockNow = (page: Page): Promise<number> => page.evaluate(() => performance.now())

/** The bar's drop-in curve: ten frames, past its place and back (0x4D0190). */
const DROP_FRAMES = 10

/** Longer than any letter of a plate, shorter than either slice here. */
const SLICE_RUN = 40

test('a death in a death match drops the strip and the score lines, up again after 4 seconds; a round\'s first turn drops it', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await startSkirmish(page, 'DEATH MATCH', 'THE LAKE')
  await landed(page)
  await beginTurn(page)

  const squads = await page.evaluate(() => (window as unknown as StripWindow).pow.debug.squads())
  expect(squads.length).toBe(2)
  const colours = squads.map((squad) => TEAM_COLOURS[squad.skin])
  expect(squads[0].skin, 'two nations, two colours').not.toBe(squads[1].skin)
  const strengths = squads.map((squad) => squad.pigs.reduce((sum, pig) => sum + pig.health, 0))

  // Side B's first pig, killed on side A's turn: the respawn's last call queues
  // the strip (exe: 0x467803).
  await holdClock(page)
  await page.evaluate(() => {
    const { debug } = (window as unknown as StripWindow).pow
    debug.fell(debug.squads()[1].pigs[0].id)
  })
  // exe: 0x45F095..0x45F0A6 — side A's slice is trunc(A / (A + B) · 240), a
  // pixel short, side B's the rest, A first in the side list's order; the
  // health is the sum the battle's start made (0x496939), the death not summed
  // until the next turn's top (0x48FC83). Read once the bar is at rest, its
  // curve's overshoot past: it crosses the place on its way down.
  const share = Math.trunc((strengths[0] * STRIP_WIDTH) / (strengths[0] + strengths[1]))
  const slices = async (): Promise<boolean> => {
    const [a, b] = runs(await stripSeam(page, colours), 2)
    return Math.abs(a.length - (share - 1)) <= 2 && Math.abs(b.length - (STRIP_WIDTH - share)) <= 2 && a.start < b.start
  }
  await advanceUntil(page, 'side A\'s slice then side B\'s across the bar', slices, 30_000)
  const downAt = await clockNow(page)
  await advance(page, DROP_FRAMES * EXE_FRAME_MS)
  expect(await slices(), 'side A\'s slice then side B\'s, with the bar at rest').toBe(true)
  await page.screenshot({ path: test.info().outputPath('strength-strip-death.png') })

  // exe: 0x45F700 — the score lines at x 10, y 10 + 24 · rank: A killed, so
  // A's 2 ranks over B's 0 (0x499240), each in its team's colour
  // (0x45F79C..0x45F7D2).
  expect(await inkAt(page, colours[0], 10, 34), 'side A\'s line first').toBeGreaterThan(20)
  expect(await inkAt(page, colours[1], 34, 58), 'side B\'s line under it').toBeGreaterThan(20)

  // exe: 0x45EC95, 0x45E776..0x45E783 — 400 hundredths past the drop's first
  // frame, then it goes up.
  await advanceUntil(
    page,
    'the strip up again',
    async () => Math.max(...runs(await stripSeam(page, colours), 2).map((run) => run.length)) < SLICE_RUN,
    15_000
  )
  const shownFor = ((await clockNow(page)) - downAt) / 1000
  await letClockGo(page)
  expect(shownFor, 'seconds the strip was seen').toBeGreaterThan(3.3)
  expect(shownFor, 'seconds the strip was seen').toBeLessThan(5.5)

  // exe: 0x4965F9..0x496613, 0x497304..0x497324 — handover 2 of two sides is a
  // round's first turn. A press while the camera rides the blast is lost
  // (`turns/aftermath.md`).
  await expect
    .poll(() => page.evaluate(() => (window as unknown as StripWindow).pow.debug.aftermath()), {
      message: 'the aftermath ends',
      timeout: 20_000
    })
    .toBe(false)
  await skipTurn(page)
  await expect.poll(async () => (await hud(page)).side, { message: 'side B\'s turn', timeout: 20_000 }).toBe(squads[1].name)
  await landed(page)
  await beginTurn(page)
  await skipTurn(page)
  await expect.poll(async () => (await hud(page)).turn, { message: 'the second round', timeout: 20_000 }).toBe(2)
  await expect
    .poll(async () => Math.min(...runs(await stripSeam(page, colours), 2).map((run) => run.length)), {
      message: 'the round\'s strip',
      timeout: 30_000,
      intervals: [50]
    })
    .toBeGreaterThanOrEqual(SLICE_RUN)
  await page.screenshot({ path: test.info().outputPath('strength-strip-round.png') })

  await leaveBattle(page)
  expect(app.errors()).toEqual([])
})
