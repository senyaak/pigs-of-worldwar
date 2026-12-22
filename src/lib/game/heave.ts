// THE HEAVE: clip event 22, the effort a pig puts into a throw, a standing jump,
// a blade, a heavy weapon drawn and three clips more.
//
// `[exe]` `weapons/fire/throw-sounds.md` § Where the throw is heard instead has
// the arm. It is key-frame event 22 of the 74-way switch, 0x473BC1..0x473C0F,
// and it asks nothing: whatever clip carried it and whatever the pig is doing,
// it does three things in this order:
//
// 1. the emitter 0x4754F0(0, 0, 5): on a cold map, for a pig not hidden, a
//    breath at the snout (lib/game/snoutBreath.ts);
// 2. `Sound::Play(61 P_EXERT, 0x28 + (rand & 0xF), 0x5A + (rand & 0x1F))` at
//    the point the emitter handed back (0x473C0A): the snout when it made the
//    puff, the pig's own position when it did not (0x47555D..0x4755C1). The
//    pitch is drawn first (0x473BEC), then the volume (0x473BF6), both off the
//    battle's one stream;
// 3. the pig's fatigue, `[pig+0x1B8]`, up by 50 (0x473C0F; lib/game/exertion.ts).
//
// Eight clips carry it (`anim/key-events.js`). Clip 7's, the doorway's, is fired
// by the doorway's own pump into `heave` below (lib/game/doorRows.ts); the other
// seven are `HEAVES`.
//
// A clip cut short before its row never fires it, as in the exe, whose pump fires
// a row only once the cursor has reached it (0x473467..0x473498).
//
// Pure, like the rest of lib/game: clips, the pose and the battle's stream in,
// events out.

import type { Anim } from './anim'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import { exert } from './exertion'
import type { Pig } from './game'
import type { Roll } from './idlePick'
import { createKeyCursor } from './keyFrames'
import type { KeyRow } from './keyFrames'
import { breatheAtSnout } from './snoutBreath'
import type { BreathParts } from './snoutBreath'

/** Where in each clip event 22 is authored, clip 7's left out (`anim/key-events.js`). */
export const HEAVES: Readonly<Record<number, readonly KeyRow[]>> = {
  // The jump's wind-up, frame 11 of 14: a jump from a stand or a step back. One
  // off the run leaves the ground with no wind-up (0x46C220..0x46C22F).
  8: [{ phase: 3212 }],
  // A heavy weapon drawn, frame 15 of 28 (`readyClip`, lib/game/weapons.ts).
  15: [{ phase: 2190 }],
  // The throw of a grenade, frame 10 of 35.
  19: [{ phase: 1170 }],
  // The blow of the trotter, the knife and the sword, frame 14 of 48.
  21: [{ phase: 1190 }],
  // Getting to its feet after a flight that bounced, on its first frame.
  40: [{ phase: 0 }],
  // Two of the winners' celebrations, frame 5 of 31 and 6 of 34.
  42: [{ phase: 660 }],
  43: [{ phase: 720 }]
}

/** What a clip's heaves are, or nothing at all. */
export const heavesOf = (clip: number | null): readonly KeyRow[] =>
  clip === null ? [] : (HEAVES[clip] ?? [])

/** The fatigue the arm adds (0x473C0F). */
export const HEAVE_EXERTION = 50

/** The grunt's volume, `0x28 + (rand & 0xF)`, and its pitch, `0x5A + (rand &
 * 0x1F)`, in percent (0x473C01, 0x473BF1). */
const VOLUME = { base: 0x28, mask: 0xf }
const PITCH = { base: 0x5a, mask: 0x1f }

/** What the arm needs of the battle. */
export interface HeaveParts extends BreathParts {
  /** A draw of the battle's stream, 0..0x7FFF (lib/game/random.ts). */
  roll: Roll
}

/** Event 22's arm, whichever pump fired it: the breath, the grunt where the
 * emitter put it, and the fatigue, in that order (0x473BC1..0x473C0F). */
export function heave(parts: HeaveParts, pig: Pig, emit: Emit): void {
  const at = breatheAtSnout(parts, pig, emit)
  const pitch = PITCH.base + (parts.roll() & PITCH.mask)
  const volume = VOLUME.base + (parts.roll() & VOLUME.mask)
  emit({ kind: 'exerted', pig: pig.id, volume, pitch, at })
  exert(pig, HEAVE_EXERTION)
}

export interface Heave {
  /** Advance every pig's cursor and do what its clip crossed. Once a frame,
   * AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts extends HeaveParts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
}

export function createHeave(parts: Parts, emit: Emit): Heave {
  const cursor = createKeyCursor(parts.anim, parts.clips, heavesOf)
  return {
    update() {
      for (const pig of parts.pigs()) cursor.crossed(pig).forEach(() => heave(parts, pig, emit))
    }
  }
}
