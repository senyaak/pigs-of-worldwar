// PHASE 001 — MARDY PIGS (`frontend/mardy-pigs.md`, issue #699 R1): a new
// team named MARDY PIGS comes up on the squad as TEAM LARD, eight Lard Grunts
// at boot camp. The squad is read off the army SAVE TEAM writes, the way a
// player keeps it; the screen's picture is opened by the reviewer
// (`test-results/…/mardy-squad.png`).

import fs from 'node:fs'
import path from 'node:path'

import { expect, test } from '../app'
import { PHASE_ENV, TMP, launchApp } from '../launch'
import { raiseCampaign, saveArmy, squadStands } from '../menu'
import { parse } from '../../src/lib/game/save'

/** fetext 227..246, Team Lard's twenty names (0x482604, rows 0x4D33A0). */
const LARD_NAMES = [
  'SIMON', 'TAPPER', 'JOHN', 'ANDY', 'MARK', 'JAKE', 'MARTYN', 'IZZY', 'RICKI', 'DOLLY',
  'FIL', 'ADE', 'SHORTY', 'BEN', 'BADDERS', 'PHILIP', 'JIM', 'PAUL', 'JAMES', 'SWEETY'
]

test('MARDY PIGS: the team typed comes up as TEAM LARD, eight Lard Grunts at boot camp', async () => {
  test.setTimeout(90_000)
  const dir = path.join(TMP, 'saves-mardy')
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const launched = await launchApp({ envFile: PHASE_ENV, saveDir: dir })
  const { page } = launched
  try {
    // ONE PLAYER, NEW GAME, the first army, and the name fetext 749 (0x42B268).
    await raiseCampaign(page, 'MARDY PIGS')
    await squadStands(page)
    await page.locator('#player').screenshot({ path: test.info().outputPath('mardy-squad.png') })

    await saveArmy(page, 0)
    const army = parse(fs.readFileSync(path.join(dir, 'savearmy0.json'), 'utf8'))
    if (!army) throw new Error('savearmy0 holds no army')
    // exe: `Team::Create(6)` (0x42B2C4 → 0x482660): fetext 226, nation 6.
    expect(army.name).toBe('TEAM LARD')
    expect(army.nation).toBe(6)
    // exe: eight Grunts (0x4826C2), each a Lard row, no identity twice
    // (0x4825AE..0x4825C3).
    expect(army.squad.map((pig) => pig.rank)).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
    for (const pig of army.squad) expect(LARD_NAMES).toContain(pig.name)
    expect(new Set(army.squad.map((pig) => pig.identity)).size).toBe(8)
    // exe: boot camp, no points (0x4826D3..0x4826F2).
    expect(army.position).toBe(0)
    expect(army.tokens).toBe(0)
    // exe: boot camp's enemy (6 + 1) mod 6, the French (0x41A409).
    expect(army.enemies[0]).toBe(1)
    expect(launched.errors).toEqual([])
  } finally {
    await launched.app.close()
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
