// PHASE 001 — SELECT PIG in a MULTI-PLAYER battle: with FIELD CONDITIONS' row
// on, the turn opens in PIG SELECTION once its card is over, ANGLE UP moves
// the cursor to the side's next pig and FIRE takes it (issue #495;
// `turns/notes.md` § The cursor in the disasm repo). The row is set on its
// own screen, FIELD CONDITIONS beside LEVEL SETUP (#695).
//
// The rules themselves are unit/selectPig.spec.ts and
// unit/selectPigTurn.spec.ts; this is the running build's word that the keys
// reach them and what the screen shows.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, hud, landed, tap } from '../controller'
import { FieldRow } from '../../src/lib/game/fieldConditions'
import { SelectPigRow } from '../../src/lib/game/selectPigOption'
import { choose, openFieldConditions, passSides, setFieldRow } from '../menu'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1: with SELECT PIG on, a turn opens in PIG SELECTION, ANGLE UP moves the cursor and FIRE takes the pig', async ({ app }) => {
  const { page } = app
  // FIELD CONDITIONS' SELECT PIG row, ON (0x52077E; 0x42CAD7 → 0x42C834).
  await openFieldConditions(page)
  await setFieldRow(page, FieldRow.SelectPig, SelectPigRow.On)
  // exe: 0x42D9A2 — ESC hands the cursor back to record 28's items.
  await tap(page, 'menuEscape')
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

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  // The row stands between skirmishes, as the exe's byte does: put it back on
  // its screen, then ESC out of the record and the screen (0x42D9A2, 0x47ED5F).
  await openFieldConditions(page)
  await setFieldRow(page, FieldRow.SelectPig, SelectPigRow.Off)
  await tap(page, 'menuEscape')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])
})
