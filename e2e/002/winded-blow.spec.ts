// PHASE 002 (app) — A PIG A BLAST HURTS IS WINDED BY IT, AND PANTS (#254).
//
// The blast arm adds twice the damage it dealt to the exertion counter, in the
// 128ths `TakeDamage` is handed (`weapons/fire/blast-fatigue-retraction.md` in
// the disasm repo, 0x477C54), so a grenade's thirty points fill it to the clamp's
// 300 (0x46DCB8). Past 201 the pant, key-frame event 25, plays P_BREAT2 at the
// marks of the clips that carry it (`anim/audio-events.md`, 0x473CE1..0x473D47;
// lib/game/panting.ts) — the standing idle 27 among them, which a pig the blast
// threw wears once it is up again. A fresh battle has nobody that tired: the
// walk winds a pig one a frame (0x46B254) and a hard landing adds 60 (0x47132B),
// neither of them past 201 here. So a pant heard after the blast is the blow's.
//
// The counter's arithmetic is unit/exertion.spec.ts. The winded STAND, clip 29
// at 250 (`anim/idle.md`, 0x472210), is not what this shows: the throw, the
// bounce, the get-up and the brush-off drain the counter under 250 before the
// pig stands idle (the clips seen are annotated).

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { press, release, warp, weaponOut } from '../controller'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'
import { BATTLE_SOUNDS } from '../../src/renderer/src/audio/battle'

type Page = import('@playwright/test').Page

interface Debug {
  currentPig(): { x: number; z: number }
  squads(): { pigs: { id: number; name: string; x: number; z: number }[] }[]
  health(): { name: string; health: number }[]
  grenades(): unknown[]
  holding(): number | null
  sounds(): string[]
  poseOf(id: number): { clip: number | null }
}

interface Pow {
  debug: Debug
  give(skill: number): boolean
}

const GRENADE = 19

/** How far from the bystander the thrower stands: inside the grenade's 512
 * core, so it takes the whole thirty (lib/game/grenade.ts, `blastFalloff`),
 * and far enough that the two bodies do not overlap. */
const BESIDE = 220

/** The bystander nearest the acting pig's start, and the spot BESIDE it. */
const bystanderAndSpot = (page: Page): Promise<{ id: number; name: string; x: number; z: number }> =>
  page.evaluate((beside) => {
    const { debug } = (window as unknown as { pow: Pow }).pow
    const me = debug.currentPig()
    const others = debug
      .squads()
      .flatMap((side) => side.pigs)
      .filter((one) => Math.hypot(one.x - me.x, one.z - me.z) > 1)
    if (others.length === 0) throw new Error('the map fields no pig but the acting one')
    const one = others.reduce((a, b) => (Math.hypot(a.x - me.x, a.z - me.z) <= Math.hypot(b.x - me.x, b.z - me.z) ? a : b))
    const away = Math.hypot(me.x - one.x, me.z - one.z)
    return {
      id: one.id,
      name: one.name,
      x: one.x + ((me.x - one.x) / away) * beside,
      z: one.z + ((me.z - one.z) / away) * beside
    }
  }, BESIDE)

/** Every clip the pig's snapshot shows, frame by frame from now, kept in the
 * page until asked for. */
const watchClips = (page: Page, id: number): Promise<void> =>
  page.evaluate((id) => {
    const w = window as unknown as { __clips?: number[] }
    const clips: number[] = []
    w.__clips = clips
    const look = (): void => {
      const clip = (window as unknown as { pow: Pow }).pow.debug.poseOf(id).clip
      if (clip !== null && clips[clips.length - 1] !== clip) clips.push(clip)
      requestAnimationFrame(look)
    }
    look()
  }, id)

const clipsSeen = (page: Page): Promise<number[]> =>
  page.evaluate(() => (window as unknown as { __clips?: number[] }).__clips ?? [])

const healthOf = async (page: Page, name: string): Promise<number> => {
  const all = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.health())
  const one = all.find((pig) => pig.name === name)
  if (!one) throw new Error(`${name} is not in the battle`)
  return one.health
}

/** Every sound asked for since the app was launched, other specs' battles included. */
const heard = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.sounds())

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1 a pig a grenade hurts is winded by it: it pants once it is up', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // ESTU, the first mission's map: two squads standing at their markers, so the
  // grenade has a bystander to catch (CAMP, the training ground, fields one pig).
  await openBattle(page, 'ESTU')
  const { length: earlier } = await heard(page)
  /** What this battle has been heard to play. */
  const heardHere = async (): Promise<string[]> => (await heard(page)).slice(earlier)
  const target = await bystanderAndSpot(page)
  const before = await healthOf(page, target.name)

  await warp(page, target.x, target.z, 0)
  expect(await page.evaluate((s) => (window as unknown as { pow: Pow }).pow.give(s), GRENADE)).toBe(true)
  await expect.poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.holding())).toBe(GRENADE)
  await weaponOut(page)

  // A bare tap drops it at the pig's feet, and a second press sets it off where
  // it lies (e2e/002/grenade.spec.ts).
  await press(page, 'fire')
  await release(page, 'fire')
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.grenades().length), {
      timeout: 4000,
      message: 'the grenade to leave the hand'
    })
    .toBeGreaterThan(0)
  const pant = BATTLE_SOUNDS.pant.sound
  expect(await heardHere(), 'nobody is winded before the blast').not.toContain(pant)
  await watchClips(page, target.id)
  await press(page, 'fire')
  await release(page, 'fire')
  await expect
    .poll(() => healthOf(page, target.name), { timeout: 10_000, message: 'the blast to hurt the bystander' })
    .toBeLessThan(before)

  // exe: 0x477C54 — thirty points make 7680, held at 300; 0x473CE7 — past 201
  // event 25 plays P_BREAT2 (0x473D31).
  await expect
    .poll(heardHere, { timeout: 20_000, message: 'a pant after the blast' })
    .toContain(pant)
  await page.screenshot({ path: test.info().outputPath('panting-after-the-blast.png') })
  console.log(`the bystander's clips since the blast: ${JSON.stringify(await clipsSeen(page))}`)

  expect(app.errors()).toEqual([])
})
