// PHASE 002 (domain) — THE PANT: key-frame event 25, a winded pig catching its
// breath. Pure, no Electron.
//
// The read is `anim/audio-events.md`, id 25: the arm 0x473CE1 of the 74-way
// switch 0x4736A0 reads the fatigue `[pig+0x1B8]`, leaves for the epilogue at
// 201 or less (`cmp esi, 0xC9` / `jle`, 0x473CE7..0x473CED), and otherwise plays
// 0x30, 48 P_BREAT2, at `min((fatigue − 200) / 2, 40)` and a pitch of
// `0x61 + (rand & 7)` (0x473CF3..0x473D31). The rows that carry it are counted
// by `anim/clip-event-sounds.js 25`.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { PANTS, createPanting, pant, pantVolume, pantsOf } from '../src/lib/game/panting'

const RUN_CLIP = 0
const THROW_CLIP = 19
/** The frame counts of the clips that matter (anim/clip-event-sounds.js 25:
 * clip 0 is 17 frames, 81 is 53); the rest are filler. */
const CLIPS = Array.from({ length: 93 }, (_, i) => ({ frameCount: i === RUN_CLIP ? 17 : i === 81 ? 53 : 20 }))
const FRAME = 1 / CLIP_FPS

const onePig = (exertion: number): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 1000, z: 2000, heading: 0, pigClass: 0 }]
  })
  const pig = game.players[0].pigs[0]
  pig.exertion = exertion
  return pig
}

/** Every pant a pig makes over `frames` frames of `clip`, looping or once,
 * with the frame it came on. `rolls` counts the draws of the stream. */
const run = (
  pig: Pig,
  clip: number,
  frames: number,
  once: boolean,
  roll: () => number = () => 0
): { frame: number; event: BattleEvent }[] => {
  const anim = createAnim(CLIPS)
  if (once) anim.playOnce(pig, clip)
  else anim.setClip(pig, clip)
  const out: { frame: number; event: BattleEvent }[] = []
  let frame = 0
  const panting = createPanting({ pigs: () => [pig], anim, clips: CLIPS, roll }, (event) => out.push({ frame, event }))
  for (; frame <= frames; frame++) {
    panting.update()
    anim.update(FRAME)
  }
  return out
}

test('R1 five clips carry event 25, one row each', { tag: '@nodata' }, () => {
  // anim/clip-event-sounds.js 25 — "0 f5.0/17, 18 f14.0/21, 27 f11.9/36,
  // 30 f5.0/69, 81 f13.9/53", phases from anim/key-events.js: clip 0 1200,
  // clip 18 2730, clip 27 1356, clip 30 295, clip 81 1078
  expect(PANTS).toEqual({
    0: [{ phase: 1200 }],
    18: [{ phase: 2730 }],
    27: [{ phase: 1356 }],
    30: [{ phase: 295 }],
    81: [{ phase: 1078 }]
  })
  // …and no other clip, the throw's 19 among them
  expect(pantsOf(THROW_CLIP)).toEqual([])
  expect(pantsOf(null)).toEqual([])
})

test('R1 the volume: nothing at 201 or under, half the fatigue over 200, capped at 40', { tag: '@nodata' }, () => {
  // exe: anim/audio-events.md, 0x473CE7 — `cmp esi, 0xC9` / `jle` to the epilogue
  expect(pantVolume(0)).toBeNull()
  expect(pantVolume(200)).toBeNull()
  expect(pantVolume(201)).toBeNull()
  // exe: 0x473CF3..0x473CFC — `lea eax, [esi − 0xC8]`, halved with truncation
  expect(pantVolume(202)).toBe(1)
  expect(pantVolume(203)).toBe(1)
  expect(pantVolume(240)).toBe(20)
  // exe: 0x473CFE..0x473D05 — held to 0x28
  expect(pantVolume(280)).toBe(40)
  expect(pantVolume(300)).toBe(40)
})

test('R1 a pig at 240 pants P_BREAT2 at 20 on the run cycle, once a lap at phase 1200', { tag: '@nodata' }, () => {
  const pig = onePig(240)
  // 17 frames a lap; phase 1200 is frame 1200 × 17 / 4096 = 4.98, so the
  // cursor crosses it on the fifth frame of each lap (anim/clip-event-sounds.js)
  const events = run(pig, RUN_CLIP, 40, false)
  expect(events.map(({ frame }) => frame)).toEqual([5, 22, 39])
  for (const { event } of events) {
    // exe: anim/audio-events.md, 0x473CE1 — volume min((240 − 200) / 2, 40) = 20,
    // pitch 0x61 + (rand & 7) with a draw of 0
    expect(event).toEqual({ kind: 'panted', pig: pig.id, volume: 20, pitch: 97, at: expect.objectContaining({ x: 1000, z: 2000 }) })
  }
})

test('R1 at 300 the volume is the cap, 40', { tag: '@nodata' }, () => {
  const [first] = run(onePig(300), RUN_CLIP, 10, false)
  // exe: 0x473D05 — `mov esi, 0x28`
  expect(first.event).toMatchObject({ kind: 'panted', volume: 40 })
})

test('R1 at 201 or less nothing plays, and the stream is not drawn', { tag: '@nodata' }, () => {
  let draws = 0
  const roll = (): number => {
    draws++
    return 0
  }
  // exe: 0x473CED — the `jle` leaves before the LCG call at 0x473D1E
  expect(run(onePig(201), RUN_CLIP, 40, false, roll)).toEqual([])
  expect(run(onePig(0), RUN_CLIP, 40, false, roll)).toEqual([])
  expect(draws).toBe(0)
})

test('R1 the pitch is 97..104, the low three bits of a draw of the battle stream', { tag: '@nodata' }, () => {
  const pitches: number[] = []
  const emit = (event: BattleEvent): void => {
    if (event.kind === 'panted') pitches.push(event.pitch)
  }
  const pig = onePig(240)
  // exe: 0x473D29..0x473D2B — `and al, 7` / `add al, 0x61`; the pitch is read
  // as a byte (anim/unplaced-sounds.md, 0x43AED2), so the draw's higher bits drop
  for (const draw of [0, 1, 7, 8, 0x7fff, 0x1234]) pant(pig, () => draw, emit)
  expect(pitches).toEqual([97, 98, 104, 97, 104, 101])
})

test('R1 the disguise gesture pants at its phase-1078 row', { tag: '@nodata' }, () => {
  // clip 81, 53 frames: phase 1078 is frame 13.9 (anim/clip-event-sounds.js)
  const events = run(onePig(260), 81, 60, true)
  expect(events.map(({ frame, event }) => [frame, event.kind])).toEqual([[14, 'panted']])
  // exe: 0x473CE1 — min((260 − 200) / 2, 40) = 30
  expect(events[0].event).toMatchObject({ volume: 30 })
})

test('UNCHANGED the pant leaves the fatigue as it is', { tag: '@nodata' }, () => {
  const pig = onePig(240)
  run(pig, RUN_CLIP, 40, false)
  // exe: 0x473CE1..0x473D47 — the arm only reads `[pig+0x1B8]`, it writes nothing
  expect(pig.exertion).toBe(240)
})
