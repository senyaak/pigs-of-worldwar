// PHASE 002 (domain) — a clip's key-frame rows, and which of them a pig's
// clip crossed this frame. Pure, no Electron.
//
// A row authored at phase p of a clip of n frames comes due on frame p·n/4096.
// The exe's pump fires ONE due row a frame (0x473467..0x473498,
// `anim/clip-event-sounds.md` § Which rows fire at all): `createRowPump`.
// `createKeyCursor` fires every row crossed in the frame, the same wherever a
// family's rows come a frame apart; lib/game/footsteps.ts and lib/game/heave.ts
// each keep one, lib/game/doorRows.ts the pump.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createKeyCursor, createRowPump } from '../src/lib/game/keyFrames'
import type { KeyRow } from '../src/lib/game/keyFrames'

/** A 20-frame clip at index 1 and 35-frame ones at 2 and 3 — clip 0 and
 * clip 19 of the shipped library in length; 3 carries rows of its own. */
const CLIPS = [{ frameCount: 1 }, { frameCount: 20 }, { frameCount: 35 }, { frameCount: 35 }]
const FRAME = 1 / CLIP_FPS

const ROWS: Readonly<Record<number, readonly KeyRow[]>> = {
  1: [{ phase: 0 }, { phase: 1920 }],
  2: [{ phase: 1170 }],
  3: [{ phase: 1170 }, { phase: 1300 }, { phase: 1400 }, { phase: 3000 }]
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

test('a committed clip held on its last frame does not come round to its first row', { tag: '@nodata' }, () => {
  // exe: anim/attack-sequence.md § One step, 0x46E5C8..0x46E618 — the wrap takes one
  // off the repeat count, and a count that is out ends the clip there. Clip 40,
  // put on for one pass, carries event 22 at phase 0 (anim/key-events.js 40).
  expect(fired((anim, pig) => anim.playOnce(pig, 1), 60)).toEqual([
    [0, 0],
    [10, 1920]
  ])
})

test('a committed clip fires its row once, on the frame its phase falls on', { tag: '@nodata' }, () => {
  // anim/key-events.js — clip 19's event 22 at phase 1170 of 35 frames is frame 10.
  expect(fired((anim, pig) => anim.playOnce(pig, 2), 60)).toEqual([[10, 1170]])
  // …and every row crossed in a frame fires in it: clip 3's are this spec's own,
  // at frames 10, 11.1, 12 and 25.6.
  expect(fired((anim, pig) => anim.playOnce(pig, 3), 60)).toEqual([
    [10, 1170],
    [12, 1300],
    [12, 1400],
    [26, 3000]
  ])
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

test('a pass begun at a wrap that keeps the rows fires none, and the next plain wrap starts them over', { tag: '@nodata' }, () => {
  // exe: anim/standing-arm.md § The flinch — its three cursors wrap with no
  // 0x4735C0 (0x46F0D9, 0x46F15C, 0x46F1F1), every other wrap calls it
  const anim = createAnim(CLIPS)
  const pig = onePig()
  anim.setClip(pig, 1)
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  const out: [number, number][] = []
  for (let frame = 0; frame <= 105; frame++) {
    for (const row of cursor.crossed(pig)) out.push([frame, row.phase])
    // Passes 1 and 2 begin on frames 20 and 40, pass 3 at a plain wrap, pass 4 not.
    if (frame < 45 || (frame > 65 && frame < 85)) anim.keepRows(pig)
    anim.update(FRAME)
  }
  expect(out).toEqual([
    [0, 0],
    [10, 1920],
    [60, 0],
    [70, 1920],
    [100, 0]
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

/** The same run through the exe's one-a-frame pump. */
const pumped = (fromPhase: number, frames: number): [number, number][] => {
  const anim = createAnim(CLIPS)
  const pig = onePig()
  anim.playOnce(pig, 3, fromPhase)
  const pump = createRowPump(anim, CLIPS, rowsOf)
  const out: [number, number][] = []
  for (let frame = 0; frame <= frames; frame++) {
    for (const row of pump.crossed(pig)) out.push([frame, row.phase])
    anim.update(FRAME)
  }
  return out
}

test('the row pump fires ONE row a frame: two rows due together come a frame apart', { tag: '@nodata' }, () => {
  // exe: 0x473467..0x473498 — the pump compares the cursor with the next row,
  // dispatches it and steps the index, then returns: one row per call
  expect(pumped(0, 60)).toEqual([
    [10, 1170],
    [12, 1300],
    [13, 1400],
    [26, 3000]
  ])
})

test('…so a clip put on past several rows plays them on that many frames in a row', { tag: '@nodata' }, () => {
  // exe: anim/moment-sounds.md § Going in and coming out — the OUT arm writes the
  // cursor past three rows (0x46A1F9) and they play on the first three frames
  expect(pumped(2000, 60)).toEqual([
    [0, 1170],
    [1, 1300],
    [2, 1400],
    [9, 3000]
  ])
})

test('…and its count starts over only when the clip is put on again', { tag: '@nodata' }, () => {
  // exe: 0x4735C0 sets [pig+0x394] back to 0, called by SetAnim (0x471F41)
  const anim = createAnim(CLIPS)
  const pig = onePig()
  const pump = createRowPump(anim, CLIPS, rowsOf)
  const seen: number[] = []
  for (const from of [2000, 2000]) {
    anim.playOnce(pig, 3, from)
    for (let frame = 0; frame < 3; frame++) {
      seen.push(...pump.crossed(pig).map((row) => row.phase))
      anim.update(FRAME)
    }
  }
  expect(seen).toEqual([1170, 1300, 1400, 1170, 1300, 1400])
})

test('R1 a gone pig fires none of its rows, through the cursor or the pump, whatever clip it wears', { tag: '@nodata' }, () => {
  // exe: anim/clip-event-sounds.md § Which rows fire at all — the pumps run only
  // inside the pig update 0x46CB50, past its state-8 exit (0x46CBF9..0x46CC05):
  // a removed pig (`Pig.gone`) keeps its clip and fires no row of it
  const anim = createAnim(CLIPS)
  const looping = onePig()
  const once = onePig()
  anim.setClip(looping, 1)
  anim.playOnce(once, 3, 2000)
  looping.gone = true
  once.gone = true
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  const pump = createRowPump(anim, CLIPS, rowsOf)
  let fired = 0
  for (let frame = 0; frame <= 60; frame++) {
    fired += cursor.crossed(looping).length + pump.crossed(once).length
    anim.update(FRAME)
  }
  expect(fired).toBe(0)
})

test('a clip held still fires none of its rows, and goes on where it stood once let go', { tag: '@nodata' }, () => {
  // exe: the pump is the end of the routine that moves the cursor (0x473467..0x473498
  // in 0x473350), so a pig whose cursor is not moved asks for no row: a pig inside a
  // building or a vehicle, outside an attack (objects/inside-update.md, 0x46E12E)
  const anim = createAnim(CLIPS)
  const looping = onePig()
  const once = onePig()
  anim.setClip(looping, 1)
  anim.playOnce(once, 3, 2000)
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  const pump = createRowPump(anim, CLIPS, rowsOf)
  const seen = (): number[] => [...cursor.crossed(looping), ...pump.crossed(once)].map((row) => row.phase)
  for (let frame = 0; frame < 30; frame++) {
    anim.hold(looping)
    anim.hold(once)
    anim.update(FRAME)
    expect(seen(), `held frame ${frame}`).toEqual([])
  }
  expect(anim.wornBy(looping).elapsed).toBe(0)
  anim.update(FRAME)
  expect(seen()).toEqual([0, 1170])
})

/** Drive clip 3 from its start a frame at a time by these rates, a clip frame at 1,
 * and say on which move each row fired. */
const driven = (rates: readonly number[]): [number, number][] => {
  const anim = createAnim(CLIPS)
  const pig = onePig()
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  const out: [number, number][] = []
  rates.forEach((rate, move) => {
    // Two stretches a frame: the pump goes by whole frames.
    for (let half = 0; half < 2; half++) {
      anim.drive(pig, 3, rate, FRAME / 2)
      for (const row of cursor.crossed(pig)) out.push([move, row.phase])
      // …and the clips' own burn-down leaves a driven clip alone.
      anim.update(FRAME)
    }
  })
  return out
}
const over = (rate: number, moves: number): number[] => Array<number>(moves).fill(rate)

test('a driven clip put on backwards takes its rows last first, also when it is moved forwards', { tag: '@nodata' }, () => {
  // A frame of 35 is 117 of phase. The first frame puts it on at 0xFFF; ten back is
  // 2925, and 3000 is met on the tenth (exe: 0x473431..0x473465, at or under).
  // Then eleven forward wrap it (4212), the rows start over (0x4735C0), and the
  // cursor, 116 and 233 and on, is under all four: one a move from the next on.
  expect(driven([-1, ...over(-1, 10), ...over(1, 16)])).toEqual([
    [10, 3000],
    [22, 3000],
    [23, 1400],
    [24, 1300],
    [25, 1170]
  ])
})

test('…and one put on forwards takes them first to last, one a move', { tag: '@nodata' }, () => {
  // exe: 0x473467..0x473498 — 1170 of 35 frames is move 10, 1300 move 12 (11.1), and
  // 1400, met on that move too (11.96), waits for the next.
  expect(driven(over(1, 27))).toEqual([
    [10, 1170],
    [12, 1300],
    [13, 1400],
    [26, 3000]
  ])
})

test('…but backwards while it is moved back', { tag: '@nodata' }, () => {
  // exe: 0x473356..0x473367 — a move back takes the rows from the other end whatever
  // the start left. The index goes on, so with three behind it the fourth from the
  // end is the first, 1170, met on the ninth half-speed move back. The four moves are
  // what the exe's 0x473350 and 0x4735C0 give for these rows, run as
  // weapons/fire/burst-footfalls.py runs clip 4's.
  expect(driven([...over(1, 15), ...over(-0.5, 14)])).toEqual([
    [10, 1170],
    [12, 1300],
    [13, 1400],
    [23, 1170]
  ])
})

test('a clip driven again after another starts its rows over', { tag: '@nodata' }, () => {
  // exe: 0x4735C0 sets [pig+0x394] back to 0, called by SetAnim (0x471F41).
  const anim = createAnim(CLIPS)
  const pig = onePig()
  const cursor = createKeyCursor(anim, CLIPS, rowsOf)
  for (let burst = 0; burst < 2; burst++) {
    const seen: [number, number][] = []
    for (let move = 0; move <= 13; move++) {
      anim.drive(pig, 3, 1, FRAME)
      for (const row of cursor.crossed(pig)) seen.push([move, row.phase])
    }
    expect(seen, `burst ${burst + 1}`).toEqual([[10, 1170], [12, 1300], [13, 1400]])
    anim.setClip(pig, 2)
    cursor.crossed(pig)
  }
})

test('a driven clip moves on the exe\'s frame, however the frame is cut up', { tag: '@nodata' }, () => {
  // A sum of thirds falls a hair short of a frame: the pump goes a row a FRAME (0x473350).
  const anim = createAnim(CLIPS)
  const pig = onePig()
  for (let frame = 1; frame <= 30; frame++) {
    for (let third = 0; third < 3; third++) anim.drive(pig, 3, 1, FRAME / 3)
    // The first frame puts it on and moves nothing (0x46C3C2..0x46C3E7).
    expect(anim.wornBy(pig).driven?.moves, `frame ${frame}`).toBe(frame - 1)
  }
})

test('the clip a burst drove runs by itself once something else puts it on', { tag: '@nodata' }, () => {
  // exe: 0x46C3C2..0x46C3E7 — a held turn key wears the same clip 4 from its start.
  const anim = createAnim(CLIPS)
  const pig = onePig()
  for (let move = 0; move < 10; move++) anim.drive(pig, 3, -1, FRAME)
  const { revision } = anim.wornBy(pig)
  anim.setClip(pig, 3)
  expect(anim.wornBy(pig).revision).not.toBe(revision)
  anim.update(FRAME)
  expect(anim.wornBy(pig).elapsed).toBeCloseTo(FRAME, 9)
  // …and a clip driven takes the place of another that was (0x46C3B9: is it on?).
  anim.drive(pig, 3, 1, FRAME)
  anim.drive(pig, 2, 1, FRAME)
  expect(anim.wornBy(pig).index).toBe(2)
})
