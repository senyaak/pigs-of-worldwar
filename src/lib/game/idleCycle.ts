// WHEN a pig standing about picks its next clip — the standing state of the
// pig's update around 0x46F332..0x46F4C7 (`anim/idle.md` in the disasm repo);
// WHICH clip is lib/game/idlePick.ts.
//
// The picker plays what it picks for ONE pass (`SetAnim(clip, 0, 1, 1)`,
// 0x4722D7), so a standing pig re-picks at the end of every pass:
//
// - wearing one of the idle clips (the set 0x471FC0 answers for), its cursor
//   runs, and the frame the pass ends the picker is asked again (0x46F4C7) —
//   the last pass, for a clip a reaction put on with a repeat count of more
//   than one (lib/game/turnReact.ts; the count drops at each wrap, 0x46F4C7).
//   The same clip again only starts it over (0x4722E3: the count bumped and
//   0x4735C0, the clip-start that also rolls the face);
// - in the box round a projectile (lib/game/cowerBox.ts), a pig wearing an
//   idle clip that is not 33 COWERING is asked at once (0x46F457..0x46F46B);
// - wearing anything else — the run it has just stopped, a get-up played out —
//   its cursor stands still and one frame in eight (`rand & 0x31 == 0`,
//   0x46F376..0x46F385) it picks "from scratch".
//
// Nothing is kept here: what a pig wears and how far into it is the clip
// state's (lib/game/anim.ts). Pure, like the rest of lib/game.

import type { Anim } from './anim'
import { clipSeconds } from './clips'
import type { ClipTiming } from './clips'
import type { Pig } from './game'
import { COWER, pickIdle } from './idlePick'
import type { IdleFacts, Roll } from './idlePick'

/** The clips the standing state counts as idle ones (0x471FC0): the stands,
 * the cower and the sneeze, the cold and hot stands, the rest of the reaction
 * picker's clips, and the swim. */
export const IDLE_CLIPS: ReadonlySet<number> = new Set([
  5, 6, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55,
  56, 75, 76, 80
])

/** The mask of the from-scratch roll: three bits, so one frame in eight
 * (0x46F37B). */
export const FROM_SCRATCH_MASK = 0x31

export interface IdleCycleWorld {
  anim: Anim
  clips: ClipTiming[]
  roll: Roll
  /** The bush's sneeze, one pick in 32 of a hidden pig (0x47204D). */
  sneezed: (pig: Pig) => void
}

/** The picker asked now and its pick put on: the same clip again starts it
 * over (0x4722E3), another one replaces it (0x4722D7). */
export function pickNow(world: IdleCycleWorld, pig: Pig, facts: IdleFacts): void {
  const { anim } = world
  const picked = pickIdle(facts, world.roll)
  if (picked.sneeze) world.sneezed(pig)
  if (picked.clip === anim.wornBy(pig).index) anim.replay(pig, picked.clip)
  else anim.setClip(pig, picked.clip)
}

/** One frame of a pig standing about. */
export function standAbout(world: IdleCycleWorld, pig: Pig, facts: IdleFacts): void {
  const { anim } = world
  const worn = anim.wornBy(pig)
  const pick = (): void => pickNow(world, pig, facts)
  if (worn.index !== null && IDLE_CLIPS.has(worn.index)) {
    if (facts.boxed && worn.index !== COWER) pick()
    else if (worn.elapsed >= worn.passes * clipSeconds(world.clips[worn.index])) pick()
    return
  }
  anim.hold(pig)
  if ((world.roll() & FROM_SCRATCH_MASK) === 0) pick()
}
