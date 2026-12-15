// PHASE 002 (app) — 25 MADNESS ON THE SCREEN: the camera on the pig it sets
// running. The canister's red clouds are gas-cloud.spec.ts.
//
// `weapons/gas.md` § MADNESS in the disasm repo. The rules are
// unit/madness.spec.ts, unit/gas.spec.ts and e2e/002/madness.spec.ts; a debug
// read says what the view thinks and the canvas says what was laid down
// (docs/testing.md), so the run is read off the DRAWN node and the live camera.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { beginTurn, hud } from '../controller'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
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
