// THE COMPUTER'S WALK FOR A BLOW — kind 2's arm 0x444CF0, read whole
// (`ai/executor-arms.md` § The arms, 0x444CF0..0x444FD0).
//
// The arm measures the target flat, its x and z as whole units: 300 or more
// off (the squared distance 0x15F90) the pig walks to the target with radius
// 200, the target its walk's `keep` (0x444D10); nearer it only turns to face
// it (0x448860), and facing counts as there. There, a target more than 300
// apart in height gives the plan up for the next (−2, 0x444F65..0x444F73);
// otherwise the skill is taken in hand if it is not, and the blow struck
// (0x444F82..0x444FB8). The order of those steps is the brain's
// (lib/game/grunt.ts); this is the arm's arithmetic.
//
// Bit 1 of the record's flags, a goal 768 aside (0x444D70..0x444E0F), is
// never set: no writer stores a value with it (`ai/executor-arms.md` § What
// was searched).
//
// Pure: positions in, answers out.

import type { AiWorld, FieldPig, Seen } from './ai'
import { exeBodyY } from './aiGround'
import type { Order } from './orders'
import { walkOrder } from './walkOrder'
import { pigKeep } from './pathSearch'

/** At this squared flat distance or more the blow walks first
 * (`cmp ebp, 0x15F90; jl`, 0x444EB7): 300 units. */
export const BLOW_WALK_FROM = 0x15f90

/** The walk's radius for a blow (0xC8, 0x444ED5). */
export const BLOW_RADIUS = 0xc8

/** More than this apart in height and the blow is given up for the next plan
 * (`cmp eax, 0x12C; jle`, 0x444F6C), in the exe's own vertical units. */
export const BLOW_HEIGHT = 0x12c

/** What the arm asks of a pig for its height. */
interface Stands extends Pick<FieldPig, 'x' | 'y' | 'z'> {
  inside: Pick<NonNullable<FieldPig['inside']>, 'mount'> | null
}

/** A float coordinate as the arm holds it: 0x4AE390, then a signed word. */
const whole = (value: number): number => Math.trunc(value)

/** **Whether the blow walks first**: the flat squared distance, whole units,
 * at 0x15F90 or more (0x444E12..0x444EBD). */
export function blowWalks(me: { x: number; z: number }, target: { x: number; z: number }): boolean {
  const dx = whole(me.x) - whole(target.x)
  const dz = whole(me.z) - whole(target.z)
  return dx * dx + dz * dz >= BLOW_WALK_FROM
}

/**
 * A pig's height as the arm reads it, its BODY's (`[[pig+0x18]+8]`, 0x444F13,
 * 0x444F2C): on foot 160 over its soles (`exeBodyY`), and inside the mount's
 * own, which the seat writes on it (0x49A64D).
 */
function bodyHeight(pig: Stands, mounts: AiWorld['mounts']): number {
  const { inside } = pig
  const seat =
    inside === null
      ? undefined
      : mounts.find((one) => one.mount === inside.mount && one.x === pig.x && one.z === pig.z)
  return seat === undefined ? exeBodyY(pig.y) : whole(-seat.y)
}

/** **Whether the target is too far above or below** to strike: the two
 * bodies' heights, each made whole, more than 300 apart (0x444F10..0x444F71). */
export function blowTooHigh(me: Stands, target: Stands, mounts: AiWorld['mounts']): boolean {
  return Math.abs(bodyHeight(target, mounts) - bodyHeight(me, mounts)) > BLOW_HEIGHT
}

/**
 * **The walk for a blow, as an order**: to the target's own x and z
 * (0x444EBF..0x444EDD), radius 200, the target left unringed. Null when the
 * search finds no path: −2, the plan given up for the next.
 */
export function blowWalk(world: AiWorld, target: Seen): Order | null {
  return walkOrder(world, { x: whole(target.x), z: whole(target.z) }, BLOW_RADIUS, pigKeep(target), null)
}
