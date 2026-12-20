// PHASE 002 (app) — A PIG A BLAST HURTS STANDS WINDED AFTERWARDS (#254).
//
// The blast arm adds twice the damage it dealt to the exertion counter, in the
// 128ths `TakeDamage` is handed (`weapons/fire/blast-fatigue-retraction.md` in
// the disasm repo, 0x477C54), so a grenade's thirty points fill it to the clamp's
// 300 (0x46DCB8); and from 250 up the idle picker stands an unarmed pig in clip 29
// (`anim/idle.md`, 0x472210). The counter's arithmetic is unit/exertion.spec.ts;
// a debug read says what the snapshot THINKS (docs/testing.md), so this reads the
// bones the bystander's MESH wears and holds them against the poses it wore in
// clip 27 before the blast, the way e2e/002/idle-stance.spec.ts reads the sick
// stance.
//
// Clip 29 is also the stand of a pig on ten points or fewer (0x472210, test 8):
// the pig watched keeps more than ten, so the stand it shows is the winded one.

import { existsSync } from 'node:fs'

import { expect, test } from '../app'
import { press, release, warp, weaponOut } from '../controller'
import { PHASE_ENV } from '../launch'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

interface Debug {
  currentPig(): { x: number; z: number }
  squads(): { pigs: { id: number; name: string; x: number; z: number }[] }[]
  health(): { name: string; health: number }[]
  grenades(): unknown[]
  holding(): number | null
  poseOf(id: number): { clip: number | null; bones: number[][] }
}

interface Pow {
  debug: Debug
  battle: { pause(wanted?: boolean): boolean }
  give(skill: number): boolean
}

const GRENADE = 19

/** exe: anim/idle.md, 0x472210 — the stand of tests 8 and 9. */
const WINDED_STAND = 29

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

/** The bones the pig's mesh wears while the snapshot says clip 27, frame by
 * frame for `seconds`. */
const standing = (page: Page, id: number, seconds: number): Promise<number[][][]> =>
  page.evaluate(
    ({ id, seconds }) =>
      new Promise<number[][][]>((resolve) => {
        const poses: number[][][] = []
        const until = performance.now() + seconds * 1000
        const look = (): void => {
          const pose = (window as unknown as { pow: Pow }).pow.debug.poseOf(id)
          if (pose.clip === 27) poses.push(pose.bones)
          if (performance.now() >= until) resolve(poses)
          else requestAnimationFrame(look)
        }
        look()
      }),
    { id, seconds }
  )

/** Watch, every frame, from now: the battle is paused on the first frame the
 * pig's mesh is in the winded stand, and the answer is how far that pose is
 * from every clip-27 pose, or why it never came. */
const watchForTheStand = (page: Page, id: number, library: number[][][], seconds: number): Promise<void> =>
  page.evaluate(
    ({ id, library, seconds, stand }) => {
      const { debug, battle } = (window as unknown as { pow: Pow }).pow
      const w = window as unknown as { __stand?: Promise<{ apart: number } | string> }
      w.__stand = new Promise((resolve) => {
        // The angle between two unit quaternions, either sign.
        const turn = (a: number[], b: number[]): number =>
          2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])))
        const apartFrom27 = (bones: number[][]): number => {
          let nearest = Infinity
          for (const pose of library) {
            let worst = 0
            for (let i = 0; i < bones.length; i++) worst = Math.max(worst, turn(bones[i], pose[i]))
            nearest = Math.min(nearest, worst)
          }
          return nearest
        }
        const seen = new Set<number>()
        const until = performance.now() + seconds * 1000
        const look = (): void => {
          const pose = debug.poseOf(id)
          if (pose.clip !== null) seen.add(pose.clip)
          if (pose.clip === stand) {
            battle.pause(true)
            resolve({ apart: apartFrom27(pose.bones) })
          } else if (performance.now() >= until) {
            resolve(`no clip ${stand} in ${seconds} s; seen ${[...seen].join(', ')}`)
          } else requestAnimationFrame(look)
        }
        requestAnimationFrame(look)
      })
    },
    { id, library, seconds, stand: WINDED_STAND }
  )

const standOutcome = (page: Page): Promise<{ apart: number } | string> =>
  page.evaluate(() => {
    const w = window as unknown as { __stand?: Promise<{ apart: number } | string> }
    if (!w.__stand) throw new Error('nobody is watching for the stand')
    return w.__stand
  })

const healthOf = async (page: Page, name: string): Promise<number> => {
  const all = await page.evaluate(() => (window as unknown as { pow: Pow }).pow.debug.health())
  const one = all.find((pig) => pig.name === name)
  if (!one) throw new Error(`${name} is not in the battle`)
  return one.health
}

test.beforeAll(() => {
  if (!existsSync(PHASE_ENV)) {
    throw new Error('phase 002 starts from the .env phase 000 saves — run the whole suite, not this spec alone')
  }
})

test('R1 a pig a grenade hurts stands winded afterwards, in clip 29', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  // ESTU, the first mission's map: two squads standing at their markers, so the
  // grenade has a bystander to catch (CAMP, the training ground, fields one pig).
  await openBattle(page, 'ESTU')
  const target = await bystanderAndSpot(page)
  const before = await healthOf(page, target.name)

  // Fresh, it stands in clip 27 and its other picks, never winded
  // (exe: anim/idle.md, 0x47222D).
  const library = await standing(page, target.id, 6)
  expect(library.length, 'frames drawn in clip 27').toBeGreaterThan(30)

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
  await press(page, 'fire')
  await release(page, 'fire')
  await expect
    .poll(() => healthOf(page, target.name), { timeout: 10_000, message: 'the blast to hurt the bystander' })
    .toBeLessThan(before)
  await watchForTheStand(page, target.id, library, 20)
  const outcome = await standOutcome(page)
  await page.screenshot({ path: test.info().outputPath('winded-after-the-blast.png') })
  test.info().annotations.push({ type: 'stand', description: JSON.stringify(outcome) })
  if (typeof outcome === 'string') throw new Error(outcome)

  // Winded, not wounded: it kept more than ten points, so test 8 did not pick
  // the stand (exe: anim/idle.md, 0x472210 — `cmp [esi+4C],0x500 / jle`).
  expect(await healthOf(page, target.name)).toBeGreaterThan(10)
  // The mesh wears a pose clip 27 never put on it.
  expect(outcome.apart, 'radians off every clip-27 pose').toBeGreaterThan(0.35)
  await page.evaluate(() => (window as unknown as { pow: Pow }).pow.battle.pause(false))

  expect(app.errors()).toEqual([])
})
