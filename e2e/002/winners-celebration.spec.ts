// PHASE 002 (app) — THE WINNERS CELEBRATE ALL AT ONCE, each in a clip of its own
// that loops for as long as the ending stands.
//
// exe: `turns/winners-celebration.md` in the disasm repo (0x496790, 0x4976A0,
// 0x472430..0x472486). Who celebrates, the draw and who stops are
// unit/winnersCelebration.spec.ts; this is what the player sees, on a mission
// whose own squad stands in one line. A debug read says what the snapshot thinks
// (docs/testing.md), so the loop is read off the bones each pig's MESH wears.

import path from 'node:path'

import type { Page } from '@playwright/test'

import { expect, test } from '../app'
import { advance, holdClock } from '../heldClock'
import { GAME_DIR } from '../launch'
import { openBattle } from '../load'
import { linesOver } from '../sound'
import { EXE_FRAME_MS } from '../view'
import { loadClips } from '../../src/main/assets'

/** Five of ours down one line of the map, 640 to 960 apart, against four. */
const MAP = 'SUPLINE'
/** exe: 0x472466..0x47247D — the thirteen. */
const FIRST = 0x29
const LAST = 0x35
/** exe: 0x471E44, 0x471E8E — how near the acting pig a winner is stopped. */
const NEAR = 0x400

interface Winner {
  id: number
  name: string
  x: number
  z: number
}

const holdingClock = 'the clock is running: hold it before stepping it'

/** The field: whose turn it is, our squad, and everybody of theirs brought to
 * nothing, the turn at its end. */
const beatThem = (page: Page): Promise<{ acting: string; ours: Winner[] }> =>
  page.evaluate(() => {
    const debug = window.pow?.debug
    if (!debug) throw new Error('no battle scene is up')
    const acting = debug.hud().pig
    const [ours, theirs] = debug.squads()
    const health = new Map(debug.health().map((one) => [one.name, one.health]))
    for (const { id, name } of theirs.pigs) {
      const left = health.get(name)
      if (left === undefined) throw new Error(`no health for ${name}`)
      debug.wound(id, left + 20)
    }
    debug.hurryTurn(0.1)
    return { acting, ours: ours.pigs.map(({ id, name, x, z }) => ({ id, name, x, z })) }
  })

/** One frame of the held clock; whether the battle is over by the end of it. */
const stepped = (page: Page, frames: number): Promise<boolean> =>
  page.evaluate(
    async ({ frames, ms, broken }) => {
      const { heldClock, pow } = window
      const debug = pow?.debug
      if (!heldClock || !debug) throw new Error(broken)
      for (let at = 0; at < frames && debug.ending() === null; at++) await heldClock.advance(ms)
      return debug.ending() !== null
    },
    { frames, ms: EXE_FRAME_MS, broken: holdingClock }
  )

const stepOn = (page: Page, frames: number): Promise<void> => advance(page, frames * EXE_FRAME_MS)

/** Each pig's clip now. */
const clipsOf = (page: Page, ids: number[]): Promise<(number | null)[]> =>
  page.evaluate((all) => all.map((id) => window.pow!.debug!.poseOf(id).clip), ids)

/** What each pig's clip and mesh did, a look a frame. */
interface Track {
  clips: (number | null)[]
  bones: number[][][]
}
const watched = (page: Page, ids: number[], looks: number): Promise<Track[]> =>
  page.evaluate(
    async ({ ids, looks, ms, broken }) => {
      const { heldClock } = window
      if (!heldClock) throw new Error(broken)
      const tracks: Track[] = ids.map(() => ({ clips: [], bones: [] }))
      await heldClock.watch(looks * ms, () => {
        ids.forEach((id, at) => {
          const pose = window.pow!.debug!.poseOf(id)
          tracks[at].clips.push(pose.clip)
          tracks[at].bones.push(pose.bones)
        })
      }, ms)
      return tracks
    },
    { ids, looks, ms: EXE_FRAME_MS, broken: holdingClock }
  )

/** The most any one bone is turned between two poses, radians. */
const apart = (a: number[][], b: number[][]): number =>
  Math.max(
    ...a.map((one, at) => 2 * Math.acos(Math.min(1, Math.abs(one.reduce((sum, value, i) => sum + value * b[at][i], 0)))))
  )

test('R1: every winner celebrates at once and goes on, but the ones beside the acting pig', async ({ app }) => {
  test.setTimeout(120_000)
  const { page } = app
  await openBattle(page, MAP)
  await linesOver(page)
  await holdClock(page)
  const { acting, ours } = await beatThem(page)
  // A dying pig's line runs on the sound's own time, which no held clock stops,
  // and its turn's end waits for it.
  await expect
    .poll(
      async () => {
        await linesOver(page)
        return stepped(page, 25)
      },
      { message: 'the battle is over', timeout: 90_000, intervals: [0] }
    )
    .toBe(true)

  const stood = ours.find(({ name }) => name === acting)
  if (stood === undefined) throw new Error(`${acting} is not one of ours`)
  const beside = ({ name, x, z }: Winner): boolean =>
    name !== acting && Math.abs(x - stood.x) < NEAR && Math.abs(z - stood.z) < NEAR
  expect(ours.filter(beside).length, 'somebody stands beside the acting pig').toBeGreaterThan(0)
  expect(ours.filter((one) => !beside(one)).length, 'and several do not').toBeGreaterThan(2)

  // exe: 0x4976B1..0x4976CE — the whole side in one step, the camera on one. A
  // pig beside the acting one, facing it already, has stopped by this picture.
  const first = await clipsOf(page, ours.map(({ id }) => id))
  for (const [at, one] of ours.entries()) {
    if (beside(one)) continue
    expect(first[at], `${one.name} at the first picture`).toBeGreaterThanOrEqual(FIRST)
    expect(first[at], `${one.name} at the first picture`).toBeLessThanOrEqual(LAST)
  }
  await page.screenshot({ path: test.info().outputPath('ending-0.png') })

  const shipped = await loadClips(path.join(GAME_DIR, 'Chars'))
  // One look a frame, through the longest clip put on and half its next pass.
  const longest = Math.max(...first.map((clip) => (clip === null ? 0 : shipped[clip].frameCount)))
  const tracks = await watched(page, ours.map(({ id }) => id), Math.ceil(longest * 1.5))
  for (const picture of [1, 2, 3, 4]) {
    await page.screenshot({ path: test.info().outputPath(`ending-${picture}.png`) })
    await stepOn(page, 10)
  }

  for (const [at, one] of ours.entries()) {
    const { clips, bones } = tracks[at]
    if (beside(one)) {
      // exe: 0x471DD7, 0x46F083..0x46F11E — it has turned to the acting pig,
      // played 0x36 and stands about, in none of the thirteen.
      const last = clips[clips.length - 1]
      expect(last !== null && (last < FIRST || last > LAST), `${one.name}, beside ${acting}: ${last}`).toBe(true)
      continue
    }
    // exe: 0x472471 — the count 0xFFFF: the same clip the whole time, …
    const clip = first[at]
    if (clip === null) throw new Error(`${one.name} wears no clip`)
    expect(new Set(clips), `${one.name}'s clips`).toEqual(new Set([clip]))
    // …the next pass drawn as the one before, and the pig moving through both.
    const pass = shipped[clip].frameCount
    const drift = Array.from({ length: bones.length - pass }, (_, look) => apart(bones[look], bones[look + pass]))
    const swing = bones.slice(0, pass).map((pose) => apart(bones[0], pose))
    expect(Math.max(...drift), `${one.name}: a pass against the next`).toBeLessThan(0.02)
    expect(Math.max(...swing), `${one.name}: within a pass`).toBeGreaterThan(0.3)
  }
  expect(app.errors()).toEqual([])
})
