// PHASE 002 — how long a battle's load holds the renderer without a break, and
// the main process while it makes a level.
//
// While one task runs, the page draws no frame and answers no key: the load
// bar stands still. The longest such block of a load is held to a ceiling, so
// a stage that grows is seen, and an issue that moves work off the thread
// brings the ceiling down with it. The battle's first frame, which comes after
// the load, has a ceiling of its own: it waits for no shader. What every stage
// costs, and in which process, is `docs/facts/loading-page.md` § What a load
// costs, and this spec is what measured it: `POW_LOADS=15` for as many loads of
// each map, the tables in `test-results/`, and `POW_LOAD_PROFILE=1` for what a
// block does (`e2e/loadBlocks.ts`).

import type { Page } from '@playwright/test'
import { existsSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { LoadStage } from '../../src/renderer/src/ui/battle/loadStages'
import { expect, test } from '../app'
import { PHASE_ENV, TMP, launchApp } from '../launch'
import { Opening, openBattle, openGenerated } from '../load'
import { loadTable, machineLoad, traceLoad } from '../loadBlocks'
import type { LoadCost, StageCost } from '../loadBlocks'
import { lightBar } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/**
 * [measured] this spec at POW_LOADS=15, 2026-12-22: over the 45 loads the
 * longest block was 69 to 95 ms, its median 89 on CAMP, 82 on TRENCH and 87 on
 * the GENERATE level. The ceiling is the slowest median and a third more. Read
 * again with the battle's shaders waited for (#1520), on a busier machine: 69 to
 * 127, the medians 91, 95 and 73, the least held 70, 77 and 69.
 *
 * It is the LEAST held of the loads that is put to it: a busy machine only
 * ever makes a block longer, so the least is the nearest to the work itself,
 * and work that is added to a block is in every load. With two thirds to four
 * fifths of the machine's processors taken, the least of three was 93 to 103.
 */
const CEILING_MS = 120

/**
 * [measured] this spec at POW_LOADS=15, 2026-12-22: the first frame after the
 * load held the renderer 35 to 67 ms over the 45 loads, its median 37 on CAMP,
 * 53 on TRENCH and 47 on the GENERATE level. The least held of three went up to
 * 70 on a machine other work had a third of, and the least of six was 46 to 64
 * with two thirds of it and more taken.
 *
 * The ceiling is between that and what a missing shader costs: with all of them
 * left to the frame it held 317 ms and more, and with two (what is only made in
 * the frame, src/renderer/src/three/laterLooks.ts) never under 97.
 */
const FIRST_FRAME_CEILING_MS = 90

/** A frame at 60 a second. The making of a GENERATE level is longer, so it is
 * the worker's (src/main/worker/, #1523) and the main process is held no longer
 * than this while it goes on. Put to the least held of the loads, as the ceiling
 * is: 10.5 to 16.0 over 15 loads with 37 to 65 % of the machine busy, where the
 * making had held it 27.2 at the least with 16 to 48 % ([measured] 2026-12-22). */
const FRAME_MS = 1000 / 60

/** How many times each map is loaded. */
const LOADS = Number(process.env['POW_LOADS'] ?? 3)

/** A profile of the spec's own, new for every load: a first start, with no
 * shader and no compiled script kept from the last. */
const PROFILE = path.join(TMP, 'load-blocks-profile')

test.afterAll(() => rmSync(PROFILE, { recursive: true, force: true }))

const stageOf = (load: LoadCost, stage: LoadStage): StageCost => {
  const cost = load.stages.find((one) => one.stage === stage)
  if (cost === undefined) throw new Error(`no ${stage} in the load`)
  return cost
}

const LEVELS: { name: string; open: (page: Page) => Promise<void>; made: boolean }[] = [
  { name: 'CAMP', open: (page) => openBattle(page, 'CAMP', Opening.Dropping), made: false },
  // The largest of the campaign's 26 maps: its five files in `Maps/` are
  // 465,154 bytes together, RUMBLE's 458,914 the next.
  { name: 'TRENCH', open: (page) => openBattle(page, 'TRENCH', Opening.Dropping), made: false },
  { name: 'a GENERATE level', open: (page) => openGenerated(page, 'ABCDEFGHIJK'), made: true }
]

for (const { name, open, made } of LEVELS) {
  test(`R2 loading ${name} never holds the renderer past the ceiling${made ? ', nor main past a frame while it is made' : ''}`, async () => {
    test.setTimeout(LOADS * 30_000)
    const loads: LoadCost[] = []
    const busy: number[] = []
    for (let i = 0; i < LOADS; i++) {
      rmSync(PROFILE, { recursive: true, force: true })
      const { app, page } = await launchApp({ envFile: PHASE_ENV, args: [`--user-data-dir=${PROFILE}`] })
      // The menu standing with its words up: its own art is in, and none of
      // its loading is left to run into the battle's.
      await lightBar(page, 'ONE PLAYER')
      const machine = machineLoad()
      loads.push(await traceLoad(app, test.info().outputPath(`load-${i}.json`), () => open(page)))
      busy.push(machine())
      await app.close()
    }
    const percent = busy.map((one) => Math.round(one * 100))
    writeFileSync(
      test.info().outputPath('load-blocks.md'),
      `${name}, ${LOADS} loads, the machine ${Math.min(...percent)} to ${Math.max(...percent)} % busy\n\n${loadTable(loads)}\n`
    )

    const least = loads.map((one) => one.renderer[0]).sort((a, b) => a.ms - b.ms)[0]
    expect(
      least.ms,
      `the renderer was held ${least.ms.toFixed(0)} ms without a break in the least held of ${LOADS} loads, through ${least.stages.join(', ')}`
    ).toBeLessThanOrEqual(CEILING_MS)

    const first = Math.min(...loads.map((one) => one.firstFrame.ms))
    expect(
      first,
      `the battle's first frame held the renderer ${first.toFixed(0)} ms in the least held of ${LOADS} loads`
    ).toBeLessThanOrEqual(FIRST_FRAME_CEILING_MS)

    if (!made) return
    const ground = Math.min(...loads.map((one) => stageOf(one, LoadStage.Ground).main))
    expect(
      ground,
      `the main process was held ${ground.toFixed(1)} ms without a break in the least held of ${LOADS} loads, making the ground and what is read beside it`
    ).toBeLessThanOrEqual(FRAME_MS)
  })
}

/**
 * The first read of a canvas waits for the graphics process, however little is
 * read: the dashboard's art, painted through a canvas, held the renderer for 46
 * to 50 ms of every load with 1.5 of it work (`docs/facts/loading-page.md`
 * § What a load costs). A ceiling in milliseconds would not tell that wait from
 * a busy machine, so what is held is that there is no read.
 *
 * The dashboard is made once an app, so the app is the test's own.
 */
test('R1 the first battle loads without reading a canvas back', async () => {
  const { app, page } = await launchApp({ envFile: PHASE_ENV })
  await lightBar(page, 'ONE PLAYER')
  const reads = await page.evaluateHandle(() => {
    const seen: string[] = []
    const watch = (context: { getImageData: CanvasImageData['getImageData'] }): void => {
      const read = context.getImageData
      context.getImageData = function (this: CanvasImageData, ...area: Parameters<typeof read>) {
        seen.push(new Error(`${area[2]} x ${area[3]} read back`).stack ?? '')
        return read.apply(this, area)
      }
    }
    watch(CanvasRenderingContext2D.prototype)
    watch(OffscreenCanvasRenderingContext2D.prototype)
    return seen
  })
  await openBattle(page, 'CAMP', Opening.Dropping)
  expect(await reads.jsonValue()).toEqual([])
  await app.close()
})
