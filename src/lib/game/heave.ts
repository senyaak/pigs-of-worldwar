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
// 1. the emitter 0x4754F0(0, 0, 5): on a cold map, for a pig not hidden, a
//    breath at the snout (lib/game/snoutBreath.ts);
// 2. `Sound::Play(61 P_EXERT, 0x28 + (rand & 0xF), 0x5A + (rand & 0x1F))` at
//    the point the emitter handed back (0x473C0A): the snout when it made the
//    puff, the pig's own position when it did not (0x47555D..0x4755C1);
// 3. the pig's fatigue, `[pig+0x1B8]`, up by 50 (0x473C0F; lib/game/exertion.ts).
//
// Event 22 is authored on seven other clips too (7, 8, 15, 21, 40, 42, 43,
// `anim/key-events.js`). Clip 7's, the doorway's, is fired by the doorway's own
// pump into `heave` below (lib/game/doorRows.ts); the rest are not built.
//
// Pure, like the rest of lib/game: clips and the pose in, events out.

import type { Anim } from './anim'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import { exert } from './exertion'
import type { Pig } from './game'
import { createKeyCursor } from './keyFrames'
import type { KeyRow } from './keyFrames'
import { breatheAtSnout } from './snoutBreath'
import type { BreathParts } from './snoutBreath'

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

/** Event 22's arm, whichever pump fired it: the breath, the grunt where the
 * emitter put it, and the fatigue, in that order (0x473BC1..0x473C0F). */
export function heave(parts: BreathParts, pig: Pig, emit: Emit): void {
  const at = breatheAtSnout(parts, pig, emit)
  emit({ kind: 'exerted', pig: pig.id, at })
  exert(pig, HEAVE_EXERTION)
}

export interface Heave {
  /** Advance every pig's cursor and do what its clip crossed. Once a frame,
   * AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts extends BreathParts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
}

export function createHeave({ pigs, anim, clips, pose, cold }: Parts, emit: Emit): Heave {
  const cursor = createKeyCursor(anim, clips, heavesOf)
  return {
    update() {
      for (const pig of pigs()) cursor.crossed(pig).forEach(() => heave({ pose, cold }, pig, emit))
    }
  }
}
