// THE PANT: clip event 25, a winded pig catching its breath.
//
// `[exe]` `anim/audio-events.md`, the key-frame event switch 0x4736A0 (`cmp
// eax, 0x49` at 0x473733, table 0x474EE0): event 25's arm, 0x473CE1..0x473D47,
// reads the pig's fatigue `[pig+0x1B8]` (lib/game/exertion.ts) and
//
// - at 201 or less does nothing at all (`jle` to the epilogue, 0x473CED);
// - over it plays 48 `P_BREAT2` at a volume of half the fatigue over 200,
//   capped at 40 (0x473CF3..0x473D05), and a pitch of `0x61 + (rand & 7)`,
//   97..104 (0x473D1E..0x473D2B), at the body's own position, the words the
//   switch's head wrote (0x473D0A; `anim/clip-event-sounds.md` § How an arm
//   places its sound).
//
// The random term is the battle's own stream, drawn only past the gate, as the
// exe calls its LCG 0x4AE3E0 only there.
//
// The event is authored on five clips (`anim/clip-event-sounds.js 25`, which
// counts the rows the way the exe does): the run cycle 0, the blade's draw 18,
// STANDING 1 27, FLASH-HEART 30, and the disguise's gesture 81. Each carries it
// once, so a clip played from its start crosses it once a lap.
//
// Pure, like the rest of lib/game: clips and the battle's stream in, events out.

import type { Anim } from './anim'
import { originY } from './body'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import type { Pig } from './game'
import { createKeyCursor } from './keyFrames'
import type { KeyRow } from './keyFrames'

/** Where in each clip event 25 is authored, in the exe's 0..4095 phase
 * (`anim/clip-event-sounds.js 25`, `anim/key-events.js`). */
export const PANTS: Readonly<Record<number, readonly KeyRow[]>> = {
  0: [{ phase: 1200 }],
  18: [{ phase: 2730 }],
  27: [{ phase: 1356 }],
  30: [{ phase: 295 }],
  81: [{ phase: 1078 }]
}

/** What a clip's pants are, or nothing at all. */
export const pantsOf = (clip: number | null): readonly KeyRow[] => (clip === null ? [] : (PANTS[clip] ?? []))

/** The gate: the arm plays nothing at this fatigue or under (0x473CE7). */
export const PANT_ABOVE = 201

/** The volume is the fatigue over this, halved (0x473CF3, `lea eax, [esi − 0xC8]`)… */
const PANT_BASE = 200
/** …and held to this (0x473CFE). */
export const PANT_LOUDEST = 40

/** The pitch is this plus `rand & 7` (0x473D29..0x473D2B). */
export const PANT_PITCH = 0x61
export const PANT_PITCH_MASK = 7

/** The volume a pig this winded pants at, or null for none: the arm's gate
 * and its halving, a signed divide that truncates (0x473CF9..0x473CFC). */
export function pantVolume(exertion: number): number | null {
  if (exertion <= PANT_ABOVE) return null
  return Math.min(Math.trunc((exertion - PANT_BASE) / 2), PANT_LOUDEST)
}

/** Event 25's arm, whichever clip carried it: the gate, then the sound with
 * its rolled pitch at the body (0x473CE1..0x473D31). `roll` is a draw of the
 * battle's stream, 0..0x7FFF. */
export function pant(pig: Pig, roll: () => number, emit: Emit): void {
  const volume = pantVolume(pig.exertion)
  if (volume === null) return
  const pitch = PANT_PITCH + (roll() & PANT_PITCH_MASK)
  const at = { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
  emit({ kind: 'panted', pig: pig.id, volume, pitch, at })
}

export interface Panting {
  /** Advance every pig's cursor and pant where its clip crossed event 25. Once
   * a frame, AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
  /** A draw of the battle's stream, 0..0x7FFF (lib/game/random.ts). */
  roll: () => number
}

export function createPanting({ pigs, anim, clips, roll }: Parts, emit: Emit): Panting {
  const cursor = createKeyCursor(anim, clips, pantsOf)
  return {
    update() {
      for (const pig of pigs()) cursor.crossed(pig).forEach(() => pant(pig, roll, emit))
    }
  }
}
