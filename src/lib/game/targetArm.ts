// THE TARGET ONCE MORE — kind 0x10000: its flat price and the walk of its arm
// 0x4448A0, read whole (`ai/scorer-arms.md` § Kinds 0x10000 and 0x20000;
// `ai/executor-arms.md` § The arms, kind 0x10000, 0x4448A0..0x44491A).
//
// What the player sees: a computer pig whose list of plans runs out for the
// first time in a turn, standing on foot, walks toward its target and then
// thinks again on it with its shots, blows and special kit. On the PC every
// walk is refused (`ai/walk/refusal.md`), so it thinks again where it stands.
//
// The record is the lister's `{0x10000, pig, the target, −1}`
// (0x441AB3..0x441AD9; lib/game/lister.ts), listed only by the turn's
// re-think the first time the list runs out (0x441798) and by the executor's
// re-plan on a plan of this kind (0x44422E..0x444237).
//
// The arm, one step:
//
// 1. the record's pig in a building: the give-up 0x449FC0(0)
//    (0x4448A8..0x4448BF), the turn's own give-up for a pig in a building
//    (`ai/kind-10000-inside.md`);
// 2. otherwise the walk of a shot, 0x447A50(record, 0) (0x4448C2..0x4448D1;
//    `ai/executor-arms.md` § 0x447A50 for kinds 0x100, 0x400 and 0x10000): the
//    skill −1, so no lob's spot and no healing advance; the advance goes to the
//    record's `+8`, the target itself; the walk that gets there turns the pig
//    to face the target (0x447D57..0x447D5F, 0x448860 handed 0);
// 3. its −1 — there, no point, or no path — re-thinks: with 0x80 when
//    `[ai+0x4F8]` is set (0x4448DB..0x4448F7), which the brain does not keep
//    yet (#681; never set on the PC), otherwise `[ai+0x47C]` = 0, so a shot
//    may walk again, and a re-think with `AGAIN_MASK` (0x444901..0x444913);
// 4. any other answer of the walk is handed back: 0 while it walks. The arm
//    never answers −2.
//
// Pure: the brain's world and the walk's memory in, an order or nothing out.
// Carrying it out is the brain's (lib/game/grunt.ts).

import type { AiWorld, Seen } from './ai'
import type { Fallback } from './fallbackSpot'
import { NO_SKILL } from './lister'
import type { Order } from './orders'
import { shotWalk } from './shotWalk'
import type { ShotMemory } from './shotWalk'

/** The scorer's price of a kind-0x10000 record: a flat 10000, whatever the
 * record (0x443E1C..0x443E21 → 0x443F5F). Kept while the list has room. */
export const TARGET_PRICE = 10000

/** The arm's re-think after its walk: kinds 1, 2 and 0x2000, the shots, the
 * blows and the special kit (0x444901..0x444913). */
export const AGAIN_MASK = 0x2003

/**
 * **0x447A50(record, 0)** for a kind-0x10000 plan: the walk toward
 * `target`, the controller's `[ai+0x3C4]` and the record's `+8` alike, as an
 * order, or null for none (no point chosen, or no path to `point`: −1 at
 * once).
 */
export function targetWalk(
  world: AiWorld,
  target: Seen,
  memory: ShotMemory
): { order: Order | null; point: { x: number; z: number } | null; fallback: Fallback } {
  return shotWalk(world, target, NO_SKILL, memory)
}
