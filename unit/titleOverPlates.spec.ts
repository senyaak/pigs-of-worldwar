// PHASE 002 (drawing) — THE CENTRED CARD'S WORDS OVER THE NAME PLATES (#1826):
// MISSION ACCOMPLISHED! over a plate that meets it, and with it every line the
// same drawer prints. On the canvas itself: e2e/002/plates-under-paint.spec.ts.
//
// `turns/end-of-game.md` § The words lie over the name plates, in the disasm repo.

import { expect, test } from '@playwright/test'

import { newPause } from '../src/lib/game/pauseMenu'
import { FRONT_END_MODE } from '../src/lib/game/launchSettings'
import { CARD_Y } from '../src/renderer/src/ui/titleCard'
import { dashboardAt, standInForTheBrowser } from './dashboardRecorder'

let putBack = (): void => undefined
test.beforeAll(() => {
  putBack = standInForTheBrowser()
})
test.afterAll(() => putBack())

const SHOWN = {
  title: 'MISSION ACCOMPLISHED!',
  pigs: [
    {
      x: FRONT_END_MODE.width / 2,
      y: CARD_Y + 50,
      depth: 4000,
      name: 'NOBBY',
      health: 50,
      colour: [10, 20, 30] as const,
      poisoned: false,
      frozen: false,
      swimming: false
    }
  ]
}

test('the words are drawn over a plate that meets them, and under the pause', { tag: '@nodata' }, async () => {
  const arts = (await dashboardAt(FRONT_END_MODE, SHOWN)).map((one) => one.art)
  expect(arts).toContain('SMALL')
  // exe: 0x45BE97..0x45BEBE, 0x480D8E — printed at depth 0 (dll 0x1000DEE5); the
  // plate's lines and heart 0x1000DF00, its pointer 0x1000F3EF, behind them.
  expect(arts.indexOf('BIG')).toBeGreaterThan(Math.max(arts.lastIndexOf('SMALL'), arts.lastIndexOf('iconhart')))

  const paused = await dashboardAt(FRONT_END_MODE, { ...SHOWN, pause: newPause(1), paused: true })
  const under = paused.map((one) => one.art)
  expect(under.indexOf('pause1')).toBeGreaterThan(under.lastIndexOf('BIG'))
})
