// THE WALK OUT OF A BUILDING OR A VEHICLE — 0x447A50 for a plan of kind 0x100
// or 0x400, once the pig is out (`ai/executor-arms.md` § 0x447A50 for kinds
// 0x100, 0x400 and 0x10000; § The arms, 0x445191..0x4451B2).
//
// It is the walk of a shot (lib/game/shotWalk.ts), and the record makes it go
// differently:
//
// - the skill is −1, so neither a lob's spot nor a medic's healing advance;
// - the advance goes to the mount left, not to the target, and within 4096
//   of it answers no point (0x447E17, 0x447E69..0x447E85), so a pig just out
//   advances nowhere;
// - the searches leave that mount unringed: it is `[ai+0x108]`, which the
//   arm wrote while the pig sat in it (0x445138..0x445145,
//   0x4452C8..0x4452D5), so it is no wall in the walk out;
// - the walk's "there" turns the pig to face the mount, not the target
//   (0x447D57..0x447D5F, 0x448860 handed the record's `+8`).
//
// It never answers −2: no point, no path and the end of the walk are all −1,
// and the arm re-thinks (0x447D48..0x447D86). On the PC every search is
// refused, so the pig re-thinks on the step it is out.
//
// Pure: the brain's world and the walk's memory in, an order or nothing out.

import type { AiWorld, MountFact, Seen } from './ai'
import type { Fallback } from './fallbackSpot'
import { NO_SKILL } from './lister'
import type { Order } from './orders'
import { shotWalk } from './shotWalk'
import type { ShotMemory } from './shotWalk'

/**
 * **0x447A50(record, the mount)**: the walk out, as an order, or null for
 * none (no point chosen, or no path to `point`: −1 at once). `target` is the
 * controller's `[ai+0x3C4]`, which the range test reads (0x447BF8);
 * `named` is the plan's mount, `[ai+0x108]`; `mount` is it as it stands, or
 * null when destroyed since the think.
 *
 * A mount destroyed since the think leaves the record a pointer to the freed
 * object (`ai/plan-mount-freed.md` § The pointer outlives the object). Only
 * the advance and the facing read it, and on the PC neither changes the
 * answer: the advance's search, and any walk after it, are refused, so the
 * pig re-thinks where it stands. The walk patch takes it the same way: no
 * point from the advance, and no facing (docs/facts/exe-fixes.md).
 */
export function leaveWalk(
  world: AiWorld,
  target: Seen,
  named: MountFact['id'],
  mount: MountFact | null,
  memory: ShotMemory
): { order: Order | null; point: { x: number; z: number } | null; fallback: Fallback } {
  return shotWalk(world, target, NO_SKILL, memory, { goal: mount, keep: { mount: named } })
}

/** 0x448860(record, the mount) once the walk is there: the bearing to the
 * mount's own place, game space (0x44886C..0x4488D6). */
export const bearingTo = (from: { x: number; z: number }, mount: { x: number; z: number }): number =>
  Math.atan2(mount.x - from.x, mount.z - from.z)
