// PHASE 002 (domain) — THE HEAVE: clip 19's key-frame event 22, the grunt a
// pig gives as it throws, its fatigue, and on a cold map its breath. Pure, no
// Electron.
//
// The read is `weapons/fire/throw-sounds.md` § Where the throw is heard
// instead: event 22's arm 0x473BC1..0x473C0F calls the emitter 0x4754F0(0, 0, 5)
// — effect 0x10 at the snout, only on a map with `[game+0x328]` set and never
// for a hidden pig (0x4755C9..0x4755E8) — then plays 61 P_EXERT at the point the
// emitter handed back (0x473C0A), then adds 50 to `[pig+0x1B8]` (0x473C0F).

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { CLIP_FPS } from '../src/lib/game/clips'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { HEAVES, HEAVE_EXERTION, createHeave } from '../src/lib/game/heave'
import { SNOUT_BONE, SNOUT_ROW, emitterYaw } from '../src/lib/game/snoutBreath'
import { puffDrift } from '../src/lib/game/hurtPuff'
import type { Point, Pose } from '../src/lib/game/pose'

const THROW_CLIP = 19
const RUN_CLIP = 0
/** Clip 19 is 35 frames long (anim/key-events.js); the rest are filler. */
const CLIPS = Array.from({ length: 20 }, (_, i) => ({ frameCount: i === THROW_CLIP ? 35 : 20 }))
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

/** Play `clip` once on the pig for `frames` frames; every event, with the frame. */
const run = (pig: Pig, cold: boolean, clip = THROW_CLIP, frames = 40): { frame: number; event: BattleEvent }[] => {
  const anim = createAnim(CLIPS)
  anim.playOnce(pig, clip)
  const out: { frame: number; event: BattleEvent }[] = []
  let frame = 0
  const heave = createHeave({ pigs: () => [pig], anim, clips: CLIPS, pose: POSE, cold }, (event) =>
    out.push({ frame, event })
  )
  for (; frame <= frames; frame++) {
    heave.update()
    anim.update(FRAME)
  }
  return out
}

test('R1 clip 19 is the only clip built with event 22, at phase 1170', { tag: '@nodata' }, () => {
  // anim/key-events.js — clip 19 (35 frames): 1170@f10.0 id 22
  expect(HEAVES).toEqual({ 19: [{ phase: 1170 }] })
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
  expect(only.event).toEqual({ kind: 'exerted', pig: pig.id, at: expect.objectContaining({ x: 1000, z: 2000 }) })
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
  expect([SNOUT_BONE, SNOUT_ROW]).toEqual([2, { x: 150, y: 0, z: 0 }])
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
