// PHASE 002 (app) — A PIG A BLOW BROUGHT TO NOTHING STANDS ALIVE, AND DIES AT
// THE TURN'S END WITH THE CAMERA ON IT, on the canvas.
//
// exe: `damage/dying-body.md` in the disasm repo — no blow kills on the spot
// (0x467D23); the turn-end pass kills the pig on a quiet field, marks it and
// makes it the camera's subject (0x497760, 0x4976E0, 0x467EC0, 0x49778A; mode
// 3). The rules are pinned headless (unit/deathAtTurnEnd.spec.ts); this is what
// the player sees, on the proving ground's flat field with one dummy hurt. What
// the camera does from the cut on is `damage/dying-camera.md`; its arithmetic is
// pinned headless against the replay (unit/passCamera.spec.ts).

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { hud } from '../controller'
import { advance, holdClock, letClockGo } from '../heldClock'
import { openBattle } from '../load'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { provingGroundBlocks } from '../../src/lib/game/provingTerrain'
import { TerrainQuery } from '../../src/lib/game/terrain'
import { FULLY_IN } from '../../src/lib/game/platesUp'

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface DeathDebug {
  view(): string
  hud(): { pig: string }
  faces(): { id: number; name: string }[]
  squads(): { pigs: { name: string; health: number }[] }[]
  plates(width: number, height: number): { name: string; health: number }[]
  nodeAt(pig: number): Spot | null
  camera(): Spot
  facing(): Spot
  wound(pig: number, points: number): void
  hurryTurn(seconds: number): void
  remains(): number
  hurtWatch(): number | null
  walkAway(): { swimming: number } | null
}
/** One picture after the cut: where the camera stands from the body, and which
 * of the turn's end's modes stands. */
interface Picture {
  ms: number
  view: string
  out: number
  up: number
  boots: number
  /** Mode 15's pig, or null. */
  watch: number | null
  /** Mode 14's wait stands. */
  waiting: boolean
}
interface DeathWindow {
  pow: { debug: DeathDebug }
}

/** What the scene shows of the pig, and whose turn it is. */
const seen = (
  page: Page,
  pig: { id: number; name: string }
): Promise<{ drawn: boolean; plate: number | null; acting: string; boots: number }> =>
  page.evaluate((who) => {
    const { debug } = (window as unknown as DeathWindow).pow
    return {
      drawn: debug.nodeAt(who.id) !== null,
      plate: debug.plates(1, 1).find((one) => one.name === who.name)?.health ?? null,
      acting: debug.hud().pig,
      boots: debug.remains()
    }
  }, pig)

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('a pig brought to nothing stands with RIP over it until the turn ends, and dies there on camera', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await expect.poll(async () => (await hud(page)).plates, { message: 'the camera has come to rest' }).toBe(FULLY_IN)

  await holdClock(page)
  // The first dummy, hurt twenty points past what it had.
  const victim = await page.evaluate(() => {
    const { debug } = (window as unknown as DeathWindow).pow
    const acting = debug.hud().pig
    const one = debug
      .squads()
      .flatMap((side) => side.pigs)
      .find((pig) => pig.name !== acting)
    const id = debug.faces().find((face) => face.name === one?.name)?.id
    if (one === undefined || id === undefined) throw new Error('no dummy is drawn')
    debug.wound(id, one.health + 20)
    return { id, name: one.name, acting }
  })
  // exe: damage/dying-body.md § No blow kills on the spot, 0x467D23 — it stands
  // there, and goes on standing.
  await advance(page, 2500)
  const standing = await seen(page, victim)
  expect(standing.drawn, 'it is still on the field').toBe(true)
  expect(standing.plate, 'its plate is up, its health past nought').toBe(-20)
  expect(standing.acting, 'and the turn runs on').toBe(victim.acting)
  expect(standing.boots).toBe(0)
  await page.screenshot({ path: test.info().outputPath('alive-at-nothing.png') })
  // From here the clock runs: what ends the turn waits for a voice too, which no
  // held clock stops.
  await letClockGo(page)

  // The clock runs out. The cut is one picture long, so the page itself looks
  // at every picture for it.
  const cut = await page.evaluate(
    (id) =>
      new Promise<{ eye: Spot; facing: Spot; body: Spot; at: number } | null>((resolve) => {
        const { debug } = (window as unknown as DeathWindow).pow
        const started = performance.now()
        const look = (): void => {
          const body = debug.nodeAt(id)
          if (debug.view() === 'cut' && body !== null) resolve({ eye: debug.camera(), facing: debug.facing(), body, at: performance.now() })
          else if (performance.now() - started > 15_000) resolve(null)
          else requestAnimationFrame(look)
        }
        debug.hurryTurn(0.1)
        requestAnimationFrame(look)
      }),
    victim.id
  )
  await page.screenshot({ path: test.info().outputPath('dying-at-turn-end.png') })
  if (cut === null) throw new Error('the camera never cut to the dying pig')
  // exe: damage/dying-camera.md § The cut, 0x4A1AB9 — 1000 out from the body and,
  // on flat ground, 768 over it (0x4A1BDC..0x4A1BF2), looking at it. World space
  // is the game's with y and z negated.
  expect(Math.hypot(cut.eye.x - cut.body.x, cut.eye.z - cut.body.z), 'out from the pig').toBeCloseTo(1000, -1)
  const ground = new TerrainQuery(provingGroundBlocks())
  const up = cut.eye.y + ground.surface(cut.eye.x, -cut.eye.z)
  expect(up, 'over the ground').toBeGreaterThan(768 - 2)
  expect(up, 'over the ground').toBeLessThan(768 + 2)
  const along = (cut.body.x - cut.eye.x) * cut.facing.x + (cut.body.z - cut.eye.z) * cut.facing.z
  expect(along / 1000 / Math.hypot(cut.facing.x, cut.facing.z), 'looking at it').toBeGreaterThan(0.99)
  // Every picture from here until the camera leaves the pig, gathered in the
  // page while the spec takes its own.
  const backing = page.evaluate(
    ({ body: { x, z }, at }) =>
      new Promise<Picture[]>((resolve, reject) => {
        const { debug } = (window as unknown as DeathWindow).pow
        const pictures: Picture[] = []
        // From the picture of the cut, the step of the pass (0x4977F0).
        const started = at
        const look = (): void => {
          const eye = debug.camera()
          const view = debug.view()
          const ms = performance.now() - started
          if (view !== 'cut' && view !== 'backOff') return resolve(pictures)
          if (ms > 30_000) return reject(new Error('the camera never left the dying pig'))
          pictures.push({
            ms,
            view,
            out: Math.hypot(eye.x - x, eye.z - z),
            up: eye.y,
            boots: debug.remains(),
            watch: debug.hurtWatch(),
            waiting: debug.walkAway() !== null
          })
          requestAnimationFrame(look)
        }
        look()
      }),
    { body: cut.body, at: cut.at }
  )
  const dying = await seen(page, victim)
  // exe: scanner/plates-up.md § Mode 3's cut — its plate is still its own while
  // the body is drawn, and what hides it is the camera moving (0x4A208B).
  expect(dying.plate, 'a dying pig keeps its plate').not.toBeNull()
  expect(dying.acting, 'the turn is not handed on yet').toBe(victim.acting)
  await expect
    .poll(() => page.evaluate(() => (window as unknown as DeathWindow).pow.debug.view()), {
      message: 'the camera backs off'
    })
    .toBe('backOff')
  await page.screenshot({ path: test.info().outputPath('backing-off.png') })

  await expect
    .poll(async () => (await seen(page, victim)).boots, { timeout: 15_000, message: 'its boots are left' })
    .toBe(1)
  // exe: 0x4682C0 — the body is drawn no longer, and the plate asks for that
  // (0x459B92).
  expect((await seen(page, victim)).plate, 'and no plate over them').toBeNull()
  await page.screenshot({ path: test.info().outputPath('backing-off-the-boots.png') })
  const pictures = await backing
  // The body's end is a bang, and a bang shakes the lens (0x4A0520), so the
  // track is read up to it.
  const moving = pictures.filter((one) => one.view === 'backOff' && one.boots === 0)
  // exe: damage/dying-camera.md — never nearer than the target's first step
  // leaves it, 992, and from there out…
  for (const [at, one] of moving.entries()) {
    expect(one.out, `picture ${at}`).toBeGreaterThan(991)
    if (at > 0) expect(one.out, `picture ${at} is no nearer`).toBeGreaterThanOrEqual(moving[at - 1].out - 9)
    // …at the height the cut gave it, the field being flat.
    expect(Math.abs(one.up - cut.eye.y), `picture ${at}, its height`).toBeLessThan(3)
  }
  // …20 a step of 40 ms (0x4A1FAF): 500 a second, once it is under way.
  const under = moving.filter((one) => one.out > 1300)
  const [first, last] = [under[0], under[under.length - 1]]
  const rate = ((last.out - first.out) * 1000) / (last.ms - first.ms)
  expect(rate, 'units a second').toBeGreaterThan(400)
  expect(rate, 'units a second').toBeLessThan(600)
  // …and on past the body's end, until the turn moves the camera.
  const left = pictures[pictures.length - 1]
  expect(left.boots, 'the camera stays on the boots').toBe(1)
  expect(left.out - last.out, 'still backing off from them').toBeGreaterThan(150)
  // exe: turns/mode-machine.md § Modes 15 and 16 — mode 15 watches the pig from
  // the pass (0x4977FC), with no key for the whole 298 hundredths (0x491974,
  // `[game+0x4A4]`) and until it is gone (0x49198A..0x4919B0); only then mode
  // 14's wait (0x4919B0, 0x495340).
  const watched = pictures.filter((one) => one.watch !== null)
  expect(watched.length, 'mode 15 from the cut').toBeGreaterThan(0)
  for (const one of watched) expect(one.watch, 'on the dying pig').toBe(victim.id)
  const watchEnd = watched[watched.length - 1]
  expect(watchEnd.ms, 'ms of mode 15, no key pressed').toBeGreaterThan(2900)
  const waits = pictures.filter((one) => one.waiting)
  expect(waits.length, 'mode 14 after it').toBeGreaterThan(0)
  for (const one of waits) {
    expect(one.ms, 'mode 14 after mode 15').toBeGreaterThan(watchEnd.ms)
    expect(one.boots, 'mode 14 with the body gone').toBe(1)
  }
  await expect
    .poll(async () => (await seen(page, victim)).acting, { timeout: 15_000, message: 'the next turn' })
    .not.toBe(victim.acting)
  expect(app.errors()).toEqual([])
})
