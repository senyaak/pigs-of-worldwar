// PHASE 002 (app) — THE KEYS DOWN THE SIGHTS, and a pair of them on the
// targeting cursor (#1443), in the running app.
//
// `[exe]`, the disasm repo: `weapons/fire/aim-view-input.md` — down the rifle
// cam FORWARD lowers the aim and BACK raises it, and the ANGLE keys do nothing —
// and `weapons/targeting.md` § Moving the cursor — FORWARD with BACK moves the
// cursor forward. The ramps and the rest are pinned headless
// (unit/aimViewKeys.spec.ts); the pillbox's barrel cam is e2e/002/camera.spec.ts.
// This is that the view itself goes that way.

import { existsSync } from 'node:fs'

import type { Page } from '@playwright/test'

import { PHASE_ENV } from '../launch'
import { expect, test } from '../app'
import { chooseSkill, hold, holding, press, release, tap } from '../controller'
import { advance, holdClock } from '../heldClock'
import { openBattle } from '../load'
import { EXE_FRAME_MS, drawnIn } from '../view'
import { PROVING_GROUND } from '../../src/lib/game/provingGround'
import { SKILL } from '../../src/lib/game/skills'

const HOMING_MISSILE = 34

interface Spot {
  x: number
  y: number
  z: number
}

/** What this spec asks of the app's own `pow.debug`. */
interface KeysDebug {
  aim(): number | null
  view(): string
  camera(): Spot
  facing(): Spot
}

type Window = { pow: { debug: KeysDebug; give(skill: number): boolean } }

const aimOf = async (page: Page): Promise<number> => {
  const aim = await page.evaluate(() => (window as unknown as Window).pow.debug.aim())
  if (aim === null) throw new Error('nothing that aims is out')
  return aim
}
const cameraOf = (page: Page): Promise<Spot> => page.evaluate(() => (window as unknown as Window).pow.debug.camera())
const facingOf = (page: Page): Promise<Spot> => page.evaluate(() => (window as unknown as Window).pow.debug.facing())

/** `skill` given, and taken out of the menu the way a player takes it. */
const takeOut = async (page: Page, skill: number): Promise<void> => {
  expect(await page.evaluate((given) => (window as unknown as Window).pow.give(given), skill)).toBe(true)
  await tap(page, 'action')
  await expect.poll(() => holding(page), { message: 'the hand emptied' }).toBeNull()
  expect(await chooseSkill(page, skill), `${skill} is not in the menu`).toBe(true)
}

const TWENTY_PASSES = 20 * EXE_FRAME_MS

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1 R2 down the rifle cam FORWARD looks down, BACK up, and the ANGLE keys do nothing', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await takeOut(page, SKILL.RIFLE)
  await holdClock(page)
  await press(page, 'aimMode')
  try {
    await drawnIn(page, 'scope')
    const level = await aimOf(page)

    // exe: weapons/fire/aim-view-input.md § The ANGLE keys — not read here. The
    // sights only sway, 2 a pass at most (weapons/fire/sights-sway.md § The step),
    // where a key that aimed would make over 200 of it.
    for (const key of ['aimUp', 'aimDown'] as const) {
      const before = await aimOf(page)
      await hold(page, key, TWENTY_PASSES)
      expect(Math.abs((await aimOf(page)) - before), `${key} aimed`).toBeLessThanOrEqual(2 * 21)
    }
    const rest = await facingOf(page)

    // exe: 0x495B83..0x495B95 — FORWARD lowers the aim, the view with it.
    await hold(page, 'walkForward', TWENTY_PASSES)
    const lowered = await aimOf(page)
    expect(lowered).toBeLessThan(level)
    expect((await facingOf(page)).y, 'the view tipped down').toBeLessThan(rest.y - 0.1)
    await page.screenshot({ path: test.info().outputPath('sights-forward.png') })

    // exe: 0x495C3E..0x495C4E — BACK raises it.
    await hold(page, 'walkBack', 2 * TWENTY_PASSES)
    expect(await aimOf(page)).toBeGreaterThan(level)
    expect((await facingOf(page)).y, 'the view tipped up').toBeGreaterThan(rest.y + 0.1)
    await page.screenshot({ path: test.info().outputPath('sights-back.png') })
  } finally {
    await release(page, 'aimMode')
  }
})

test('R3 FORWARD with BACK moves the targeting cursor forward', async ({ app }) => {
  const { page } = app
  await openBattle(page, PROVING_GROUND)
  await takeOut(page, HOMING_MISSILE)
  await holdClock(page)
  // exe: weapons/fire/targeting-camera.md — the view has arrived by its
  // seventeenth frame, and only then does the cursor move (0x49EF6A).
  await advance(page, 2 * TWENTY_PASSES)
  expect(await page.evaluate(() => (window as unknown as Window).pow.debug.view())).toBe('target')
  await page.screenshot({ path: test.info().outputPath('cursor-before.png') })

  const rest = await cameraOf(page)
  const ahead = await facingOf(page)
  await press(page, 'walkBack')
  try {
    // Forward by the ground the lens looks along: the part of the slide on it.
    const forward = async (): Promise<number> => {
      const now = await cameraOf(page)
      return ((now.x - rest.x) * ahead.x + (now.z - rest.z) * ahead.z) / Math.hypot(ahead.x, ahead.z)
    }
    await advance(page, TWENTY_PASSES)
    const back = await forward()
    expect(back, 'BACK alone goes back').toBeLessThan(-500)
    // exe: 0x4962AC, 0x4962AE — with FORWARD down BACK is never looked at.
    await hold(page, 'walkForward', 2 * TWENTY_PASSES)
    expect(await forward(), 'the pair went forward').toBeGreaterThan(back + 500)
    await page.screenshot({ path: test.info().outputPath('cursor-pair.png') })
  } finally {
    await release(page, 'walkBack')
  }
})
