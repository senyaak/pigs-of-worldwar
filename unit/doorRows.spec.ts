// PHASE 002 (domain) — THE DOORWAY'S OWN NOISES: clip 7's key-frame rows, the
// snort, the effort, the coin-flip fart and the landing's scuff of a pig going
// into a building or a vehicle, or coming out. Pure, no Electron.
//
// The read is `anim/moment-sounds.md` § Going in and coming out
// (senyaak/pigs-disasm#17): the door arms play nothing of their own; clip 7's
// rows do, at phases 300 (event 16), 975 (22), 1800 (43), 1950 (68, the glide's
// marker) and 3300 (3, the scuff), frames 4, 13, 24, 26 and 44 of its 54
// (`anim/key-events.js 7`). Coming out, the arm writes the cursor to 1950
// (0x46A1F9) and the pump fires one row a frame (0x473467..0x473498).

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import type { Anim } from '../src/lib/game/anim'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import { ClipNoise } from '../src/lib/game/clipNoises'
import { CLIP_FPS } from '../src/lib/game/clips'
import { DOOR_ROWS, DoorEvent, createDoorRows } from '../src/lib/game/doorRows'
import { DOOR_FROM } from '../src/lib/game/doorway'
import type { BattleEvent } from '../src/lib/game/events'
import { footfallsOf } from '../src/lib/game/footsteps'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { HEAVE_EXERTION } from '../src/lib/game/heave'
import { createKeyCursor } from '../src/lib/game/keyFrames'
import type { Pose } from '../src/lib/game/pose'

/** Clip 7 is 54 frames long (`anim/key-events.js 7`); the rest are filler. */
const CLIPS = Array.from({ length: 20 }, (_, i) => ({ frameCount: i === INOUT_CLIP ? 54 : 20 }))
const FRAME = 1 / CLIP_FPS

/** A posed body whose snout is 150 along x from the pig and 300 up. */
const POSE: Pose = {
  boneToWorld: (pig, _bone, offset) => ({ x: pig.position.x + offset.x, y: pig.position.y - 300, z: pig.position.z })
}

const onePig = (): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x: 1000, z: 2000, heading: 0, pigClass: 0 }]
  })
  return game.players[0].pigs[0]
}

type Heard = [number, BattleEvent['kind'] | 'scuff']

/**
 * Put clip 7 on from `fromPhase` and run 60 frames the way the engine does —
 * the clips burned down first, then the pumps (lib/game/engine.ts) — and say on
 * which frame each event came, frame 1 being the first frame the clip runs.
 * The scuff is the footsteps' own row (lib/game/footsteps.ts, `FOOTFALLS[7]`).
 * `coin` is what the stream hands the fart's flip: 0 comes up, 0.5 does not
 * (exe: 0x474437, `rand & 1` set leaves the arm).
 */
const run = (pig: Pig, fromPhase: number, cold = false, coin = 0): Heard[] => {
  const anim: Anim = createAnim(CLIPS)
  anim.playOnce(pig, INOUT_CLIP, fromPhase)
  const out: Heard[] = []
  let frame = 0
  const rows = createDoorRows({ pigs: () => [pig], anim, clips: CLIPS, pose: POSE, cold, random: () => coin }, (event) =>
    out.push([frame, event.kind])
  )
  const steps = createKeyCursor(anim, CLIPS, footfallsOf)
  for (frame = 1; frame <= 60; frame++) {
    anim.update(FRAME)
    rows.update()
    for (const fall of steps.crossed(pig)) {
      // exe: anim/moment-sounds.md — event 3 is `Pig::Footstep(foot 0, 45)`, the loud arm,
      // its fourth argument 0, sand under it (0x473789, anim/audio-events.md)
      expect(fall).toEqual({ phase: 3300, foot: 0, soft: false, bare: false })
      out.push([frame, 'scuff'])
    }
  }
  return out
}

test('clip 7 carries events 16, 22, 43 and 68 before its scuff, at 300, 975, 1800 and 1950', { tag: '@nodata' }, () => {
  // exe: anim/key-events.js 7 — 300 id 16 | 975 id 22 | 1800 id 43 | 1950 id 68 | 3300 id 3+69 FOOT0/v45
  expect(DOOR_ROWS).toEqual([
    { phase: 300, event: DoorEvent.Snort },
    { phase: 975, event: DoorEvent.Heave },
    { phase: 1800, event: DoorEvent.Fart },
    { phase: 1950, event: DoorEvent.Leap }
  ])
  expect(DOOR_FROM).toBe(1950)
  expect(footfallsOf(INOUT_CLIP)).toEqual([{ phase: 3300, foot: 0, soft: false, bare: false }])
})

test('R1 going in: the snort at frame 4, the effort at 13, the coin flip at 24, the scuff at 44', { tag: '@nodata' }, () => {
  const pig = onePig()
  // exe: anim/moment-sounds.md § Going in and coming out — frames 4, 13, 24 and 44 of 54:
  // event 16 P_SNORT2 (0x473999), event 22 P_EXERT (0x473C0A), event 43 the fart's
  // coin (0x474432), event 3 the footstep; event 68 at frame 26 plays nothing.
  expect(run(pig, 0)).toEqual([
    [4, 'clipNoise'],
    [13, 'exerted'],
    [24, 'puffed'],
    [24, 'strained'],
    [44, 'scuff']
  ])
  // exe: 0x473C0F — event 22's arm adds 50 to the fatigue, here as on the throw
  expect(HEAVE_EXERTION).toBe(50)
  expect(pig.exertion).toBe(50)
})

test('#682 R3 the coin that does not come up leaves frame 24 with no fart and no puff', { tag: '@nodata' }, () => {
  // exe: effects/coloured-puffs.md § Who makes them, 0x474432..0x474439 — the arm
  // is left before the emitter and the sound on the half where `rand & 1` is set
  expect(run(onePig(), 0, false, 0.5)).toEqual([
    [4, 'clipNoise'],
    [13, 'exerted'],
    [44, 'scuff']
  ])
})

test('R2 coming out: the snort, the effort and the coin flip on the first three frames', { tag: '@nodata' }, () => {
  // exe: 0x46A1F9 — the OUT arm writes the cursor to 1950; 0x473467..0x473498 —
  // the pump fires one row a frame, so rows 0, 1 and 2 come on frames 1, 2, 3.
  // The scuff waits for phase 3300: (3300 − 1950) / (4096 / 54) is 17.8 frames.
  expect(run(onePig(), DOOR_FROM)).toEqual([
    [1, 'clipNoise'],
    [2, 'exerted'],
    [3, 'puffed'],
    [3, 'strained'],
    [18, 'scuff']
  ])
})

test('R1 on a cold map the snort and the effort each breathe at the snout first', { tag: '@nodata' }, () => {
  // exe: 0x4739AB and 0x473BD3 — both arms call the emitter 0x4754F0(0, 0, 5)
  // before their sound, which on a `[game+0x328]` map puffs effect 0x10 at the snout
  expect(run(onePig(), 0, true)).toEqual([
    [4, 'breathed'],
    [4, 'clipNoise'],
    [13, 'breathed'],
    [13, 'exerted'],
    [24, 'puffed'],
    [24, 'strained'],
    [44, 'scuff']
  ])
})

test('R1 the snort plays at the body on a warm map and at the snout on a cold one', { tag: '@nodata' }, () => {
  const at = (cold: boolean): BattleEvent | undefined => {
    const pig = onePig()
    const anim = createAnim(CLIPS)
    anim.playOnce(pig, INOUT_CLIP, DOOR_FROM)
    const out: BattleEvent[] = []
    const rows = createDoorRows({ pigs: () => [pig], anim, clips: CLIPS, pose: POSE, cold, random: () => 0 }, (event) =>
      out.push(event)
    )
    anim.update(FRAME)
    rows.update()
    return out.find((event) => event.kind === 'clipNoise')
  }
  // exe: 0x47555D..0x4755C1 — the emitter's point is the body's position until it puffs
  expect(at(false)).toMatchObject({ noise: ClipNoise.Snort2, pig: 0, at: { x: 1000, z: 2000 } })
  // exe: 0x47561F — past the cold gate it is bone 2 + (150, 0, 0), the snout
  expect(at(true)).toMatchObject({ noise: ClipNoise.Snort2, pig: 0, at: { x: 1150, z: 2000 } })
})
