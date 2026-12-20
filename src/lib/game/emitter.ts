// THE PUFF EMITTER 0x4754F0: where on a pig it lets a puff go, and which way the
// puff sets off.
//
// `[exe]` `effects/coloured-puffs.md` § The point and the direction, in the
// disasm repo. Its first argument picks a point or two on the pig, each a bone, a
// row of the bone-point table 0x4D0EE0 in that bone's own space, and an angle of
// its own (the table 0x47591C); the puff is built there with no pitch and a yaw
// off the pig's heading. What it lets go is the caller's: a grey breath
// (lib/game/snoutBreath.ts), a mad pig's steam (lib/game/madPuffs.ts) or a fart
// (lib/game/fart.ts).
//
// **Every puff drifts mirrored**, a defect of the exe built as the exe has it
// (docs/facts/exe-fixes.md): the emitter keeps `0x1000 − h` of the pig's heading
// `h` (0x47552B..0x475535) where a direction that turned with the pig would be
// `h`. The two agree only for a pig facing along the map's x.
//
// Pure, like the rest of lib/game. Game space (Y-down), which is the space the
// rows are written in too.

import { originY } from './body'
import type { Pig } from './game'
import type { Point, Pose } from './pose'
import { ANGLE_UNITS } from './targeting'

/** One point of the emitter's table. */
export interface EmitterPoint {
  bone: number
  /** The row of 0x4D0EE0, in the bone's own space: +x ahead, +y down. */
  row: Point
  /** What the arm adds to the yaw, in 4096ths of a turn. */
  add: number
}

/** First argument 0: the snout, bone 2 (the head) and row 7 (0x47561F). */
export const SNOUT: EmitterPoint = { bone: 2, row: { x: 150, y: 0, z: 0 }, add: 0 }

/** First argument 2: the ears, the head and rows 0xA and 0xB (0x475644). */
export const EARS: readonly EmitterPoint[] = [
  { bone: 2, row: { x: 60, y: -90, z: 70 }, add: 0xc00 },
  { bone: 2, row: { x: 60, y: -90, z: -70 }, add: 0x400 }
]

/** First argument 3: the two hands, bone 5 and row 2, bone 8 and row 3, (0, 0,
 * 100) and (0, 0, −100) (0x475669; the rows at 0x4D0EF0, 0x4D0EF8), each with
 * no add: the arm leaves both adds at the zero 0x47560E..0x475612 wrote
 * (`anim/clip-event-sounds.md` § How an arm places its sound). */
export const HANDS: readonly EmitterPoint[] = [
  { bone: 5, row: { x: 0, y: 0, z: 100 }, add: 0 },
  { bone: 8, row: { x: 0, y: 0, z: -100 }, add: 0 }
]

/** First argument 4: the rump, bone 0 (the hip) and row 0xC (0x475682). */
export const RUMP: EmitterPoint = { bone: 0, row: { x: -60, y: 60, z: 0 }, add: 0x800 }

/**
 * The yaw the emitter builds its puff at, 0..4095, for a pig whose heading is
 * `h` in the same units (vtable +0x44, `[pig+0x174]`; lib/game/targeting.ts,
 * `yawOfHeading`): `0x1000 − h`, plus the point's own add, kept to a turn
 * (0x47552B..0x475535, 0x4757CC..0x4757EF). The defect is the `0x1000 − h`.
 */
export const emitterYaw = (h: number, add: number): number => (ANGLE_UNITS - h + add) & (ANGLE_UNITS - 1)

/** Where one of the points is as the pig is posed now; a pig with no posed body
 * to ask answers with its own position. */
export const emitterAt = (pose: Pose, pig: Pig, { bone, row }: EmitterPoint): Point =>
  pose.boneToWorld(pig, bone, row) ?? { ...pig.position }

/** The body's own point, which the emitter hands back when it lets nothing go
 * (0x47555D..0x4755C1). */
export const bodyPoint = (pig: Pig): Point => ({
  x: pig.position.x,
  y: originY(pig.position.y, pig.body),
  z: pig.position.z
})
