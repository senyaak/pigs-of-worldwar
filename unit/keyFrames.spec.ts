// PHASE 002 (domain) — a clip's key-frame rows, and which of them a pig's
// clip crossed this frame. Pure, no Electron.
//
// The exe's pump fires every row of `afGetKeyFrameList` the clip's cursor has
// passed this frame (0x4733d0, `anim/audio-events.md` § Where the events are):
// a row authored at phase p of a clip of n frames fires on frame p·n/4096.
// lib/game/footsteps.ts and lib/game/heave.ts each keep a cursor of this kind.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createKeyCursor } from '../src/lib/game/keyFrames'
import type { KeyRow } from '../src/lib/game/keyFrames'

/** A 20-frame clip at index 1 and a 35-frame one at index 2 — clip 0 and
 * clip 19 of the shipped library in length. */
const CLIPS = [{ frameCount: 1 }, { frameCount: 20 }, { frameCount: 35 }]
const FRAME = 1 / CLIP_FPS

const ROWS: Readonly<Record<number, readonly KeyRow[]>> = {
  1: [{ phase: 0 }, { phase: 1920 }],
  2: [{ phase: 1170 }]
}
const rowsOf = (clip: number | null): readonly KeyRow[] => (clip === null ? [] : (ROWS[clip] ?? []))

const onePig = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 0, z: 0, heading: 0, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

/** Run `frames` frames and say on which each row fired. */
const fired = (setUp: (anim: ReturnType<typeof createAnim>, pig: Pig) => void, frames: number): [number, number][] => {
  const anim = createAnim(CLIPS)
  const pig = onePig()
  setUp(anim, pig)
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  const out: [number, number][] = []
  for (let frame = 0; frame <= frames; frame++) {
    for (const row of cursor.crossed(pig)) out.push([frame, row.phase])
    anim.update(FRAME)
  }
  return out
}

test('a committed clip fires its row once, on the frame its phase falls on', { tag: '@nodata' }, () => {
  // anim/key-events.js — clip 19's event 22 at phase 1170 of 35 frames is frame 10.
  expect(fired((anim, pig) => anim.playOnce(pig, 2), 60)).toEqual([[10, 1170]])
})

test('a looping clip fires its rows every lap, the one at phase 0 on its first frame', { tag: '@nodata' }, () => {
  // anim/key-events.js — clip 0's run cycle steps at 0 and 1920 of 20 frames: frames 0 and 9.4.
  expect(fired((anim, pig) => anim.setClip(pig, 1), 40)).toEqual([
    [0, 0],
    [10, 1920],
    [20, 0],
    [30, 1920],
    [40, 0]
  ])
})

test('a clip with no rows fires nothing, and a restart starts the count again', { tag: '@nodata' }, () => {
  expect(fired((anim, pig) => anim.setClip(pig, 0), 20)).toEqual([])
  const anim = createAnim(CLIPS)
  const pig = onePig()
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  anim.playOnce(pig, 2)
  const seen: number[] = []
  for (let frame = 0; frame < 15; frame++) {
    seen.push(cursor.crossed(pig).length)
    anim.update(FRAME)
  }
  anim.playOnce(pig, 2)
  for (let frame = 0; frame < 15; frame++) {
    seen.push(cursor.crossed(pig).length)
    anim.update(FRAME)
  }
  expect(seen.filter((n) => n > 0)).toEqual([1, 1])
})
