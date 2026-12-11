// PHASE 001 — THE PRYING PIGS SHOW (`pigmap/films.md` § 3, 0x4821C0): a team
// named PRYING PIGS gets every film in a row from START in place of the
// mission, once a battle has come back — and is back on the squad after.
//
// It runs in an app of its own, launched for it, so the launch's first visit
// to the frontend is this spec's: that visit's exit to a mission does not
// test the flag (0x47E009..0x47E0F7), so the first mission starts, and the
// show comes only after a battle (0x47E88B). The film is checked on what it
// DRAWS (docs/testing.md): FMV 01's picture over the whole 640×480 canvas,
// every texel a 2×2 block (0x43EE25..0x43EE4D).

import type { Page } from '@playwright/test'

import { expect, leaveBattle, test } from '../app'
import { PHASE_ENV, launchApp } from '../launch'
import { tap } from '../controller'
import { filmPaint } from '../film'
import { choose, leaveSquad, raiseCampaign, startMission } from '../menu'

type ShowView = { flag(): boolean; visit(): string; shown(): string[] }
type FilmView = { playing(): string | null; frame(): number }
type Pow = { pryingPigs?: ShowView; film?: FilmView; playerScreen?: { flipping(): boolean } }

/** fetext 751, the name 0x42B1F0 compares the team's with (0x42B305). */
const PRYING = 'PRYING PIGS'

/** One of the show's reads (main.ts, `pow.pryingPigs`). */
const show = <K extends keyof ShowView>(page: Page, read: K): Promise<ReturnType<ShowView[K]>> =>
  page.evaluate((key) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.pryingPigs) throw new Error('no pow.pryingPigs')
    return pow.pryingPigs[key]()
  }, read) as Promise<ReturnType<ShowView[K]>>

/** One of the film player's reads (ui/film.ts). */
const film = <K extends keyof FilmView>(page: Page, read: K): Promise<ReturnType<FilmView[K]>> =>
  page.evaluate((key) => {
    const pow = (window as unknown as { pow: Pow }).pow
    if (!pow.film) throw new Error('no pow.film')
    return pow.film[key]()
  }, read) as Promise<ReturnType<FilmView[K]>>

/** Wait until `name` is the film on the screen and has drawn a frame. */
const filmUp = async (page: Page, name: string): Promise<void> => {
  await expect.poll(() => film(page, 'playing')).toBe(name)
  await expect.poll(() => film(page, 'frame')).toBeGreaterThanOrEqual(0)
}

/** START MISSION on the squad, once it has driven in, and YES to PLAY
 * TRAINING MISSION? — the campaign still stands at position 0. */
const startAndAnswer = async (page: Page): Promise<void> => {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const pow = (window as unknown as { pow: Pow }).pow
          return pow.playerScreen ? pow.playerScreen.flipping() : true
        }),
      { message: 'the player screen is still driving in' }
    )
    .toBe(false)
  await tap(page, 'menuSelect')
  await expect(page.locator('#ask')).toBeVisible()
  await choose(page, 'YES', 'askTraining')
}

test('PRYING PIGS: the first mission starts; after a battle START plays the show and comes back', async () => {
  test.setTimeout(120_000)
  const launched = await launchApp({ envFile: PHASE_ENV })
  const { page } = launched
  try {
    await raiseCampaign(page, PRYING)
    // exe: 0x42CEAD → 0x42B1F0 — the squad's entry compares the name with
    // fetext 751 and raises [0x5207AA] (0x42B346); one side keeps it (0x42B362).
    expect(await show(page, 'flag')).toBe(true)
    expect(await show(page, 'visit')).toBe('cold')

    // The launch's first visit returns along the cold path, which does not
    // test the flag (exe: 0x47E009..0x47E0F7): the training ground starts.
    await startMission(page)
    await expect(page.locator('#battle')).toBeVisible()
    await leaveBattle(page)
    await expect(page.locator('#player')).toBeVisible()
    // exe: 0x47E82E — the battle came back through the host's
    // between-missions call.
    expect(await show(page, 'visit')).toBe('betweenMissions')

    // START again: the host tests the flag (exe: 0x47E88B) and plays the
    // show instead of the mission (0x47E894) — fmv 01 first (0x4821C6).
    await startAndAnswer(page)
    await expect(page.locator('#film')).toBeVisible()
    await filmUp(page, 'fmv 01')
    // pigmap/bink.md: FMV 01 opens on black until frame 251; past it the
    // picture covers the whole screen at twice its size.
    await expect.poll(() => film(page, 'frame'), { timeout: 20_000 }).toBeGreaterThan(260)
    await expect
      .poll(
        async () => {
          const paint = await filmPaint(page)
          return paint.colours > 50 && paint.box[0] < 160 && paint.box[1] < 120 && paint.box[2] >= 480 && paint.box[3] >= 360
        },
        { message: 'FMV 01 did not paint the 640×480 screen' }
      )
      .toBe(true)
    expect((await filmPaint(page)).blocks, 'a texel of FMV 01 was not drawn at twice its size').toBe(true)

    // ESC during fmv 01 ends it, and the show goes on: the skip-the-rest flag
    // is wiped after fmv 02 (exe: 0x4821DB), which shows nothing (0x43EF22).
    await tap(page, 'skipRest')
    await tap(page, 'boundControl')
    await filmUp(page, 'fmv 03')

    // ESC during fmv 03 ends it and the show with it (exe: 0x4821E7), and
    // the frontend opens again in mode 1, the squad, no load screen and no
    // mission (0x47E899..0x47E89B).
    await tap(page, 'skipRest')
    await tap(page, 'boundControl')
    await expect(page.locator('#player')).toBeVisible()
    await expect(page.locator('#film')).toBeHidden()
    await expect(page.locator('#battle')).toBeHidden()
    expect(await show(page, 'shown')).toEqual(['fmv 01', 'fmv 03'])

    // Nothing in the show lowers the flag (exe: 0x4821C0..0x482207): START
    // plays it again.
    expect(await show(page, 'flag')).toBe(true)
    await startAndAnswer(page)
    await filmUp(page, 'fmv 01')
    await tap(page, 'boundControl')
    await filmUp(page, 'fmv 03')
    await tap(page, 'skipRest')
    await tap(page, 'boundControl')
    await expect(page.locator('#player')).toBeVisible()

    // The main menu lowers it (exe: 0x42CE48).
    await leaveSquad(page)
    expect(await show(page, 'flag')).toBe(false)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
  }
})
