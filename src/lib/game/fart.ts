// THE FART: a green puff off the rump, effect 0x24, and the coin a clip flips for
// one.
//
// `[exe]` `effects/coloured-puffs.md` § Who makes them, in the disasm repo. Two
// callers make the emitter's call 0x4754F0(4, 0, 6): the madness's run, one frame
// in sixteen (0x46D4A0; lib/game/madRun.ts), and the arm of key-frame event 43
// (0x474432..0x474497, `anim/audio-events.md`), which flips a coin first and does
// nothing at all on the half where `rand & 1` is set (0x474437). The sound follows
// at the point the emitter hands back.
//
// For id 6 the emitter makes no puff while the pig hides (`[pig+0x3B2]` = 1,
// 0x4755EE..0x4755FF), and the point it hands back is then the body's own.
//
// Event 43 is authored on clips 7, 10, 15 and 81. Fired here: 7, the doorway's
// (lib/game/doorRows.ts), and 81, the disguise's (lib/game/hide.ts).
//
// Pure: the pose and the battle's stream in, events out.

import { PuffId } from './colouredPuffs'
import { RUMP, bodyPoint, emitterAt, emitterYaw } from './emitter'
import type { Emit } from './events'
import type { Pig } from './game'
import { puffDrift } from './hurtPuff'
import type { Point, Pose } from './pose'
import type { Random } from './random'
import { yawOfHeading } from './targeting'

/** The call 0x4754F0(4, 0, 6) for a pig whose heading is `h` in 4096ths of a
 * turn: the puff, unless the pig hides, and where the sound goes. */
export function fartPuff(pose: Pose, pig: Pig, h: number, emit: Emit): Point {
  if (pig.hidden) return bodyPoint(pig)
  const at = emitterAt(pose, pig, RUMP)
  emit({ kind: 'puffed', pig: pig.id, puff: PuffId.Fart, at, drift: puffDrift(emitterYaw(h, RUMP.add)) })
  return at
}

/** What event 43's arm needs of the battle. */
export interface StrainParts {
  /** Where the rump is (lib/game/pose.ts). */
  pose: Pose
  /** The battle's stream: the exe flips its coin with its one `rand`. */
  random: Random
}

/** Event 43's arm: the coin, and on its played half the puff and the fart. */
export function strain({ pose, random }: StrainParts, pig: Pig, emit: Emit): void {
  if (Math.floor(random() * 2) !== 0) return
  fartPuff(pose, pig, yawOfHeading(pig.heading), emit)
  emit({ kind: 'strained', pig: pig.id })
}
