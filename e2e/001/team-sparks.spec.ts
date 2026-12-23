// PHASE 001 — the SPARKS off SELECT TEAM's console as it shoots up, and off
// MULTI-PLAYER's, which wears the same layout (ui/kindTwo.ts). The ticks are
// held in unit/kindTwoMotion.spec.ts and a burst's own numbers in
// unit/machinerySparks.spec.ts. What this spec owns is the screen: that the
// bursts are on the frontend's list on those ticks of a real arrival, and that
// they are painted off the console's right side, flying left.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { tap } from '../controller'
import { advanceUntil, holdClock, letClockGo } from '../heldClock'
import { goBack, lightBar } from '../menu'

/** Past the longest a screen takes to come up, its pictures read from the disk
 * meanwhile, in ms of the held clock. */
const SCREEN_UP = 20_000

/** Two bands of the canvas, a burst's site in each: x 600, and y 110 and 189
 * of the half-height space, doubled (exe: 0x424264..0x4242A4). They start right
 * of the glint at (546, 206) and below the one at (593, 90) (exe: table
 * 0x4C0768), so what is added in them is the sparks'. */
const BANDS = [
  { x: 556, y: 190, width: 68, height: 120 },
  { x: 556, y: 350, width: 68, height: 120 }
]

/** What SELECT TEAM showed on one frontend tick. */
interface Look {
  tick: number
  lamp: number
  bursts: number
}

/** What a band holds over the same band with no sparks: the sum of each
 * channel, and where across the screen its red lies. */
interface Gain {
  red: number
  green: number
  blue: number
  x: number
}

interface Hooks {
  pow?: {
    frontendParticles?: { counts(): { clouds: number; bursts: number } }
    teamScreen?: { machinery(): { ticks: number; lamp: number } }
    multiPlayer?: { heard(): string[] }
  }
  /** SELECT TEAM's bands as painted, by tick. */
  teamBands?: Map<number, Uint8ClampedArray[]>
}

const counts = (page: Page): Promise<{ clouds: number; bursts: number }> =>
  page.evaluate(() => {
    const particles = (window as unknown as Hooks).pow?.frontendParticles
    if (!particles) throw new Error('the particle list is not exposed')
    return particles.counts()
  })

/** Choose the lit bar on a held clock with no steam in the air: a cloud drifts
 * on over the next screen. */
async function press(page: Page): Promise<void> {
  await holdClock(page)
  await advanceUntil(page, 'the air is clear', async () => {
    const { clouds, bursts } = await counts(page)
    return clouds === 0 && bursts === 0
  }, SCREEN_UP)
  await tap(page, 'menuSelect')
}

/** SELECT TEAM as it stands, its two bands kept for `gains`. */
const look = (page: Page): Promise<Look> =>
  page.evaluate((bands) => {
    const hooks = window as unknown as Hooks
    const { pow } = hooks
    if (!pow?.teamScreen || !pow.frontendParticles) throw new Error('SELECT TEAM is not up')
    const context = (document.getElementById('team-screen') as HTMLCanvasElement).getContext('2d')
    if (!context) throw new Error('the team screen has no 2d context')
    const { ticks, lamp } = pow.teamScreen.machinery()
    hooks.teamBands ??= new Map()
    hooks.teamBands.set(
      ticks,
      bands.map((band) => context.getImageData(band.x, band.y, band.width, band.height).data)
    )
    return { tick: ticks, lamp, bursts: pow.frontendParticles.counts().bursts }
  }, BANDS)

/** What each band holds on `tick` over what it holds on `still`. */
const gains = (page: Page, tick: number, still: number): Promise<Gain[]> =>
  page.evaluate(
    (o) => {
      const kept = (window as unknown as Hooks).teamBands
      const lit = kept?.get(o.tick)
      const bare = kept?.get(o.still)
      if (!lit || !bare) throw new Error(`no picture of tick ${o.tick} or ${o.still}`)
      return o.bands.map((band, n) => {
        const sum = [0, 0, 0]
        let across = 0
        for (let i = 0; i < lit[n].length; i += 4) {
          const red = lit[n][i] - bare[n][i]
          sum[0] += red
          sum[1] += lit[n][i + 1] - bare[n][i + 1]
          sum[2] += lit[n][i + 2] - bare[n][i + 2]
          across += red * (band.x + ((i / 4) % band.width))
        }
        return { red: sum[0], green: sum[1], blue: sum[2], x: sum[0] === 0 ? 0 : across / sum[0] }
      })
    },
    { tick, still, bands: BANDS }
  )

test('#840 R1: SELECT TEAM throws two bursts a tick off its rising console', async ({ app }) => {
  const { page } = app
  await lightBar(page, 'ONE PLAYER')
  await tap(page, 'menuSelect')
  await expect(page.locator('#oneplayer')).toBeVisible()
  await lightBar(page, 'NEW GAME', 'onePlayer')
  await press(page)
  await advanceUntil(page, 'SELECT TEAM on the screen', () => page.locator('#team').isVisible(), SCREEN_UP)

  // Every tick of the arrival, from its first to well past the last spark.
  const looks = new Map<number, Look>()
  const reach = (tick: number): Promise<void> =>
    advanceUntil(
      page,
      `tick ${tick} of the arrival`,
      async () => {
        const seen = await look(page)
        looks.set(seen.tick, seen)
        return seen.tick >= tick
      },
      SCREEN_UP
    )
  await reach(16)
  await page.locator('#team-screen').screenshot({ path: test.info().outputPath('team-sparks.png') })
  await reach(50)

  // exe: 0x424241 on ticks 10..13 (frontend/select-team-motion.py), two new
  // bursts each (0x424271, 0x4242A4), and a burst is dead on its eighth pump,
  // the first of them on the tick it was thrown (0x41A0B9, 0x42766F).
  const bursts = Array.from({ length: 21 }, (_, i) => looks.get(i + 1)?.bursts)
  expect(bursts, 'bursts on the list, ticks 1 to 21').toEqual([
    0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 4, 6, 8, 8, 8, 8, 6, 4, 2, 0, 0
  ])

  // THE PAINT. The machinery beside the sites stands from tick 16 on
  // (frontend/select-team-motion.py) and only the lamp still changes there, so
  // each band is held against itself, bare, with the lamp on the same picture.
  const over = async (tick: number): Promise<Gain[]> => {
    const lamp = looks.get(tick)?.lamp
    const bare = [...looks.values()].find((one) => one.tick > 21 && one.lamp === lamp)
    if (!bare) throw new Error(`no bare tick with the lamp of tick ${tick}`)
    return gains(page, tick, bare.tick)
  }
  for (const [n, gain] of (await over(16)).entries()) {
    const where = `band ${n}, ${JSON.stringify(gain)}`
    // exe: 0x41A1D0 — hot yellow to dark red, blue always the least; ADDED.
    expect(gain.red, where).toBeGreaterThan(10_000)
    expect(gain.red, where).toBeGreaterThan(gain.green)
    expect(gain.green, where).toBeGreaterThan(gain.blue)
    // exe: 0x424266, 0x424296 — thrown at x 600, five a tick to the left.
    expect(gain.x, where).toBeLessThan(594)
  }
  // …and with the last burst dead nothing is left on the screen.
  expect(await over(20)).toEqual(BANDS.map(() => ({ red: 0, green: 0, blue: 0, x: 0 })))

  await letClockGo(page)
  await goBack(page, 'teamScreen')
  await expect(page.locator('#oneplayer')).toBeVisible()
})

test('#840 R1: MULTI-PLAYER throws them too, heard once', async ({ app }) => {
  const { page } = app
  /** How often the front end has played SPARKS02 (exe: FESounds 24, 0x419FFB). */
  const heard = (): Promise<number> =>
    page.evaluate(() => {
      const view = (window as unknown as Hooks).pow?.multiPlayer
      if (!view) throw new Error('window.pow.multiPlayer is missing')
      return view.heard().filter((name) => name === 'SPARKS02').length
    })
  await lightBar(page, 'MULTI-PLAYER')
  await press(page)
  await advanceUntil(page, 'MULTI-PLAYER on the screen', () => page.locator('#multiplayer').isVisible(), SCREEN_UP)
  const before = await heard()

  // The list, change by change, until it is empty again.
  const seen: number[] = []
  await advanceUntil(
    page,
    'the last of the sparks',
    async () => {
      const { bursts } = await counts(page)
      if (seen.at(-1) !== bursts) seen.push(bursts)
      return seen.length > 1 && bursts === 0
    },
    SCREEN_UP
  )
  // exe: the kind's own arm (0x4253E0, entry 2), so the same four ticks of two.
  expect(seen).toEqual([0, 2, 4, 6, 8, 6, 4, 2, 0])
  // exe: 0x419FEC — SPARKS02 only with no other burst alive.
  expect((await heard()) - before).toBe(1)

  await letClockGo(page)
  await goBack(page, 'multiPlayer')
  await expect(page.locator('#menu')).toBeVisible()
})
