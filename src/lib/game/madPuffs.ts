// WHAT A MAD PIG LETS OFF FROM ITS HEAD: the steam out of its ears, every frame,
// and the snort off its snout, one frame in sixteen.
//
// `[exe]` `effects/coloured-puffs.md` § When the madness makes them, in the disasm
// repo:
//
// - **the ears**, `0x4754F0(2, 2, 0)` at 0x46D466: two of effect 0x11, through the
//   emitter (lib/game/emitter.ts) and so drifting at its mirrored yaw;
// - **the snout**, effect 0x12 at 0x46D440, which the madness builds itself and
//   not through the emitter: its yaw is the pig's own heading (0x46D415), so it
//   flies straight ahead however the pig faces.
//
// Which frames, and the rest of the arm, are lib/game/madRun.ts; the puffs
// themselves are lib/game/colouredPuffs.ts.
//
// Pure: the pose in, events out.

import { PuffId } from './colouredPuffs'
import { EARS, SNOUT, emitterAt, emitterYaw } from './emitter'
import type { Emit } from './events'
import type { Pig } from './game'
import { puffDrift } from './hurtPuff'
import type { Pose } from './pose'

/** The ears' two puffs, for a pig whose heading is `h` in 4096ths of a turn. */
export function steamEars(pose: Pose, pig: Pig, h: number, emit: Emit): void {
  for (const ear of EARS) {
    emit({
      kind: 'puffed',
      pig: pig.id,
      puff: PuffId.EarSteam,
      at: emitterAt(pose, pig, ear),
      drift: puffDrift(emitterYaw(h, ear.add))
    })
  }
}

/** The snout's one, straight ahead. */
export function snortRed(pose: Pose, pig: Pig, h: number, emit: Emit): void {
  emit({ kind: 'puffed', pig: pig.id, puff: PuffId.Snort, at: emitterAt(pose, pig, SNOUT), drift: puffDrift(h) })
}
