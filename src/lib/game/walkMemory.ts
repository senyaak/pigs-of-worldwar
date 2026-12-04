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
}

export const createWalkMemory = (): WalkMemory => ({ aimed: new Map(), dealt: new Map(), taken: new Map() })

/**
 * **`[pig+0x80]`**: the pig this one last dealt with, or null for no one.
 *
 * The exe gives the field no value before its first write: `new` does not
 * clear it and no constructor writes it (`ai/walk-state.md` § `[pig+0x7C]`
 * and `[pig+0x80]`), so its one reader 0x447C3C compares the target with
 * what the heap block held. The remake keeps no heap: a field it never wrote
 * holds no pig and equals no target. That is also the walk's patch's value,
 * 0, the exe's own "no one", which its SKIP TURN stores there (0x44A023 →
 * 0x44183F; § What the two early reads expect), so the patch changes
 * nothing here.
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
 * started, `[ai+0x46C..0x470]` (the remake's place, height Y-down). */
export interface RethinkCount {
  count: number
  from: { x: number; y: number; z: number }
}

/** A re-think finding the pig this far or more from where the count started
 * starts it again (0x1400, 0x44461F). */
export const RECOUNT_RANGE = 0x1400

/** 0x44E850: the straight distance between two places, height included,
 * truncated. Heights are the remake's, put back into the exe's doubled
 * space (lib/game/terrain.ts, `toExeY`). */
const between = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): number =>
  Math.trunc(Math.hypot(Math.trunc(a.x) - Math.trunc(b.x), toExeY(a.y - b.y), Math.trunc(a.z) - Math.trunc(b.z)))

/**
 * **One think of the turn**: the turn's first (`last` null) starts the count
 * at 0 where the pig stands (the reset 0x444380 of a fresh think, 0x444576,
 * 0x4444E5..0x444539); every think after it is a re-think, 0x444740, which
 * adds one (0x444746) and starts the count again at 0 when the pig stands
 * 5120 or more from where it last started (0x44461A..0x4446BC).
 */
export function thought(last: RethinkCount | null, at: { x: number; y: number; z: number }): RethinkCount {
  const here = { x: at.x, y: at.y, z: at.z }
  if (last === null || between(here, last.from) >= RECOUNT_RANGE) return { count: 0, from: here }
  return { count: last.count + 1, from: last.from }
}
