// THE SNOUT'S BREATH: the emitter `0x4754F0(0, 0, 5)`, which a clip event's arm
// calls to find where its sound plays and, on a cold map, to breathe a puff
// there.
//
// `[exe]` `effects/coloured-puffs.md` § The point and the direction,
// `anim/clip-event-sounds.md` § How an arm places its sound. The emitter writes
// the body's position into the point it hands back first (0x47555D..0x4755C1).
// Its third argument, 5, is effect 0x10 (table 0x475930), and for 5 alone it
// first asks the battle's `[game+0x328]` — set on the cold, night, ominous and
// sunrise maps (lib/game/sky.ts, `idleColdFor`) — and then whether the pig hides
// (`[pig+0x3B2]`), and makes nothing unless the map is one of those and the pig
// is not hidden (0x4755C9..0x4755E8): the point stays the body's. Past both, it
// builds effect 0x10 at bone 2, the head, plus row 7 of 0x4D0EE0, (150, 0, 0) —
// the snout — (0x47561F, 0x475771..0x4757AA) with a yaw and no pitch
// (0x4757CC..0x475809), and the point handed back is the snout.
//
// **The breath drifts mirrored**, a defect of the exe built as the exe has it
// (docs/facts/exe-fixes.md): the emitter keeps `0x1000 − h` of the pig's
// heading `h` (0x47552B..0x475535) where a direction that turned with the pig
// would be `h` (`effects/coloured-puffs.md` § The point and the direction).
//
// Arms that call it this way: event 22, the heave (lib/game/heave.ts), and
// event 16, the doorway's snort (lib/game/doorRows.ts).
//
// Pure, like the rest of lib/game: the pose in, events out.

import { originY } from './body'
import type { Emit } from './events'
import type { Pig } from './game'
import { puffDrift } from './hurtPuff'
import type { Point, Pose } from './pose'
import { ANGLE_UNITS, yawOfHeading } from './targeting'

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

/** What the emitter needs of the battle. */
export interface BreathParts {
  /** Where the head is (lib/game/pose.ts). */
  pose: Pose
  /** `[game+0x328]`: the map is a cold, night, ominous or sunrise one
   * (lib/game/sky.ts, `idleColdFor`). */
  cold: boolean
}

/**
 * The emitter `0x4754F0(0, 0, 5)`: on a cold map, for a pig not hidden, a puff
 * breathed at the snout; and the point the arm's sound plays at — the snout when
 * it breathed, the body's own position when it did not.
 */
export function breatheAtSnout({ pose, cold }: BreathParts, pig: Pig, emit: Emit): Point {
  if (!cold || pig.hidden) return { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z }
  const at = snoutAt(pose, pig)
  emit({ kind: 'breathed', pig: pig.id, at, drift: puffDrift(emitterYaw(yawOfHeading(pig.heading), 0)) })
  return at
}
