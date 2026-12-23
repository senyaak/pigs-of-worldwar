// WHEN THE PLANT PASS RUNS WITH MINES STILL IN THE AIR.
//
// Mode 13's wait runs the pass over the mines (0x4952B7 → 0x436E40,
// lib/game/mines.ts `bedAll`) on the first step that gets past two tests:
// nothing raised the world's wait `[0x537FC0]` (0x495288; `flagRaised`), and
// 0x436DD0 finds nothing flying. That second one asks every projectile for
// state 3, a parked mine's, but asks whether a body is awake of the list's HEAD
// alone, the oldest there is (0x436E02; `turns/aftermath.md` § `0x436DD0`). So
// with every one of them parked and the oldest at rest the pass runs, and meets
// the younger ones in the air (lib/game/fallingMine.ts).
//
// Who can be there: a MINE SHELL's children, of a burst high enough over the
// ground that some still fall when the first lies still (about 1,650 of it on
// level ground, `weapons/mine-shell-plant-race.py`), and an AP MINE an
// explosion threw while an older mine lies.

import type { BattleCore } from './core'
import { flagRaised } from './waits'

/**
 * Whether the pass would run on this step of the wait with a mine in the air:
 * every projectile there is a parked mine, and the oldest of them lies still.
 */
const meetsFalling = (core: BattleCore): boolean => {
  const { grenades, mines, shots, guided, homing, jetpack } = core
  const falling = grenades.falling()
  // A lob that is no such mine — thrown, sinking, or refused already — is in
  // another state.
  if (falling.length === 0 || falling.length !== grenades.live()) return false
  if (shots.busy() || guided.live() || homing.live() || jetpack.live() || mines.live() > 0) return false
  const lying = mines.laid()
  if (!falling.every((one) => one.parked) || lying.some((mine) => mine.arming > 0)) return false
  const oldest = Math.min(...falling.map((one) => one.mine.id))
  return lying.some((mine) => mine.id < oldest) && !flagRaised(core)
}

/** The plant pass over the mines still falling and the ones that lie, on a step
 * of the turn's wait it would run on with some of them in the air. */
export const plantFalling = (core: BattleCore): void => {
  if (meetsFalling(core)) core.mines.bedAll(core.grenades.falling())
}
