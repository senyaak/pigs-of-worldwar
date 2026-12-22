// PHASE 002 (app) — A HUMAN'S PIG OPENS ITS TURN ON CLIP 0x37.
//
// `Pig::React(7)` puts clip 0x37 on a human's pig at the turn's opening, one
// pass from its first frame, and the standing state then asks the idle picker
// (`anim/idle.md` in the disasm repo, row 7, 0x472501; the tail 0x4727F8). The
// choice and its cadence are unit/turnReact.spec.ts; a debug read says what the
// snapshot THINKS (docs/testing.md), so this reads the bones the pig's MESH is
// wearing — the renderer's own word — and holds the opening's poses against
// the ones it wears in clip 27 once the pass is over.

import { expect, test } from '../app'
import { beginTurn, landed } from '../controller'
import { holdClock } from '../heldClock'
import { Opening, openBattle } from '../load'

type Page = import('@playwright/test').Page

interface Watched {
  /** Every clip the snapshot put the pig in, in the order first seen. */
  clips: number[]
  /** The mesh's bones on each frame of clip 0x37 and of clip 27. */
  opening: number[][][]
  standing: number[][][]
}

/** The acting pig's id: the face whose name the HUD gives. */
const actingId = async (page: Page): Promise<number> => {
  const name = await page.evaluate(() => window.pow!.debug!.hud().pig)
  const face = (await page.evaluate(() => window.pow!.debug!.faces())).find((one) => one.name === name)
  if (!face) throw new Error(`no face for the acting pig ${name}`)
  return face.id
}

/** Every frame for `seconds` of the held clock: the clips the pig is in, and the
 * mesh's bones in 0x37 and in 27. */
const watch = (page: Page, id: number, seconds: number): Promise<Watched> =>
  page.evaluate(
    async ({ id, seconds }) => {
      const { heldClock } = window
      if (!heldClock) throw new Error('the clock is running: hold it before stepping it')
      const seen: Watched = { clips: [], opening: [], standing: [] }
      await heldClock.watch(seconds * 1000, () => {
        const pose = window.pow!.debug!.poseOf(id)
        if (pose.clip !== null && !seen.clips.includes(pose.clip)) seen.clips.push(pose.clip)
        if (pose.clip === 0x37) seen.opening.push(pose.bones)
        if (pose.clip === 27) seen.standing.push(pose.bones)
      })
      return seen
    },
    { id, seconds }
  )

/** The angle between two unit quaternions, either sign. */
const turn = (a: number[], b: number[]): number =>
  2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])))

/** How far the farthest opening pose is from the nearest standing one: the
 * largest angle any one bone is turned off it, radians. */
const apart = (opening: number[][][], standing: number[][][]): number => {
  let farthest = 0
  for (const bones of opening) {
    let nearest = Infinity
    for (const pose of standing) {
      let worst = 0
      for (let i = 0; i < bones.length; i++) worst = Math.max(worst, turn(bones[i], pose[i]))
      nearest = Math.min(nearest, worst)
    }
    farthest = Math.max(farthest, nearest)
  }
  return farthest
}

test('R1: a human\'s pig opens its turn in clip 0x37, then stands about', async ({ app }) => {
  test.setTimeout(60_000)
  const { page } = app
  // Opened dropping and stepped down, so that the watch starts on the turn's first
  // frame: the pass is under two seconds long.
  await openBattle(page, 'LIBERATE', Opening.Dropping)
  await holdClock(page)
  await landed(page)
  await beginTurn(page)
  const id = await actingId(page)
  const seen = await watch(page, id, 8)
  test.info().annotations.push({
    type: 'drawn',
    description: JSON.stringify({ clips: seen.clips, opening: seen.opening.length, standing: seen.standing.length })
  })
  // exe: anim/idle.md row 7, 0x4724F4 — the human's arm: clip 0x37 first …
  expect(seen.clips[0], 'the turn opens on 0x37').toBe(0x37)
  expect(seen.opening.length, 'frames drawn in 0x37').toBeGreaterThan(5)
  // … one pass (0x472501), then the idle picker (0x46F4C7): no longer 0x37.
  expect(seen.clips.length, 'the pass ends into the picker').toBeGreaterThan(1)
  // The mesh wore the opening: a pose clip 27 never puts on it. 27 is forty
  // picks in forty-five of a healthy empty-handed pig (anim/idle.md, 0x47222D).
  expect(seen.standing.length, 'frames drawn in clip 27').toBeGreaterThan(5)
  expect(apart(seen.opening, seen.standing), 'radians off every clip-27 pose').toBeGreaterThan(0.2)
})
