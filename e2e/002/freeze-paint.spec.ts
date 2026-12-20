// PHASE 002 (app) — 24 FREEZE ON THE SCREEN: the frozen pig's blue heart, and the
// card ">S MISSES A TURN!", which a pig the poison kills does not get. The
// canister's cyan clouds are gas-cloud.spec.ts.
//
// `weapons/gas.md` § FREEZE in the disasm repo. The rules are
// unit/freeze.spec.ts, unit/gas.spec.ts and e2e/002/freeze.spec.ts; a debug
// read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so every check here reads pixels.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud, skipTurn } from '../controller'
import { openBattle } from '../load'
import { FULLY_IN } from '../../src/lib/game/platesUp'
import { AUTHORED_HEIGHT } from '../../src/renderer/src/ui/hud/layout'
import { CARD_Y } from '../../src/renderer/src/ui/titleCard'

type Page = import('@playwright/test').Page

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** Pixels of the frozen heart's blue on the dashboard: the white heart art
 * multiplied by (100,100,230) (ui/sprites.ts `tinted`), blue well over both
 * the other channels. */
const heartBlue = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
    const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
    const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let i = 0; i < pixels.length; i += 4) {
      const [r, g, b, a] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]]
      if (a > 200 && b >= 110 && b >= 1.8 * r && b >= 1.8 * g) count++
    }
    return count
  })

test('a frozen pig\'s heart turns BLUE on its name plate', async ({ app }) => {
  const { page } = app
  await openBattle(page, 'LIBERATE')
  await expect
    .poll(async () => (await hud(page)).plates, { message: 'the camera comes to rest and the plates come up' })
    .toBe(FULLY_IN)
  const before = await heartBlue(page)
  // Every pig frozen, so every plate on screen carries the bit; the acting pig's
  // own is one of them.
  await page.evaluate(() => {
    const debug = window.pow!.debug!
    for (const pig of debug.faces()) debug.freeze(pig.id)
  })
  // exe: weapons/gas.md § FREEZE, 0x45A6C1..0x45A6DB — bit 2 takes index 2 of
  // the status colours at 0x4CF2A0, (100,100,230).
  await expect
    .poll(async () => (await heartBlue(page)) - before, { message: 'blue hearts on the plates' })
    .toBeGreaterThan(150)
  expect(app.errors()).toEqual([])
})

/** Opaque ink in the card's band across the whole dashboard (ui/titleCard.ts,
 * `CARD_Y`, in the 640×480 units the dashboard is laid out in). */
const cardInk = (page: Page): Promise<number> =>
  page.evaluate(
    async ({ authored, top }) => {
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      const canvas = document.getElementById('battle-hud') as HTMLCanvasElement
      const scale = canvas.height / authored
      const y = Math.floor((top - 4) * scale)
      const pixels = canvas.getContext('2d')!.getImageData(0, y, canvas.width, Math.ceil(28 * scale)).data
      let count = 0
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 200) count++
      return count
    },
    { authored: AUTHORED_HEIGHT, top: CARD_Y }
  )

test('the side whose next pig is frozen misses its turn, and the card says so', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page, 'LIBERATE')
  // Every pig of every other side frozen: whichever slot comes up next is.
  const frozen = await page.evaluate(() => {
    const debug = window.pow!.debug!
    const acting = debug.hud().side
    const ours = new Set(
      debug
        .squads()
        .filter((side) => side.name === acting)
        .flatMap((side) => side.pigs.map((pig) => pig.name))
    )
    const theirs = new Set(
      debug
        .squads()
        .filter((side) => side.name !== acting)
        .flatMap((side) => side.pigs.map((pig) => pig.name))
    )
    const ids = debug
      .faces()
      .filter((pig) => theirs.has(pig.name) && !ours.has(pig.name))
      .map((pig) => pig.id)
    for (const id of ids) debug.freeze(id)
    return ids.length
  })
  expect(frozen, 'pigs of the other sides frozen').toBeGreaterThan(0)
  const quiet = await cardInk(page)
  await skipTurn(page)
  // exe: weapons/gas.md § FREEZE, 0x48F8E0 — the next pig cannot act: mode 3.
  await expect.poll(async () => (await hud(page)).missing, { message: 'the card of a missed turn' }).toBe(true)
  const up = await cardInk(page)
  // exe: 0x45BD43 — gtext 167 with the side's name, on the centred card.
  expect(up - quiet, `the card's ink: ${up} against ${quiet} with no card`).toBeGreaterThan(1500)
  // …and it goes by itself, to the next side's GET READY (0x491093, 0x4910A1).
  await expect
    .poll(async () => (await hud(page)).missing, { timeout: 8000, message: 'the card goes' })
    .toBe(false)
  await beginTurn(page)
  expect(app.errors()).toEqual([])
})

/** The frames of the other side's turn, and how many had either card up. */
interface SeenOfTurn {
  frames: number
  missing: number
  starting: number
  over: boolean
}

test('a pig the poison kills as its turn comes shows no card: the turn walks away', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page, 'LIBERATE')
  // Every pig of the other sides poisoned and brought to ten points, none
  // frozen: whichever slot comes up next dies of the top-of-turn pass.
  const ours = (await hud(page)).side
  await page.evaluate((acting) => {
    const debug = window.pow!.debug!
    // Both lists go side by side, each side's pigs in its own order.
    const health = debug.health()
    const pigs = debug.squads().flatMap((side) => side.pigs.map(({ id }) => ({ id, side: side.name })))
    pigs.forEach(({ id, side }, at) => {
      if (side === acting) return
      debug.poison(id)
      debug.wound(id, health[at].health - 10)
    })
  }, ours)
  await beginTurn(page)
  const quiet = await cardInk(page)
  // Every frame of the other side's turn, for a card of any kind.
  await page.evaluate((acting) => {
    const debug = window.pow!.debug!
    const seen: SeenOfTurn = { frames: 0, missing: 0, starting: 0, over: false }
    Object.assign(window, { seenOfTurn: seen })
    const look = (): void => {
      const now = debug.hud()
      if (now.side !== acting) {
        seen.frames++
        if (now.missing) seen.missing++
        if (now.starting) seen.starting++
      } else if (seen.frames > 0) {
        seen.over = true
        return
      }
      requestAnimationFrame(look)
    }
    look()
  }, ours)
  await skipTurn(page)
  expect((await hud(page)).side, 'the other side\'s turn').not.toBe(ours)
  // exe: turns/lost-turn-corpse.md § The lost turn, way 1 (0x467D4F, 0x4944DA),
  // and turns/poison-death-turn-start.md (0x45B950) — mode 13, which draws no
  // card: the band is as bare as it was in play.
  const ink = await cardInk(page)
  expect(ink, `the card's ink: ${ink} against ${quiet} in play`).toBeLessThanOrEqual(quiet)
  const seen = (): Promise<SeenOfTurn> =>
    page.evaluate(() => (window as unknown as { seenOfTurn: SeenOfTurn }).seenOfTurn)
  await expect.poll(async () => (await seen()).over, { timeout: 20_000, message: 'our turn again' }).toBe(true)
  expect(await seen()).toMatchObject({ missing: 0, starting: 0 })
})
