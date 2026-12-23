// A bare rig's launch holds, counted as the engine's step counts them
// (lib/game/engine.ts): up before anything flies, down once it has.

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createLaunchHolds } from '../src/lib/game/launchHold'
import type { LaunchHolds } from '../src/lib/game/launchHold'
import type { ObstacleField } from '../src/lib/game/obstacles'

export interface HeldRig {
  holds: LaunchHolds
  /** A step, one of the exe's frames unless it says how long, in which `move` moves
   * everything that flies. */
  step(move: () => void, delta?: number): void
}

export function heldRig(field?: Pick<ObstacleField, 'passOver'>): HeldRig {
  const holds = createLaunchHolds()
  if (field !== undefined) field.passOver((id) => holds.passesMount(id))
  return {
    holds,
    step(move, delta = FRAME_SECONDS) {
      holds.begin(delta)
      move()
      holds.end()
    }
  }
}
