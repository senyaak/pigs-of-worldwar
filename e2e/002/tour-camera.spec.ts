// PHASE 002 (app) — A LIVING PIG IS SHOWN FROM THE FRONT, on the canvas: each
// survivor the ending's tour comes to, and the pig that reacts to the sergeant's
// remark at a turn's end.
//
// `[exe]` (the disasm repo): both are camera mode 3 on a pig that is not dying —
// the tour 0x490F70, 0x490F7F (`turns/end-of-game.md`), the remark
// 0x497917, 0x497926 (`turns/camera-give-back.md`). The camera is put 1000 in
// front of the pig on every step, 300 over its body and never under 768 over the
// ground, looking at it, and the name plates are up (`damage/dying-camera.md`
// § The cut, `scanner/plates-up.md` § Mode 3's cut). When which pig is shown is
// unit/livingCut.spec.ts; this is what the player sees.
//
// A PAINT check (docs/testing.md): the pig fills the middle of the picture — the
// pixels there differ with the pigs drawn and with them taken off, through the
// very lens the camera stands at.

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { advanceUntil, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { linesOver } from '../sound'
import { EXE_FRAME_MS } from '../view'
import { FULLY_IN } from '../../src/lib/game/platesUp'

/** Five of ours down one line of the map, against four. */
const MAP = 'SUPLINE'
/** exe: turns/end-of-game.md, 0x490EFF — the tour moves on every 0xC8 hundredths. */
const TOUR_MS = 2000

const BROKEN = 'no battle scene is up on a held clock'

type Rgb = readonly [number, number, number]

/** One frame's picture of the pig that is to be shown. */
interface Look {
  view: string
  /** From the pig to the lens on the flat, and how far round from the way the
   * pig faces, degrees. */
  out: number
  round: number
  /** The lens over the pig's own drawn body. */
  up: number
  plates: number
  shown: Rgb[]
  hidden: Rgb[]
}

const lookAt = (page: Page, id: number): Promise<Look> =>
  page.evaluate(
    ({ who, broken }) => {
      const debug = window.pow?.debug
      if (!debug) throw new Error(broken)
      const pig = debug.squads().flatMap((side) => side.pigs).find((one) => one.id === who)
      const node = debug.nodeAt(who)
      if (pig === undefined || node === null) throw new Error(`pig ${who} is not drawn`)
      const eye = debug.camera()
      const facing = debug.facing()
      const at = { x: eye.x + facing.x * 1000, y: eye.y + facing.y * 1000, z: eye.z + facing.z * 1000 }
      const { width, height } = debug.lensFrom(eye, at)
      const step = Math.max(1, Math.floor(height * 0.01))
      const spots: [number, number][] = []
      for (let across = -2; across <= 2; across++)
        for (let down = -2; down <= 2; down++)
          spots.push([Math.floor(width / 2) + across * step, Math.floor(height / 2) + down * step])
      const shown = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(false)
      const hidden = debug.pixelsFrom(eye, at, spots)
      debug.paintPigs(true)
      // World space is the game's with y and z negated (the root's half turn).
      const [x, z] = [eye.x - pig.x, -eye.z - pig.z]
      const off = ((Math.atan2(x, z) - pig.heading) * 180) / Math.PI
      return {
        view: debug.view(),
        out: Math.hypot(x, z),
        round: Math.abs(((((off + 180) % 360) + 360) % 360) - 180),
        up: eye.y - node.y,
        plates: debug.hud().plates,
        shown,
        hidden
      }
    },
    { who: id, broken: BROKEN }
  )

/** How far apart two pixels may be, over the three channels, and still be the
 * same thing drawn. */
const SAME = 24
const painted = ({ shown, hidden }: Look): number =>
  shown.filter((pixel, at) => pixel.reduce((sum, part, channel) => sum + Math.abs(part - hidden[at][channel]), 0) > SAME)
    .length / shown.length

/** The cut, on this pig. */
const expectCut = (look: Look, name: string): void => {
  // exe: damage/dying-camera.md § The cut, 0x4A1B4F..0x4A1B7F — 1000 out along
  // the pig's own heading (row 3 of 0x4D9528).
  expect(look.out, `out from ${name}`).toBeGreaterThan(990)
  expect(look.out, `out from ${name}`).toBeLessThan(1010)
  expect(look.round, `degrees off the way ${name} faces`).toBeLessThan(2)
  // exe: 0x4A1B97 — 300 over the body at the least.
  expect(look.up, `over ${name}`).toBeGreaterThan(290)
  expect(painted(look), `${name} is not in the middle of the canvas`).toBeGreaterThan(0.5)
  expect(look.view).toBe('cut')
}

interface Field {
  acting: { id: number; name: string }
  ours: { id: number; name: string }[]
}

/** All of theirs but the last `spared` brought to nothing, and the turn at its
 * end. */
const beat = (page: Page, spared: number): Promise<Field> =>
  page.evaluate(
    ({ left: standing, broken }) => {
      const debug = window.pow?.debug
      if (!debug) throw new Error(broken)
      const [ours, theirs] = debug.squads()
      const name = debug.hud().pig
      const acting = ours.pigs.find((pig) => pig.name === name)
      if (acting === undefined) throw new Error(`${name} is not one of ours`)
      const health = new Map(debug.health().map((one) => [one.name, one.health]))
      for (const one of theirs.pigs.slice(0, theirs.pigs.length - standing)) {
        const left = health.get(one.name)
        if (left === undefined) throw new Error(`no health for ${one.name}`)
        debug.wound(one.id, left + 20)
      }
      debug.hurryTurn(0.1)
      return { acting: { id: acting.id, name }, ours: ours.pigs.map((pig) => ({ id: pig.id, name: pig.name })) }
    },
    { left: spared, broken: BROKEN }
  )

/** Up to a second of the held clock; whether the moment came. A dying pig's line
 * runs on the sound's own time, which no held clock stops, and the turn's end
 * waits for it. */
const reached = (page: Page, moment: 'ending' | 'sergeant'): Promise<boolean> =>
  page.evaluate(
    async ({ moment, ms, broken }) => {
      const { heldClock, pow } = window
      const debug = pow?.debug
      if (!heldClock || !debug) throw new Error(broken)
      const come = (): boolean => (moment === 'ending' ? debug.ending() !== null : debug.sergeant())
      for (let at = 0; at < 25 && !come(); at++) await heldClock.advance(ms)
      return come()
    },
    { moment, ms: EXE_FRAME_MS, broken: BROKEN }
  )

/** Past the longest of his lines, over a dead pig's medal among them, in ms. */
const HIS_LINE = 15_000

/** Wait until the sergeant is quiet: a line of his that a dead pig's medal
 * started, still in the air as the turn ends, costs the turn its remark
 * (docs/facts/sergeant-turn-end.md, #1607). */
const sergeantQuiet = (page: Page): Promise<void> =>
  expect
    .poll(
      () =>
        page.evaluate((broken) => {
          const sarge = window.pow?.sarge
          if (!sarge) throw new Error(broken)
          return sarge.saying()
        }, BROKEN),
      { message: 'the sergeant is still talking', timeout: HIS_LINE }
    )
    .toBe(false)

const waitFor = (page: Page, moment: 'ending' | 'sergeant'): Promise<void> =>
  expect
    .poll(
      async () => {
        await linesOver(page)
        if (moment === 'sergeant') await sergeantQuiet(page)
        return reached(page, moment)
      },
      { message: `the ${moment}`, timeout: 90_000, intervals: [0] }
    )
    .toBe(true)

const watched = (page: Page): Promise<number> =>
  page.evaluate((broken) => {
    const ending = window.pow?.debug?.ending()
    if (!ending || ending.watching === null) throw new Error(broken)
    return ending.watching
  }, BROKEN)

test('R1: the tour of the survivors cuts to the front of each it comes to, the names up', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, MAP)
  await linesOver(page)
  await holdClock(page)
  const { acting, ours } = await beat(page, 0)
  await waitFor(page, 'ending')
  await page.screenshot({ path: test.info().outputPath('tour-0.png') })

  let on = await watched(page)
  // exe: 0x48FB43 — the acting pig first, the last of the winners' side to play.
  expect(on, 'the first pig of the tour').toBe(acting.id)
  // exe: 0x48FB43, 0x48FB51 — until the tour moves the camera is in the turn's
  // mode 4, asked for with the snap: behind the pig from the first picture, not
  // on its way there from the last cut in front of it.
  expect((await lookAt(page, on)).round, 'degrees off the way the first pig faces').toBeGreaterThan(178)

  for (const stop of [1, 2]) {
    const before = on
    await advanceUntil(page, `survivor ${stop}`, async () => (await watched(page)) !== before, TOUR_MS + 200)
    on = await watched(page)
    const one = ours.find(({ id }) => id === on)
    if (one === undefined) throw new Error(`the tour is on ${on}, not one of ours`)
    const first = await lookAt(page, on)
    // Half a second on: still there, and the names in.
    await page.evaluate((ms) => window.heldClock?.advance(ms), 12 * EXE_FRAME_MS)
    // The picture first: the look's last drawing is the one without the pigs.
    await page.screenshot({ path: test.info().outputPath(`tour-${stop}.png`) })
    const later = await lookAt(page, on)
    expectCut(first, one.name)
    expectCut(later, one.name)
    // exe: scanner/plates-up.md, 0x4A1C8D and 0x457859 — up on every step of the
    // cut, eleven pictures from nothing.
    expect(later.plates, `the names over ${one.name}`).toBe(FULLY_IN)
  }
})

test('R2: the pig that reacts is shown from the front while the sergeant speaks', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, MAP)
  await linesOver(page)
  await holdClock(page)
  // One of theirs left, so we have killed and lead on health: he praises
  // (0x4983CD).
  const { acting } = await beat(page, 1)
  await waitFor(page, 'sergeant')
  await page.screenshot({ path: test.info().outputPath('remark.png') })
  const look = await lookAt(page, acting.id)
  expect(await reached(page, 'sergeant'), 'he is still speaking').toBe(true)
  expectCut(look, acting.name)
})
