// WHAT THE SHOT'S WALK REMEMBERS — the controller's and the pigs' fields the
// order of its choosers reads (`ai/walk-state.md`), kept by the brain from one
// decision, one turn and one battle to the next.
//
// - `[ai+0x116]`, the bearing the side last aimed on: one per side, the whole
//   battle; before the side's first aim a word the exe never wrote, which
//   the walk's patch reads as the bearing to the target
//   (lib/game/walkPatch.ts).
// - `[pig+0x80]`, the pig this one last dealt with: one per pig, the whole
//   battle; no one until it has dealt with someone (`dealtBy`).
// - `[pig+0x1F4]`, `[pig+0x1F8]` as the fallback spot's take leaves them
//   (0x44851C..0x448525): the engine keeps what `Map::Load` and
//   `Game::NextTurn` write (lib/game/game.ts), and the brain the take.
// - `[ai+0x4FC]`, the turn's re-think count, and the place it last started
//   from (`[ai+0x46C..0x470]`).
// - `[ai+0x3C8]`, the pig a laid charge set aside: one per side, from the
//   charge arm's write (0x446297, lib/game/chargeArm.ts) to the reset of the
//   side's next fresh think, which builds its enemy list with it and only then
//   clears it (0x4444BA, 0x444582) — so across a handover.
//
// Pure functions over plain state; the brain holds the state
// (lib/game/grunt.ts).

import type { Fallback } from './fallbackSpot'
import type { FieldPig } from './ai'
import { toExeY } from './terrain'

/** The battle-long half: what survives every handover. */
export interface WalkMemory {
  /** `[ai+0x116]` per side, the battle's player index, once it has aimed. */
  aimed: Map<FieldPig['side'], number>
  /** `[pig+0x80]` per pig; absent is no one. */
  dealt: Map<FieldPig['id'], FieldPig['id'] | null>
  /** The pigs whose fallback spot the chooser took, each with the count of
   * turns it had ended when it last did (`Fallback['ended']` as the engine
   * keeps it). */
  taken: Map<FieldPig['id'], number>
  /** `[ai+0x3C8]` per side; absent is none. */
  aside: Map<FieldPig['side'], FieldPig['id']>
}

export const createWalkMemory = (): WalkMemory => ({ aimed: new Map(), dealt: new Map(), taken: new Map(), aside: new Map() })

/** **`[ai+0x3C8]`** of a side: the pig its last laid charge set aside, or
 * null for none. */
export function asideOf(memory: WalkMemory, side: FieldPig['side']): FieldPig['id'] | null {
  const one = memory.aside.get(side)
  return one === undefined ? null : one
}

/**
 * **`[pig+0x80]`**: the pig this one last dealt with, or null for no one.
 *
 * The exe gives the field no value before its first write: `new` does not
 * clear it and no constructor writes it (`ai/walk-state.md` § `[pig+0x7C]`
 * and `[pig+0x80]`), so its one reader 0x447C3C compares the target with
 * what the heap block held. The remake keeps no heap: a field it never wrote
 * holds no pig and equals no target. That is also the walk's patch's value,
 * 0, the exe's own "no one", which a SKIP TURN stores there when the give-up
 * has run through the list (0x44A023 → 0x44183F; § What the two early reads
 * expect), so the patch changes nothing here.
 *
 * A SKIP TURN writes it only when an arm hands the request for 65 to the
 * turn's tail (0x441817..0x44183F; `ai/skip-turn-dealt.md`): the think's
 * empty list, the turn's own re-think and give-up and a HIDE leave it as it
 * was (lib/game/grunt.ts, `armAnswer`).
 */
export function dealtBy(memory: WalkMemory, pig: FieldPig['id']): FieldPig['id'] | null {
  const one = memory.dealt.get(pig)
  return one === undefined ? null : one
}

/**
 * **A pig's fallback state as the exe would hold it**: the engine's, which
 * counts every turn the pig has ended, with the brain's last take laid over
 * it. A take leaves `[pig+0x1F4]` = 0 and `[pig+0x1F8]` = −1 (0x44851C,
 * 0x448525), and each turn the pig ends after it adds one
 * (0x48F726..0x48F72D).
 */
export function fallbackNow(engine: Fallback, takenAt: number | undefined): Fallback {
  if (takenAt === undefined) return engine
  return { tile: engine.tile, when: 0, ended: engine.ended - takenAt - 1 }
}

/** The re-think count `[ai+0x4FC]` and where the pig stood when it last
 * started, `[ai+0x46C..0x470]`. */
export interface RethinkCount {
  count: number
  /** The exe's three words: the pig's x, height and z, each made whole
   * (0x4AE390 truncates), the height in the exe's doubled space
   * (lib/game/terrain.ts, `toExeY`) — not the remake's place. */
  from: { x: number; y: number; z: number }
}

/** A re-think finding the pig this far or more from where the count started
 * starts it again (0x1400, 0x44461F). */
export const RECOUNT_RANGE = 0x1400

/** The pig's place as the reset stores it (0x44458D..0x444615 to measure,
 * 0x44465D..0x4446AE to keep): each coordinate made whole, the height put
 * back into the exe's doubled space. The field lies inside ±0x4000
 * (lib/game/searchGrid.ts, `GRID_OFFSET`), so a word holds each. */
const whole = (at: { x: number; y: number; z: number }): RethinkCount['from'] => ({
  x: Math.trunc(at.x),
  y: Math.trunc(toExeY(at.y)),
  z: Math.trunc(at.z)
})

/** 0x44E850: the straight distance between two stored points, height
 * included, truncated. */
const between = (a: RethinkCount['from'], b: RethinkCount['from']): number =>
  Math.trunc(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z))

/**
 * **One think of the turn**: the turn's first (`last` null) starts the count
 * at 0 where the pig stands (the reset 0x444380 of a fresh think, 0x444576,
 * 0x4444E5..0x444539); every think after it is a re-think, 0x444740, which
 * adds one (0x444746) and starts the count again at 0 when the pig stands
 * 5120 or more from where it last started (0x44461A..0x4446BC).
 *
 * That arm also calls the target picker (0x444632), which answers nothing:
 * its byte `[ai+0x110]` is clear there (0x444716, set again only at
 * 0x4446E0), so the target is kept, whoever that pig now is
 * (`ai/rethink-long-move.md`; an exe defect, docs/facts/exe-fixes.md). The
 * brain keeps its target across every re-think, so nothing here touches it.
 * The arm's `[pig+0x7C]` = 1 (0x4446B5) is not kept: the field's one reader
 * in the controller, 0x447C2F, always finds 1 there, written just before by
 * 0x448844 (`ai/walk-state.md` § `[pig+0x7C]` and `[pig+0x80]`;
 * lib/game/shotWalk.ts).
 */
export function thought(last: RethinkCount | null, at: { x: number; y: number; z: number }): RethinkCount {
  const here = whole(at)
  if (last === null || between(here, last.from) >= RECOUNT_RANGE) return { count: 0, from: here }
  return { count: last.count + 1, from: last.from }
}
