// PHASE 002 (app) — A POISONED PIG STANDING ABOUT IS DRAWN SICK.
//
// The idle picker gives an empty-handed pig with a status bit up clip 37 SNEEZE
// three picks in sixteen and clip 32 LOOKING GORMLESS otherwise (`anim/idle.md`
// in the disasm repo, 0x4721D9), and every other healthy, clean, empty-handed
// pick is out of 27, 28, 30, 31, 56, 75 and 76. The picker's arms are
// unit/idlePick.spec.ts and its cadence unit/idleCycle.spec.ts; a debug read
// says what the snapshot THINKS (docs/testing.md), so this reads the bones the
// pig's MESH is wearing — the renderer's own word — and holds them against the
// poses it wore in clip 27 before the poison.

import { expect, test } from '../app'
import { openBattle } from '../load'

type Page = import('@playwright/test').Page

/** How far a drawn pose is from the nearest of clip 27's, as the largest angle
 * any one bone is turned off it, radians. */
interface Seen {
  clip: number
  apart: number
  frames: number
}

/** A pig standing about on LIBERATE that nobody drives: not the acting pig. */
const bystander = async (page: Page): Promise<number> => {
  const acting = await page.evaluate(() => window.pow!.debug!.hud().pig)
  const other = (await page.evaluate(() => window.pow!.debug!.faces())).find((one) => one.name !== acting)
  if (!other) throw new Error('LIBERATE fields no pig but the acting one')
  return other.id
}

/** The bones the pig's mesh wears while the snapshot says clip 27, frame by
 * frame for `seconds`, and every clip it was seen in meanwhile. */
const standing = (page: Page, id: number, seconds: number): Promise<{ poses: number[][][]; clips: number[] }> =>
  page.evaluate(
    ({ id, seconds }) =>
      new Promise<{ poses: number[][][]; clips: number[] }>((resolve) => {
        const poses: number[][][] = []
        const clips = new Set<number>()
        const until = performance.now() + seconds * 1000
        const look = (): void => {
          const pose = window.pow!.debug!.poseOf(id)
          if (pose.clip !== null) clips.add(pose.clip)
          if (pose.clip === 27) poses.push(pose.bones)
          if (performance.now() >= until) resolve({ poses, clips: [...clips] })
          else requestAnimationFrame(look)
        }
        look()
      }),
    { id, seconds }
  )

/** Watch, every frame, until the snapshot puts the pig in 32 or 37, and through
 * that pass: how far the mesh's pose got from every pose clip 27 gave it. */
const sick = (page: Page, id: number, library: number[][][], seconds: number): Promise<Seen> =>
  page.evaluate(
    ({ id, library, seconds }) =>
      new Promise<Seen>((resolve, reject) => {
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
        let best: Seen = { clip: -1, apart: 0, frames: 0 }
        const until = performance.now() + seconds * 1000
        const look = (): void => {
          const pose = window.pow!.debug!.poseOf(id)
          if (pose.clip === 32 || pose.clip === 37) {
            const apart = apartFrom27(pose.bones)
            best = { clip: pose.clip, apart: Math.max(best.apart, apart), frames: best.frames + 1 }
          } else if (best.frames > 0) {
            // The sick clip's pass is over: what it drew is the answer.
            resolve(best)
            return
          }
          if (performance.now() >= until) {
            if (best.frames > 0) resolve(best)
            else reject(new Error(`no sick clip in ${seconds} s`))
          } else requestAnimationFrame(look)
        }
        look()
      }),
    { id, library, seconds }
  )

test('R2: a poisoned pig with empty hands is drawn in clip 32 or 37', async ({ app }) => {
  test.setTimeout(90_000)
  const { page } = app
  await openBattle(page, 'LIBERATE')
  const id = await bystander(page)

  // Healthy, clean and empty-handed, its picks are 27, 28, 30, 31, 56, 75 or 76
  // (exe: anim/idle.md, 0x47222D and the map 0x472310) — 27 forty draws in
  // forty-five — and never the sick stance.
  const before = await standing(page, id, 6)
  expect(before.clips, 'clean, it is never sick').not.toContain(32)
  expect(before.clips, 'clean, it is never sick').not.toContain(37)
  expect(before.poses.length, 'frames drawn in clip 27').toBeGreaterThan(30)

  await page.evaluate((one) => window.pow!.debug!.poison(one), id)
  // exe: anim/idle.md, 0x4721D9 — with the bit up every pick is 37 or 32, and a
  // pick comes at the end of the clip it is in (0x46F4C7): the mesh wears a pose
  // clip 27 never put on it.
  const seen = await sick(page, id, before.poses, 30)
  test.info().annotations.push({ type: 'drawn', description: JSON.stringify(seen) })
  expect([32, 37]).toContain(seen.clip)
  expect(seen.apart, 'radians off every clip-27 pose').toBeGreaterThan(0.35)
})
