// PHASE 002 (app) — 24 FREEZE ON THE SCREEN: the canister's cyan clouds, the
// frozen pig's blue heart, and the card ">S MISSES A TURN!".
//
// `weapons/gas.md` § FREEZE in the disasm repo. The rules are
// unit/freeze.spec.ts, unit/gas.spec.ts and e2e/002/freeze.spec.ts; a debug
// read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so every check here reads pixels.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud, press, release, skipTurn } from '../controller'
import { openBattle } from '../load'
import { AUTHORED_HEIGHT, PLATE_DELAY } from '../../src/renderer/src/ui/hud/layout'
import { CARD_Y } from '../../src/renderer/src/ui/titleCard'
import { cloudChannel } from '../../src/lib/game/cloud'

type Page = import('@playwright/test').Page

const FREEZE = 24

/** exe: weapons/gas.md § FREEZE — effect 0x5D is particle type 0x1F, colour
 * (0,15,20) five-bit (0x48B3B4). */
const CYAN: [number, number, number] = [0, 15, 20]

/** Cloud sprites that must show cyan over the bare picture on one frozen frame. */
const CYAN_FLOOR = 5

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

/**
 * Watch the battle until the freeze's clouds are up, then freeze it on one frame
 * and draw the same look, from a fixed eye, with the effects and without them:
 * the two differ by the effects and nothing else. Resolves with how many cyan
 * sprites, of how many shown, moved their pixel toward the cloud's colour.
 */
const cyanShown = (page: Page, drawn: [number, number, number]): Promise<{ shown: number; cyan: number }> =>
  page.evaluate(
    ({ authored, drawn }) =>
      new Promise<{ shown: number; cyan: number }>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 20_000
        let best = { shown: 0, cyan: 0 }
        let frames = 0
        const sample = (): void => {
          if (performance.now() >= deadline) {
            const colours = [...new Set(debug.fireball().map((one) => one.colour.join(',')))]
            reject(
              new Error(
                `no cyan cloud in 20 s; best ${JSON.stringify(best)}; clouds drawn ${colours.join(' / ')}; live ${debug.grenades().length}`
              )
            )
            return
          }
          // No freeze until a cyan cloud is up: a pause suspends the one audio
          // context and lets go of every held key (ui/battle/pause.ts), so the
          // frozen reads start once the thing to be read is there
          // (docs/testing.md, "A freeze is not free"; #528).
          if (!debug.fireball().some((one) => one.colour.every((channel, i) => channel === authored[i]))) {
            requestAnimationFrame(sample)
            return
          }
          battle.pause(true)
          debug.paintEffects(true)
          const sprites = debug
            .fireball()
            .filter((one) => one.colour.every((channel, i) => channel === authored[i]))
          if (sprites.length === 0) {
            battle.pause(false)
            requestAnimationFrame(sample)
            return
          }
          const n = sprites.length
          const at = {
            x: sprites.reduce((s, one) => s + one.x, 0) / n,
            y: sprites.reduce((s, one) => s + one.y, 0) / n,
            z: sprites.reduce((s, one) => s + one.z, 0) / n
          }
          const eye = { x: at.x, y: at.y + 600, z: at.z + 1100 }
          const { view, projection, width, height } = debug.lensFrom(eye, at)
          const through = (m: number[], v: number[]): number[] =>
            [0, 1, 2, 3].map((row) => m[row] * v[0] + m[row + 4] * v[1] + m[row + 8] * v[2] + m[row + 12] * v[3])
          const spots: [number, number][] = []
          for (const sprite of sprites) {
            const clip = through(projection, through(view, [sprite.x, sprite.y, sprite.z, 1]))
            if (clip[3] <= 0) continue
            const x = Math.floor(((clip[0] / clip[3] + 1) / 2) * width)
            const y = Math.floor(((1 - clip[1] / clip[3]) / 2) * height)
            if (x < 0 || y < 0 || x >= width || y >= height) continue
            spots.push([x, y])
          }
          const lit = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(false)
          const bare = debug.pixelsFrom(eye, at, spots)
          debug.paintEffects(true)
          battle.pause(false)
          const away = (pixel: number[]): number =>
            Math.hypot(pixel[0] - drawn[0], pixel[1] - drawn[1], pixel[2] - drawn[2])
          let cyan = 0
          spots.forEach((_, i) => {
            // Toward the cloud's colour by a fifth of the way at least, red
            // falling and blue rising against it: cyan, not merely brighter.
            const [r, , b] = lit[i]
            const [br, , bb] = bare[i]
            if (away(lit[i]) <= 0.8 * away(bare[i]) && r < br && b - r > bb - br) cyan++
          })
          if (cyan > best.cyan) best = { shown: spots.length, cyan }
          if (best.cyan >= 5 || ++frames >= 40) {
            resolve(best)
            return
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }),
    { authored: CYAN, drawn }
  )

test('the freeze canister trails CYAN clouds on the canvas', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // CAMP's snow: a pale floor, so the cyan laid over it stands out.
  await openBattle(page)
  expect(await give(page, FREEZE)).toBe(true)
  await expect
    .poll(() => page.evaluate(() => window.pow!.debug!.holding()))
    .toBe(FREEZE)
  // A bare tap drops it at the pig's feet; from frame 15 it streams.
  await press(page, 'fire')
  await release(page, 'fire')
  await expect
    .poll(() => page.evaluate(() => window.pow!.debug!.grenades().length), {
      timeout: 4000,
      message: 'the canister to leave the hand'
    })
    .toBeGreaterThan(0)
  // exe: weapons/gas.md § FREEZE — 0x5D, drawn through the cloud channel the
  // way every five-bit cloud colour is (lib/game/cloud.ts).
  const drawn: [number, number, number] = [cloudChannel(CYAN[0]), cloudChannel(CYAN[1]), cloudChannel(CYAN[2])]
  const seen = await cyanShown(page, drawn)
  console.log(`cyan sprites ${seen.cyan} of ${seen.shown} shown`)
  expect(seen.cyan, `cyan over the bare picture: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(CYAN_FLOOR)
  expect(app.errors()).toEqual([])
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
    .poll(async () => (await hud(page)).still, { message: 'the pig settles and the plates come up' })
    .toBeGreaterThan(PLATE_DELAY + 0.5)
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
