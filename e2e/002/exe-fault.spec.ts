// PHASE 002 (app) — WHERE THE PC EXE CRASHES THE GAME CLOSES
// (lib/game/exeFault.ts, #822).
//
// Which turns fault is the brain's and is pinned pure (unit/grunt.spec.ts), and
// so are the battle's event and the order of the log and the quit
// (unit/exeFault.spec.ts). What no pure spec can reach is the way from there to
// a closed program: the window's IPC, the main process's quit and the session
// log on disk. No shipped map opens on a turn that faults, so the brain's
// answer is given here: main answers the ask first, in the brain's own message.
//
// It runs on an app of its own: closing the shared one would take every later
// spec in the worker down with it.

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { expect } from '@playwright/test'

import { RETHINK_NO_TARGET } from '../../src/lib/game/exeFault'
import { test } from '../app'
import { skipTurn } from '../controller'
import { PHASE_ENV, TMP, launchApp } from '../launch'
import { openBattle } from '../load'

/** A map with somebody to fight, whose second turn is the machine's. */
const MAP = 'ESTU'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

/** Every session log written since `started` (src/main/telemetry.ts). */
const sessionLogs = (started: number): string =>
  readdirSync(TMP)
    .filter((name) => name.startsWith('telemetry-') && statSync(path.join(TMP, name)).mtimeMs >= started)
    .map((name) => readFileSync(path.join(TMP, name), 'utf8'))
    .join('\n')

test('#822 R1: the computer thinks again with no target: the game closes, and its log says why', async () => {
  test.setTimeout(90_000)
  const started = Math.floor(Date.now() / 1000) * 1000
  const launched = await launchApp({ envFile: PHASE_ENV })
  let closed = false
  // No limit of its own: the load is before it, and the test's limit is over both.
  const closing = launched.app.waitForEvent('close', { timeout: 0 }).then(() => {
    closed = true
  })
  try {
    const { page } = launched
    await expect(page.locator('#menu')).toBeVisible()
    await openBattle(page, MAP)
    await skipTurn(page)
    await launched.app.evaluate(({ ipcMain }, fault) => {
      ipcMain.on('brain:send', (event, message: { kind: string; id: number }) => {
        if (message.kind !== 'ask') return
        const order = { kind: 'exeFault', fault }
        event.sender.send('brain:reply', { kind: 'order', id: message.id, order, thought: null, lateDroppable: false, replan: null })
      })
    }, RETHINK_NO_TARGET)
    // exe: library/exception-filter.md § What the player sees — nothing catches
    // the fault: no menu and no message of the game's, the program is gone.
    await closing
    expect(launched.errors).toEqual([])
    // exe: ai/rethink-no-target.md § The read, 0x44477C.
    const said = sessionLogs(started).split('\n').filter((line) => line.includes('[exe-fault]'))
    expect(said).toHaveLength(1)
    expect(said[0]).toContain('0x44477C')
    expect(said[0]).toContain('#822')
    expect(said[0]).toContain(MAP)
  } finally {
    if (!closed) await launched.app.close()
  }
})
