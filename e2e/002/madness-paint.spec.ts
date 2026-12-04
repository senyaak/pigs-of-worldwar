// PHASE 002 (app) — 25 MADNESS ON THE SCREEN: the canister's RED clouds, and
// the camera on the pig it sets running.
//
// `weapons/gas.md` § MADNESS in the disasm repo. The rules are
// unit/madness.spec.ts, unit/gas.spec.ts and e2e/002/madness.spec.ts; a debug
// read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so the clouds are read off pixels and the run off the
// DRAWN node and the live camera.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud, press, release } from '../controller'
import { openBattle } from '../load'
import { cloudChannel } from '../../src/lib/game/cloud'

type Page = import('@playwright/test').Page

const MADNESS = 25

/** exe: weapons/gas.md § The cloud itself and § MADNESS — effect 0x5F is
 * particle type 0x21, colour (22,3,0) five-bit (0x48B3B4). */
const RED: [number, number, number] = [22, 3, 0]

/** Cloud sprites that must show red over the bare picture on one frozen frame. */
const RED_FLOOR = 5

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

const give = (page: Page, skill: number): Promise<boolean> =>
  page.evaluate((s) => (window as unknown as { pow: { give(x: number): boolean } }).pow.give(s), skill)

/** Give the acting pig the canister and drop it at its own trotters: a bare tap.
 * From frame 15 it streams over the pig that threw it. */
const dropAtFeet = async (page: Page): Promise<void> => {
  expect(await give(page, MADNESS)).toBe(true)
  await expect.poll(() => page.evaluate(() => window.pow!.debug!.holding())).toBe(MADNESS)
  await press(page, 'fire')
  await release(page, 'fire')
  await expect
    .poll(() => page.evaluate(() => window.pow!.debug!.grenades().length), {
      timeout: 4000,
      message: 'the canister to leave the hand'
    })
    .toBeGreaterThan(0)
}

/**
 * Watch the battle until the madness's clouds are up, then freeze it on one
 * frame and draw the same look, from a fixed eye, with the effects and without
 * them: the two differ by the effects and nothing else. Resolves with how many
 * red sprites, of how many shown, moved their pixel toward the cloud's colour.
 */
const redShown = (page: Page, drawn: [number, number, number]): Promise<{ shown: number; red: number }> =>
  page.evaluate(
    ({ authored, drawn }) =>
      new Promise<{ shown: number; red: number }>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug || !pow.battle) throw new Error('no battle scene is up')
        const { debug, battle } = pow
        const deadline = performance.now() + 20_000
        let best = { shown: 0, red: 0 }
        let frames = 0
        const sample = (): void => {
          if (performance.now() >= deadline) {
            const colours = [...new Set(debug.fireball().map((one) => one.colour.join(',')))]
            reject(
              new Error(
                `no red cloud in 20 s; best ${JSON.stringify(best)}; clouds drawn ${colours.join(' / ')}; live ${debug.grenades().length}`
              )
            )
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
          let red = 0
          spots.forEach((_, i) => {
            // Toward the cloud's colour by a fifth of the way at least, green
            // falling and red rising against it: red, not merely darker.
            const [r, g] = lit[i]
            const [br, bg] = bare[i]
            if (away(lit[i]) <= 0.8 * away(bare[i]) && g < bg && r - g > br - bg) red++
          })
          if (red > best.red) best = { shown: spots.length, red }
          if (best.red >= 5 || ++frames >= 40) {
            resolve(best)
            return
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }),
    { authored: RED, drawn }
  )

test('R1: the madness canister trails RED clouds on the canvas', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // CAMP's snow: a pale floor, so the red laid over it stands out.
  await openBattle(page)
  await dropAtFeet(page)
  // exe: weapons/gas.md § MADNESS — 0x5F, drawn through the cloud channel the
  // way every five-bit cloud colour is (lib/game/cloud.ts).
  const drawn: [number, number, number] = [cloudChannel(RED[0]), cloudChannel(RED[1]), cloudChannel(RED[2])]
  const seen = await redShown(page, drawn)
  console.log(`red sprites ${seen.red} of ${seen.shown} shown`)
  expect(seen.red, `red over the bare picture: ${JSON.stringify(seen)}`).toBeGreaterThanOrEqual(RED_FLOOR)
  expect(app.errors()).toEqual([])
})

/** What the run looked like from the live camera: how far the DRAWN pig went,
 * how far the camera went with it, and the farthest the camera stood from the
 * pig on the ground once the pig had set off, against where it stood at first. */
interface Watched {
  ran: number
  cameraMoved: number
  farthest: number
  nearAtStart: number
}

/** Madden the acting pig — the touch and the canister's end, staged
 * (`pow.debug.madden`) — and watch its drawn node and the live camera. The
 * nodes stand in the game's space, inside the scene's root turned 180° about X
 * (three/battle.ts), and the camera in the scene's: (x, y, z) is (x, −y, −z)
 * there (docs/facts/space-and-scale.md). */
const watchRun = (page: Page): Promise<Watched> =>
  page.evaluate(
    () =>
      new Promise<Watched>((resolve, reject) => {
        const { pow } = window
        if (!pow || !pow.debug) throw new Error('no battle scene is up')
        const { debug } = pow
        const at = debug.currentPig()
        // The acting pig is the drawn node nearest the engine's acting body.
        const ids = debug.faces().map((one) => one.id)
        const near = (id: number): number => {
          const node = debug.nodeAt(id)
          return node ? Math.hypot(node.x - at.x, node.z - at.z) : Infinity
        }
        const pig = ids.reduce((best, id) => (near(id) < near(best) ? id : best), ids[0])
        const start = debug.nodeAt(pig)
        if (!start) throw new Error('the acting pig is not drawn')
        /** The camera, on the game's ground plane. */
        const eyeOnGround = (): { x: number; z: number } => {
          const eye = debug.camera()
          return { x: eye.x, z: -eye.z }
        }
        const flat = (a: { x: number; z: number }, b: { x: number; z: number }): number =>
          Math.hypot(a.x - b.x, a.z - b.z)
        const nearAtStart = flat(eyeOnGround(), start)
        debug.madden(pig)
        let ran = 0
        let farthest = 0
        let setOff: { x: number; z: number } | null = null
        let cameraMoved = 0
        const deadline = performance.now() + 20_000
        const sample = (): void => {
          const node = debug.nodeAt(pig)
          if (!node) {
            reject(new Error('the acting pig stopped being drawn'))
            return
          }
          const eye = eyeOnGround()
          ran = Math.max(ran, flat(node, start))
          if (ran > 300) {
            if (setOff === null) setOff = eye
            farthest = Math.max(farthest, flat(eye, node))
            cameraMoved = Math.max(cameraMoved, flat(eye, setOff))
          }
          if (performance.now() >= deadline || (ran > 2500 && cameraMoved > 2000)) {
            resolve({ ran, cameraMoved, farthest, nearAtStart })
            return
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      })
  )

test('R3: the camera goes with the pig the madness sets running', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  await openBattle(page)
  // Past the turn's opening card: the acting pig is drawn where it walks only
  // once its turn is being played (three/battle/show.ts).
  await expect
    .poll(
      async () => {
        await beginTurn(page)
        return (await hud(page)).starting
      },
      { message: 'the turn begun' }
    )
    .toBe(false)
  const seen = await watchRun(page)
  console.log(`ran ${seen.ran.toFixed(0)}, camera moved ${seen.cameraMoved.toFixed(0)}, farthest ${seen.farthest.toFixed(0)}, at the start ${seen.nearAtStart.toFixed(0)}`)
  // exe: weapons/gas.md § MADNESS, 0x46D47C — released, the pig runs
  // `Pig::Walk(0x40)` every frame, 250 of them.
  expect(seen.ran, 'the drawn pig ran').toBeGreaterThan(1500)
  // exe: 0x437600 -> 0x49EC20, then 0x49F740(2, 0) — the camera's subject is
  // the caught pig: it travels with it, and never falls far behind.
  expect(seen.cameraMoved, 'the camera followed').toBeGreaterThan(1000)
  expect(seen.farthest, 'the camera stayed on the running pig').toBeLessThan(seen.nearAtStart + 1500)
  expect(app.errors()).toEqual([])
})
