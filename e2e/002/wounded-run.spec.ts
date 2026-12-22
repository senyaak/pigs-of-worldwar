// PHASE 002 (app) — A WOUNDED PIG RUNS OUT OF BREATH TWICE AS FAST (#781).
//
// The run cycles of 25 points and under cost a frame of exertion beyond the
// step's own (`movement/walk-speed.md` in the disasm repo, 0x46C4DA, 0x46C4F3,
// 0x46C5C6), so a run that leaves a sound pig fit leaves a wounded one standing in
// the winded pose, clip 29 (0x472210). The arithmetic is unit/exertion.spec.ts;
// this is the driven pig of a real battle, on the held clock, from the keys to
// the clip that is drawn.

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { press, release } from '../controller'
import { advance, advanceUntil, holdClock } from '../heldClock'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { FRAME_SECONDS } from '../../src/lib/game/ballistics'
import { HOBBLED_AT } from '../../src/lib/game/health'
import { IDLE_CLIPS } from '../../src/lib/game/idleCycle'
import { ANIM } from '../../src/lib/game/locomotion'

type Page = import('@playwright/test').Page

interface Debug {
  currentPig(): { x: number; z: number }
  squads(): { pigs: { id: number; name: string; x: number; z: number }[] }[]
  health(): { name: string; health: number }[]
  wound(id: number, points: number): void
  poseOf(id: number): { clip: number | null }
}

const FRAME_MS = FRAME_SECONDS * 1000

/** The run, in battle frames: the 300 of the cap on a wounded pig's counter, 150
 * on a sound one's, either side of the 250 that winds it (0x47221D). */
const RUN_FRAMES = 150

/** How long a pig at the cap stays winded once it stands, one off a frame
 * (0x46D563). A pig that stops keeps its run clip until a roll of one frame in
 * eight stands it (0x46F376..0x46F385), so the stand is looked for all this while. */
const WINDED_FRAMES = 300 - 250

/** The acting pig: its id and its health. */
const actingPig = (page: Page): Promise<{ id: number; health: number }> =>
  page.evaluate(() => {
    const { debug } = (window as unknown as { pow: { debug: Debug } }).pow
    const me = debug.currentPig()
    const one = debug
      .squads()
      .flatMap((side) => side.pigs)
      .find((pig) => Math.hypot(pig.x - me.x, pig.z - me.z) < 1)
    if (!one) throw new Error('the acting pig is in no squad')
    const row = debug.health().find((pig) => pig.name === one.name)
    if (!row) throw new Error(`${one.name} has no health`)
    return { id: one.id, health: row.health }
  })

const clipOf = (page: Page, id: number): Promise<number | null> =>
  page.evaluate((id) => (window as unknown as { pow: { debug: Debug } }).pow.debug.poseOf(id).clip, id)

/** Run the acting pig in a circle for the whole run and let it stand;
 * the clips it wore running, and the one it stands in. */
const runAndStand = async (page: Page, id: number): Promise<{ ran: (number | null)[]; stands: number | null }> => {
  await press(page, 'walkForward')
  await press(page, 'turnRight')
  const ran = new Set<number | null>()
  for (let frame = 0; frame < RUN_FRAMES; frame++) {
    await advance(page, FRAME_MS)
    ran.add(await clipOf(page, id))
  }
  await release(page, 'turnRight')
  await release(page, 'walkForward')
  let stands: number | null = null
  await advanceUntil(
    page,
    'the pig to stand after its run',
    async () => {
      stands = await clipOf(page, id)
      return stands !== null && IDLE_CLIPS.has(stands)
    },
    WINDED_FRAMES * FRAME_MS
  )
  return { ran: [...ran], stands }
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) throw new Error('no .env for the app: e2e/setup.ts writes it before a run')
})

test('R1 the run that leaves a sound pig fit leaves a wounded one winded', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'ESTU')
  await holdClock(page)
  const { id, health } = await actingPig(page)
  expect(health, 'it starts sound').toBeGreaterThan(HOBBLED_AT)

  const sound = await runAndStand(page, id)
  await page.screenshot({ path: test.info().outputPath('sound-after-the-run.png') })
  expect(sound.ran).toEqual([ANIM.RUN])
  // exe: movement/walk-speed.md, 0x46B254 — one a frame in clip 0, so 150.
  expect(sound.stands).not.toBe(ANIM.WOUNDED)

  // Rested to nothing, one a frame (0x46D563), and hurt to 25 points: a band
  // that stands sound (test 8 asks for ten, 0x472210) and runs in clip 1.
  await advance(page, RUN_FRAMES * FRAME_MS)
  await page.evaluate(({ id, points }) => (window as unknown as { pow: { debug: Debug } }).pow.debug.wound(id, points), {
    id,
    points: health - HOBBLED_AT
  })
  await advance(page, FRAME_MS)

  const wounded = await runAndStand(page, id)
  await page.screenshot({ path: test.info().outputPath('wounded-after-the-run.png') })
  expect(wounded.ran).toEqual([ANIM.RUN_WOUNDED])
  // exe: 0x46B254 with 0x46C4DA or 0x46C5C6 — two a frame in clip 1, so the
  // cap's 300 (0x46DCB8), and 250 is the winded stand (0x47221D).
  expect(wounded.stands).toBe(ANIM.WOUNDED)
})
