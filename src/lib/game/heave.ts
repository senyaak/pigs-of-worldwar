// THE HEAVE: clip event 22, the effort a pig puts into a throw.
//
// `[exe]` `weapons/fire/throw-sounds.md` § Where the throw is heard instead. A
// thrown grenade makes no report of its own: its fire arm 0x47B1CA plays
// nothing on any path. What the player hears is the pig — its attack line at
// the press (lib/game/pressVoice.ts), and in clip 19 "Using Grenade", which
// all nine hand-thrown skills (19..22, 24..27, 33) play, a grunt at frame 10
// and four footsteps after it (lib/game/footsteps.ts, `FOOTFALLS[19]`).
//
// The grunt is key-frame event 22, at phase 1170 of clip 19
// (`anim/key-events.js`), and its arm of the 74-way switch, 0x473BC1..0x473C0F,
// does three things in this order:
//
// 1. the emitter 0x4754F0(0, 0, 5). Its third argument, 5, is effect 0x10
//    (table 0x475930), and for 5 alone it first asks the battle's
//    `[game+0x328]` — set on the cold, night, ominous and sunrise maps
//    (lib/game/sky.ts, `idleColdFor`) — and then whether the pig hides
//    (`[pig+0x3B2]`), and makes nothing unless the map is one of those and the
//    pig is not hidden (0x4755C9..0x4755E8). Past both, it builds effect 0x10
//    at bone 2, the head, plus row 7 of 0x4D0EE0, (150, 0, 0) — the snout —
//    (0x47561F, 0x475771..0x4757AA) with a yaw and no pitch (0x4757CC..0x475809);
// 2. `Sound::Play(61 P_EXERT, 0x28 + (rand & 0xF), 0x5A + (rand & 0x1F))` at
//    the point the emitter handed back (0x473C0A): the snout when it made the
//    puff, the pig's own position when it did not (0x47555D..0x4755C1);
// 3. the pig's fatigue, `[pig+0x1B8]`, up by 50 (0x473C0F; lib/game/exertion.ts).
//
// **The breath drifts mirrored**, a defect of the exe built as the exe has it
// (docs/facts/exe-fixes.md): the emitter keeps `0x1000 − h` of the pig's
// heading `h` (0x47552B..0x475535) where a direction that turned with the pig
// would be `h` (`effects/coloured-puffs.md` § The point and the direction).
//
// Event 22 is authored on seven other clips too (7, 8, 15, 21, 40, 42, 43,
// `anim/key-events.js`); they are not built here.
//
// Pure, like the rest of lib/game: clips and the pose in, events out.

import type { Anim } from './anim'
import { originY } from './body'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import { exert } from './exertion'
import type { Pig } from './game'
import { puffDrift } from './hurtPuff'
import { createKeyCursor } from './keyFrames'
import type { KeyRow } from './keyFrames'
import type { Point, Pose } from './pose'
import { ANGLE_UNITS, yawOfHeading } from './targeting'

/** Where in each clip event 22 is authored — clip 19's one row, frame 10 of 35
 * (`anim/key-events.js`; `weapons/fire/throw-sounds.md`, the clip's table). */
export const HEAVES: Readonly<Record<number, readonly KeyRow[]>> = {
  19: [{ phase: 1170 }]
}

/** What a clip's heaves are, or nothing at all. */
export const heavesOf = (clip: number | null): readonly KeyRow[] =>
  clip === null ? [] : (HEAVES[clip] ?? [])

/** The fatigue the arm adds (0x473C0F). */
export const HEAVE_EXERTION = 50

/** The snout: bone 2, the head, and row 7 of the bone-point table 0x4D0EE0
 * (0x47561F, `effects/coloured-puffs.md` § The point and the direction). */
export const SNOUT_BONE = 2
export const SNOUT_ROW: Point = { x: 150, y: 0, z: 0 }

/**
 * The yaw the emitter builds its puff at, 0..4095, for a pig whose heading is
 * `h` in the same units (vtable +0x44, `[pig+0x174]`): `0x1000 − h`, plus the
 * arm's own add — 0 for the snout — kept to a turn (0x47552B..0x475535,
 * 0x4757CC..0x4757EF). The defect is the `0x1000 − h`.
 */
export const emitterYaw = (h: number, add: number): number => (ANGLE_UNITS - h + add) & (ANGLE_UNITS - 1)

/** Where the snout is as the pig is posed now; a pig with no posed body to ask
 * answers with its own position. */
export const snoutAt = (pose: Pose, pig: Pig): Point =>
  pose.boneToWorld(pig, SNOUT_BONE, SNOUT_ROW) ?? { ...pig.position }

export interface Heave {
  /** Advance every pig's cursor and do what its clip crossed. Once a frame,
   * AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
  /** Where the head is (lib/game/pose.ts). */
  pose: Pose
  /** `[game+0x328]`: the map is a cold, night, ominous or sunrise one
   * (lib/game/sky.ts, `idleColdFor`). */
  cold: boolean
}

export function createHeave({ pigs, anim, clips, pose, cold }: Parts, emit: Emit): Heave {
  const cursor = createKeyCursor(anim, clips, heavesOf)

  const heave = (pig: Pig): void => {
    let at: Point = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
    if (cold && !pig.hidden) {
      at = snoutAt(pose, pig)
      emit({ kind: 'breathed', pig: pig.id, at, drift: puffDrift(emitterYaw(yawOfHeading(pig.heading), 0)) })
    }
    emit({ kind: 'exerted', pig: pig.id, at })
    exert(pig, HEAVE_EXERTION)
  }

  return {
    update() {
      for (const pig of pigs()) cursor.crossed(pig).forEach(() => heave(pig))
    }
  }
}
