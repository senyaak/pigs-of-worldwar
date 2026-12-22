// PHASE 002 (domain) — THE HEAVE: key-frame event 22, the grunt a pig gives as it
// throws, jumps, strikes or draws a heavy weapon, its fatigue, and on a cold map
// its breath. Pure, no Electron. The jump and the draw in a whole battle are
// unit/heaveInBattle.spec.ts's.
//
// The read is `weapons/fire/throw-sounds.md` § Where the throw is heard
// instead: event 22's arm 0x473BC1..0x473C0F calls the emitter 0x4754F0(0, 0, 5)
// — effect 0x10 at the snout, only on a map with `[game+0x328]` set and never
// for a hidden pig (0x4755C9..0x4755E8) — then plays 61 P_EXERT at the point the
// emitter handed back (0x473C0A), then adds 50 to `[pig+0x1B8]` (0x473C0F). The arm
// asks nothing of the clip or the pig, so every clip that carries it does the same.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { HEAVES, HEAVE_EXERTION, createHeave } from '../src/lib/game/heave'
import { SNOUT, emitterYaw } from '../src/lib/game/emitter'
import { puffDrift } from '../src/lib/game/hurtPuff'
import type { Point, Pose } from '../src/lib/game/pose'

const THROW_CLIP = 19
const RUN_CLIP = 0
/** How long the clips that carry it are (anim/key-events.js); the rest are filler. */
const FRAMES: Readonly<Record<number, number>> = { 8: 14, 15: 28, 19: 35, 21: 48, 40: 51, 42: 31, 43: 34 }
const CLIPS = Array.from({ length: 44 }, (_, i) => ({ frameCount: FRAMES[i] ?? 20 }))
const FRAME = 1 / CLIP_FPS

/** A posed body that answers bone 2 plus its row by adding them to the pig's
 * position, and says which bone and row it was asked for. */
const asked: { bone: number; offset: Point }[] = []
const POSE: Pose = {
  boneToWorld: (pig, bone, offset) => {
    asked.push({ bone, offset })
    return { x: pig.position.x + offset.x, y: pig.position.y - 300, z: pig.position.z + offset.z }
  }
}

const onePig = (heading = 0): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 1000, z: 2000, heading, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

/** Play `clip` once on the pig for `frames` frames; every event, with the frame.
 * `roll` is the battle's stream, 0 unless said. */
const run = (
  pig: Pig,
  cold: boolean,
  clip = THROW_CLIP,
  frames = 40,
  roll: () => number = () => 0
): { frame: number; event: BattleEvent }[] => {
  const anim = createAnim(CLIPS)
  anim.playOnce(pig, clip)
  const out: { frame: number; event: BattleEvent }[] = []
  let frame = 0
  const heave = createHeave({ pigs: () => [pig], anim, clips: CLIPS, pose: POSE, cold, roll }, (event) =>
    out.push({ frame, event })
  )
  for (; frame <= frames; frame++) {
    heave.update()
    anim.update(FRAME)
  }
  return out
}

/** Every clip that carries event 22 but the doorway's 7, whose rows are
 * lib/game/doorRows.ts's (unit/doorRows.spec.ts): the phase and the frame it is
 * heard on, `node anim/key-events.js <clip>`. */
const HEAVING: { clip: number; what: string; phase: number; frame: number }[] = [
  { clip: 8, what: 'the standing jump', phase: 3212, frame: 11 },
  { clip: 15, what: 'a heavy weapon drawn', phase: 2190, frame: 15 },
  { clip: 19, what: 'the throw', phase: 1170, frame: 10 },
  { clip: 21, what: 'the trotter, the knife and the sword', phase: 1190, frame: 14 },
  { clip: 40, what: 'getting to its feet', phase: 0, frame: 0 },
  { clip: 42, what: 'the second celebration', phase: 660, frame: 5 },
  { clip: 43, what: 'the third celebration', phase: 720, frame: 6 }
]

test('R1 the clips that carry event 22, and where', { tag: '@nodata' }, () => {
  // anim/key-events.js — 8: 3212@f11.0, 15: 2190@f15.0, 19: 1170@f10.0,
  // 21: 1190@f13.9, 40: 0@f0.0, 42: 660@f5.0, 43: 720@f6.0, one id 22 each
  expect(HEAVES).toEqual(Object.fromEntries(HEAVING.map(({ clip, phase }) => [clip, [{ phase }]])))
})

for (const { clip, what, frame } of HEAVING) {
  test(`R1 clip ${clip}, ${what}: one grunt at frame ${frame}, 50 of fatigue, a breath when it is cold`, { tag: '@nodata' }, () => {
    const pig = onePig()
    // exe: 0x473C0A — P_EXERT once a pass, on the frame the cursor reaches the
    // row (0x473467..0x473498); a warm map breathes nothing (0x4755DB)
    expect(run(pig, false, clip, 60).map((one) => [one.frame, one.event.kind])).toEqual([[frame, 'exerted']])
    // exe: 0x473C0F — `add [esi+0x1B8], 0x32`
    expect(pig.exertion).toBe(50)
    // exe: 0x473BD3 — the emitter 0x4754F0(0, 0, 5) first: effect 0x10 on a cold map
    expect(run(onePig(), true, clip, 60).map((one) => [one.frame, one.event.kind])).toEqual([
      [frame, 'breathed'],
      [frame, 'exerted']
    ])
  })
}

test('R1 the grunt rolls its pitch and then its volume off the battle\'s stream', { tag: '@nodata' }, () => {
  const rolled = (first: number, second: number): BattleEvent[] => {
    const queue = [first, second]
    const out = run(onePig(), true, 8, 40, () => {
      const next = queue.shift()
      if (next === undefined) throw new Error('a third draw')
      return next
    })
    expect(queue, 'two draws').toEqual([])
    return out.map(({ event }) => event).filter(({ kind }) => kind === 'exerted')
  }
  // exe: 0x473BEC..0x473BF3 — the pitch first, `0x5A + (rand & 0x1F)`, 90..121;
  // 0x473BF6..0x473C04 — then the volume, `0x28 + (rand & 0xF)`, 40..55. The
  // breath before them draws nothing (0x4754F0's arm 0, 0x47561F..0x47569F).
  expect(rolled(0, 0)).toMatchObject([{ pitch: 90, volume: 40 }])
  expect(rolled(0x1f, 0)).toMatchObject([{ pitch: 121, volume: 40 }])
  expect(rolled(0, 0xf)).toMatchObject([{ pitch: 90, volume: 55 }])
  expect(rolled(0x7fe0, 0x7ff0), 'the bits above the masks').toMatchObject([{ pitch: 90, volume: 40 }])
})

test('R1 a clip cut short before its row grunts not at all, and one past it has grunted', { tag: '@nodata' }, () => {
  // exe: 0x473467..0x473498 — a row fires only once the cursor has reached it,
  // and another clip starts the rows over (0x4735C0, `SetAnim` at 0x471F41)
  const cut = onePig()
  const anim = createAnim(CLIPS)
  const out: BattleEvent[] = []
  const heave = createHeave({ pigs: () => [cut], anim, clips: CLIPS, pose: POSE, cold: false, roll: () => 0 }, (event) =>
    out.push(event)
  )
  const play = (frames: number): void => {
    for (let frame = 0; frame < frames; frame++) {
      heave.update()
      anim.update(FRAME)
    }
  }
  anim.playOnce(cut, 8)
  play(11) // frames 0..10
  anim.setClip(cut, RUN_CLIP)
  play(20)
  expect(out).toEqual([])
  expect(cut.exertion).toBe(0)
  anim.playOnce(cut, 8)
  play(12) // …and frame 11
  anim.setClip(cut, RUN_CLIP)
  play(20)
  expect(out.map(({ kind }) => kind)).toEqual(['exerted'])
  expect(cut.exertion).toBe(50)
})

test('R1 the fatigue it adds is held to 300', { tag: '@nodata' }, () => {
  const pig = onePig()
  pig.exertion = 280
  run(pig, false, 8)
  // exe: 0x46DCB2..0x46DCCF — `Pig::Update` clamps `[pig+0x1B8]` to 0..300
  expect(pig.exertion).toBe(300)
})

test('R1 a throw grunts once, at frame 10, and tires the pig by 50', { tag: '@nodata' }, () => {
  const pig = onePig()
  const events = run(pig, false)
  // exe: weapons/fire/throw-sounds.md, 0x473C0A — P_EXERT once, at frame 10 of clip 19
  expect(events.map(({ frame, event }) => [frame, event.kind])).toEqual([[10, 'exerted']])
  // exe: 0x473C0F — `add [esi+0x1B8], 0x32`
  expect(HEAVE_EXERTION).toBe(50)
  expect(pig.exertion).toBe(50)
  // …and a clip that carries no event 22 does none of it.
  const runner = onePig()
  expect(run(runner, false, RUN_CLIP)).toEqual([])
  expect(runner.exertion).toBe(0)
})

test('R1 on a warm map the grunt plays at the pig and nothing is breathed', { tag: '@nodata' }, () => {
  const pig = onePig()
  const [only] = run(pig, false)
  // exe: 0x4755CE..0x4755DB — `[game+0x328]` clear, the emitter returns with
  // the pig's own position in its points (0x47555D..0x4755C1)
  expect(only.event).toMatchObject({ kind: 'exerted', pig: pig.id, at: { x: 1000, z: 2000 } })
})

test('R3 on a cold map it breathes a puff at the snout first, and grunts there', { tag: '@nodata' }, () => {
  asked.length = 0
  const pig = onePig()
  const events = run(pig, true)
  // exe: 0x473BD3 the emitter, then 0x473C0A the sound: the puff comes first
  expect(events.map(({ frame, event }) => [frame, event.kind])).toEqual([
    [10, 'breathed'],
    [10, 'exerted']
  ])
  // exe: effects/coloured-puffs.md — a1 = 0 is bone 2 and row 7 of 0x4D0EE0, (150, 0, 0)
  expect(SNOUT).toEqual({ bone: 2, row: { x: 150, y: 0, z: 0 }, add: 0 })
  expect(asked).toEqual([{ bone: 2, offset: { x: 150, y: 0, z: 0 } }])
  const breath = events[0].event
  const grunt = events[1].event
  if (breath.kind !== 'breathed' || grunt.kind !== 'exerted') throw new Error('not a breath and a grunt')
  // exe: 0x475824 — the point handed back is the snout, and the sound plays there
  expect(grunt.at).toEqual(breath.at)
  expect(breath.at).toEqual({ x: 1150, y: pig.position.y - 300, z: 2000 })
})

test('R3 a hidden pig breathes nothing, and still grunts', { tag: '@nodata' }, () => {
  const pig = onePig()
  pig.hidden = true
  // exe: 0x4755E1 — `[pig+0x3B2]` = 1 skips the effect for id 5
  expect(run(pig, true).map(({ event }) => event.kind)).toEqual(['exerted'])
})

test('R3 the breath drifts 10 a frame at the mirrored yaw', { tag: '@nodata' }, () => {
  // exe: 0x47552B..0x475535 — the emitter keeps 0x1000 − h; the snout's add is 0
  expect(emitterYaw(0, 0)).toBe(0)
  expect(emitterYaw(0x400, 0)).toBe(0xc00)
  expect(emitterYaw(0xc00, 0)).toBe(0x400)
  // exe: effects/coloured-puffs.md — the constructor's words are 128 over the
  // vector's length, Init's velocity the word × 20/256: about 10 along the ground
  expect(puffDrift(0)).toEqual({ x: 10, y: 0, z: 0 })
  expect(puffDrift(0x400)).toEqual({ x: 0, y: 0, z: 10 })
  expect(puffDrift(0xc00)).toEqual({ x: 0, y: 0, z: -10 })
  // 4096·cos 45° cuts to 2896, the length to 4095, the word to 90, the step to 7
  expect(puffDrift(0x200)).toEqual({ x: 7, y: 0, z: 7 })

  // A pig facing +z (heading 0, the exe's h = 0x400) breathes BACK along −z:
  // the defect, built as the exe has it (docs/facts/exe-fixes.md).
  const facingZ = run(onePig(0), true)[0].event
  if (facingZ.kind !== 'breathed') throw new Error('no breath')
  expect(facingZ.drift).toEqual({ x: 0, y: 0, z: -10 })
  // …and one facing +x (h = 0) breathes forward along +x, where the two agree.
  const facingX = run(onePig(Math.PI / 2), true)[0].event
  if (facingX.kind !== 'breathed') throw new Error('no breath')
  expect(facingX.drift).toEqual({ x: 10, y: 0, z: 0 })
})
