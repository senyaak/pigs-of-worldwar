// PHASE 001 — FIELD CONDITIONS, record 17 beside MULTI-PLAYER SELECT LEVEL's
// LEVEL SETUP: grey beside the items, the cursor in it on SELECT, its rows
// stepped with RIGHT, and a skirmish reading them (issue #695;
// `frontend/custom-level-options.md` in the disasm repo).
//
// The rules themselves are unit/fieldConditions.spec.ts; this is the running
// build's word that the keys reach them and that the battle opens on them.

import { existsSync } from 'node:fs'

import { PHASE_ENV } from '../launch'
import { expect, leaveBattle, test } from '../app'
import { beginTurn, hud, landed, tap } from '../controller'
import { choose, fieldStates, labels, lightBar, openFieldConditions, passSides, setFieldRow, setSlots, values } from '../menu'
import { FIELD_ROW_COUNT, FIRST_FIELD_STATES, FieldRow } from '../../src/lib/game/fieldConditions'
import { HealthRow, maxHealthFor } from '../../src/lib/game/health'
import type { ClassRecord } from '../../src/lib/game/classRecords'
import type { SelectRow } from '../../src/lib/game/levelSelect'

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 001 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

type Pow = {
  levelSelect: { rows(): { items: SelectRow[]; list: SelectRow[] } }
  debug: { squads(): { pigs: { record: ClassRecord; health: number }[] }[] }
}

/** TURN TIME's state 0, 10 seconds (fetext 308; 0x4309AD..0x4309D8). */
const TEN_SECONDS = 0

test('FIELD CONDITIONS: grey beside LEVEL SETUP, SELECT goes in, RIGHT steps a row, and the skirmish plays on the rows', async ({ app }) => {
  const { page } = app
  await choose(page, 'MULTI-PLAYER')
  await expect(page.locator('#multiplayer')).toBeVisible()
  await setSlots(page, ['PLAYER', 'PLAYER', 'OFF', 'OFF'])
  await choose(page, 'DONE', 'multiPlayer')
  await expect(page.locator('#levelselect')).toBeVisible()
  // exe: 0x42823B..0x42825B — record 17 beside item 5, its six rows grey
  // (0x429964..0x429980) while the cursor is on record 28's items.
  await lightBar(page, 'LEVEL SETUP', 'levelSelect')
  const beside = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.levelSelect.rows().list)
  expect(beside.map((row) => row.text)).toEqual([297, 298, 299, 300, 301, 302])
  await page.screenshot({ path: test.info().outputPath('field-conditions-beside.png') })

  // exe: 0x42C890..0x42C8A9 — SELECT puts the cursor in it.
  await openFieldConditionsFromItems()
  const words = await labels(page, 'levelSelect')
  expect(words).toHaveLength(FIELD_ROW_COUNT)
  for (const word of words) expect(word.length, 'a FIELD CONDITIONS label out of fetext').toBeGreaterThan(0)
  const before = await values(page, 'levelSelect')

  // exe: 0x42AAD5..0x42AAE3, 0x42BA4D..0x42BA6C — RIGHT steps the lit row with
  // wrap: TURN TIME to 10, HEALTH to HALF.
  await setFieldRow(page, FieldRow.TurnTime, TEN_SECONDS)
  await setFieldRow(page, FieldRow.Health, HealthRow.Half)
  const after = await values(page, 'levelSelect')
  expect(after[FieldRow.TurnTime]).not.toBe(before[FieldRow.TurnTime])
  expect(after[FieldRow.Health]).not.toBe(before[FieldRow.Health])
  await page.screenshot({ path: test.info().outputPath('field-conditions-set.png') })

  // exe: 0x42D9A2 — ESC back to the items, then a level of SURVIVAL-NOVICE.
  await tap(page, 'menuEscape')
  await choose(page, 'SURVIVAL-NOVICE', 'levelSelect')
  await choose(page, 'PLAY PEN', 'levelSelect')
  await passSides(page)
  await expect(page.locator('#battle')).toBeVisible({ timeout: 15_000 })

  // exe: 0x430783..0x4307A6, 0x466A6F..0x466AAB — HALF: every pig steps in on
  // half its record's health.
  await landed(page)
  const squads = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.squads())
  const pigs = squads.flatMap((squad) => squad.pigs)
  expect(pigs.length).toBeGreaterThan(0)
  for (const pig of pigs) expect(pig.health, `record ${pig.record}`).toBe(maxHealthFor(pig.record) / 2)

  // exe: 0x4309AD..0x430A01 — the turn is TURN TIME's 10 seconds.
  await beginTurn(page)
  const turn = await hud(page)
  expect(turn.seconds).toBeGreaterThan(0)
  expect(turn.seconds).toBeLessThanOrEqual(10)
  await page.screenshot({ path: test.info().outputPath('field-conditions-battle.png') })

  await leaveBattle(page)
  await expect(page.locator('#menu')).toBeVisible()
  // exe: 0x41AA70 runs only at the cold start (0x47DFEA); the return from a
  // skirmish is mode 2 (0x47E82C), which keeps the rows — still as they were set.
  await openFieldConditions(page)
  const kept = await fieldStates(page)
  expect(kept[FieldRow.TurnTime]).toBe(TEN_SECONDS)
  expect(kept[FieldRow.Health]).toBe(HealthRow.Half)
  // Put them back on their screen for the specs after, then ESC out.
  await setFieldRow(page, FieldRow.TurnTime, FIRST_FIELD_STATES[FieldRow.TurnTime])
  await setFieldRow(page, FieldRow.Health, FIRST_FIELD_STATES[FieldRow.Health])
  expect(await fieldStates(page)).toEqual([...FIRST_FIELD_STATES])
  await tap(page, 'menuEscape')
  await tap(page, 'menuEscape')
  await expect(page.locator('#menu')).toBeVisible()
  expect(app.errors()).toEqual([])

  async function openFieldConditionsFromItems(): Promise<void> {
    await tap(page, 'menuSelect')
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { pow: { levelSelect: { focus(): string } } }).pow.levelSelect.focus()))
      .toBe('field')
  }
})
