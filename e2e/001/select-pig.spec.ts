// PHASE 001 — SELECT PIG in a MULTI-PLAYER battle: with FIELD CONDITIONS' row
// on, the turn opens in PIG SELECTION once its card is over, ANGLE UP moves
// the cursor to the side's next pig and FIRE takes it (issue #495;
// `turns/notes.md` § The cursor in the disasm repo). The row's own screen is
// #695, so the console sets the row here, as play would until then.
//
// The rules themselves are unit/selectPig.spec.ts and
// unit/selectPigTurn.spec.ts; this is the running build's word that the keys
// reach them and what the screen shows.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, hud, landed, tap } from '../controller'
import { choose, passSides, setSlots } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1: with SELECT PIG on, a turn opens in PIG SELECTION, ANGLE UP moves the cursor and FIRE takes the pig', async ({ app }) => {
  const { page } = app
  // The FIELD CONDITIONS row, ON (lib/game/selectPigOption.ts; screen #695).
  const on = await page.evaluate(() => {
    const pow = (window as unknown as { pow: { selectPig?(on?: boolean): boolean } }).pow
    if (pow.selectPig === undefined) throw new Error('window.pow.selectPig is missing — is the app built?')
    return pow.selectPig(true)
  })
  expect(on).toBe(true)
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  // PLAY1 is offered at two sides too (lib/game/skirmishLevels.ts).
  await choose(page, 'PLAY PEN', 'levelSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })
  await landed(page)
  await beginTurn(page)

  // exe: 0x490D05..0x490D0F, 0x48FE4B..0x48FE61 — the card's end goes to
  // mode 5 under the option, not NORMAL.
  await expect.poll(async () => (await hud(page)).selecting, { message: 'the turn opens in PIG SELECTION' }).toBe(true)
  const first = await hud(page)
  await page.screenshot({ path: test.info().outputPath('select-pig-opening.png') })

  // exe: 0x4926D5..0x4926FE — a fresh ANGLE UP (PAGE UP) steps the cursor to
  // the side's next pig, `Team::NextPig` 0x499370.
  await tap(page, 'aimUp')
  await expect.poll(async () => (await hud(page)).pig, { message: 'the cursor moves on' }).not.toBe(first.pig)
  const moved = await hud(page)
  expect(moved.side).toBe(first.side)
  expect(moved.selecting).toBe(true)
  await page.screenshot({ path: test.info().outputPath('select-pig-moved.png') })

  // exe: 0x49275E..0x49276E — a fresh FIRE takes the cursor's pig, and the
  // turn goes to NORMAL (0x4927B8).
  await tap(page, 'fire')
  await expect.poll(async () => (await hud(page)).selecting, { message: 'FIRE takes the pig' }).toBe(false)
  expect((await hud(page)).pig).toBe(moved.pig)
  await page.screenshot({ path: test.info().outputPath('select-pig-taken.png') })

  // The row stands between skirmishes, as the exe's byte does: put it back.
  await page.evaluate(() => {
    const pow = (window as unknown as { pow: { selectPig?(on?: boolean): boolean } }).pow
    if (pow.selectPig !== undefined) pow.selectPig(false)
  })
  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
