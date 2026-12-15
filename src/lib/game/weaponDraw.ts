// THE DRAW: key-frame event 45 on a weapon's getting-it-out clip, where the
// weapon comes out of the holster with a sound.
//
// `[exe]` `anim/moment-sounds.md` § A skill chosen. A skill picked out of the
// menu goes to 0x493BB0(1) (0x49339E), which calls `Pig::ReadyWeapon(1)`
// (0x469090, at 0x493C05) only when the skill record's byte +8 is set
// (0x493BC8). ReadyWeapon puts the record's draw clip on the pig
// (0x469111, 0x46911A) — the remake's `readyClip` (lib/game/weapons.ts), which
// lib/game/battle/hands.ts plays as the weapon changes hands. Every draw clip
// carries event 45, and event 45 drawing plays 98 S_UNHOLS at volume 60, pitch
// 130 (0x474662, `anim/audio-events.md`, id 45). This announces the moment as
// `drew`; the sound is audio/battle.ts's.
//
// Pure, like the rest of lib/game: clips and the pigs in, events out.

import type { Anim } from './anim'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Emit } from './events'
import type { Pig } from './game'
import { createKeyCursor } from './keyFrames'
import type { KeyRow } from './keyFrames'
import { weaponOf } from './weapons'

/** Where each draw clip carries event 45 (`anim/key-events.js` over clips 12,
 * 13, 14, 15, 17 and 18 — the six `anim/draw-clips.py` finds the drawing
 * skills on). */
export const DRAWS: Readonly<Record<number, readonly KeyRow[]>> = {
  12: [{ phase: 2816 }],
  13: [{ phase: 819 }],
  14: [{ phase: 273 }],
  15: [{ phase: 1022 }],
  17: [{ phase: 2046 }],
  18: [{ phase: 1755 }]
}

/** What a clip's draw rows are, or nothing at all. */
export const drawsOf = (clip: number | null): readonly KeyRow[] => (clip === null ? [] : (DRAWS[clip] ?? []))

/** The skills whose record's byte +8 is clear: picking one calls no
 * `ReadyWeapon`, so nothing is drawn (`anim/draw-clips.py`, 0x493BC8). Every
 * other skill 1..66 has it set. */
export const UNDRAWN: ReadonlySet<number> = new Set([53, 55, 56, 60, 61, 63, 66])

/** Whether taking this skill in hand draws it (0x493BC8). */
export const drawsWeapon = (skill: number): boolean => !UNDRAWN.has(skill)

/** How long taking this skill in hand draws for: its draw clip's length, and
 * nothing for an empty hand or a skill that is not drawn (0x493BC8). */
export const drawSeconds = (skill: Pig['holding'], clips: readonly ClipTiming[]): number => {
  const { readyClip } = weaponOf(skill)
  if (skill === null || readyClip === 0 || !drawsWeapon(skill)) return 0
  return clipSeconds(clips[readyClip])
}

export interface WeaponDraw {
  /** Advance every pig's cursor and announce the draws its clip crossed. Once
   * a frame, AFTER the clips have been burned down (lib/game/anim.ts). */
  update(): void
}

interface Parts {
  pigs: () => Pig[]
  anim: Anim
  clips: ClipTiming[]
}

export function createWeaponDraw({ pigs, anim, clips }: Parts, emit: Emit): WeaponDraw {
  const cursor = createKeyCursor(anim, clips, drawsOf)
  return {
    update() {
      for (const pig of pigs()) {
        if (cursor.crossed(pig).length === 0) continue
        // Only the draw of the skill now in hand, and only one the record
        // lets out of the holster.
        const skill = pig.holding
        if (skill === null || !drawsWeapon(skill)) continue
        if (weaponOf(skill).readyClip !== anim.wornBy(pig).index) continue
        emit({ kind: 'drew', pig: pig.id, skill })
      }
    }
  }
}
