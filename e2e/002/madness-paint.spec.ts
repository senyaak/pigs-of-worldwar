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
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { MAD_FRAMES } from '../../src/lib/game/madness'

type Page = import('@playwright/test').Page

/** exe: `weapons/gas.md` § MADNESS — the pop hands the camera the caught pig
 * (0x437600 -> 0x49EC20) and asks for mode 2, the hit camera (the pop at
 * 0x432D0E, then 0x49F740(2, 0) at 0x432D22). Mode 2's approach
 * (`weapons/fire/follow-camera.md` § The handler, step 2) moves the camera
 * toward the pig only while it is more than 7000 away on the flat
 * (`sub eax, 0x1B58`, 0x4A1538)… */
const FOLLOW_FLAT = 7000
/** …by a ninth of the excess a frame, truncated (the double 0.111111 at
 * 0x4BD6B0, 0x4A154D). */
const GLIDE_FRAMES = 9
/** exe: the farthest a mad pig goes in a frame. Its walk is `64 · speed / 16`
 * (0x46AD0D), the class speed at most 15 (the class table at 0x4D02E0), so 60;
 * the wound's cut is skipped while it is mad (0x46AD25) — `movement/walk-speed.md`
 * § The class table, § The speeds. A hop pushes it 48 a frame, less
 * (`movement/jump.md` § The forward push, 0x46E943). */
const RUN_STEP = 60

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** What the run looked like from the live camera: how far the DRAWN pig went,
 * how far the camera went, and the farthest the camera stood from the pig on
 * the ground once the pig had set off, against where it stood at first. */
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
 * there (docs/facts/space-and-scale.md). The run is watched to its end,
 * `watchMs`, so a camera left behind has the whole run to lose the pig. */
const watchRun = (page: Page, watchMs: number): Promise<Watched> =>
  page.evaluate(
    (ms) =>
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
        const deadline = performance.now() + ms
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
          if (performance.now() >= deadline) {
            resolve({ ran, cameraMoved, farthest, nearAtStart })
            return
          }
          requestAnimationFrame(sample)
        }
        requestAnimationFrame(sample)
      }),
    watchMs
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
  // The run's 250 frames (0x477B09) and a second over.
  const seen = await watchRun(page, (MAD_FRAMES * FRAME_SECONDS + 1) * 1000)
  console.log(`ran ${seen.ran.toFixed(0)}, camera moved ${seen.cameraMoved.toFixed(0)}, farthest ${seen.farthest.toFixed(0)}, at the start ${seen.nearAtStart.toFixed(0)}`)
  // exe: weapons/gas.md § MADNESS, 0x46D47C — released, the pig runs
  // `Pig::Walk(0x40)` every frame, 250 of them.
  expect(seen.ran, 'the drawn pig ran').toBeGreaterThan(1500)
  // exe: mode 2 (FOLLOW_FLAT, GLIDE_FRAMES above) lets the pig get away
  // without moving while it is within 7000 on the flat. Past that, once the
  // excess is 9 · (RUN_STEP + 1) the glide is at least RUN_STEP a frame and
  // the gap stops growing, so the camera never stands farther from the pig
  // than that plus one more frame's run, or than where it began. How far the
  // camera itself moves the exe does not fix: it stands still for any run that
  // stays inside 7000 of it. (Whether the exe's camera starts following at all
  // rests on its turning latch, `weapons/fire/follow-camera.md` § A defect of
  // the exe; this is the bound once it does.)
  const behind = Math.max(seen.nearAtStart, FOLLOW_FLAT + GLIDE_FRAMES * (RUN_STEP + 1)) + RUN_STEP
  expect(seen.farthest, 'the camera stayed on the running pig').toBeLessThan(behind)
  expect(app.errors()).toEqual([])
})
