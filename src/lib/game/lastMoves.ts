// HOW FAR EACH PIG MOVED IN ITS LAST STEP OFF THE GROUND: what the follow camera weighs
// the pigs a blast throws by (lib/game/blastCamera.ts).
//
// `movement/last-move.md` (the disasm repo): the physics step writes the square of a
// body's move for the bodies on its list and for no other (0x4169D4), and a pig that
// stands, walks or rides is not on it. So a pig keeps the move that met the ground at
// the end of its last jump, fall, throw or descent, however long ago, and one just
// thrown is weighed by it until its first step of flight: the sweep wakes it after the
// step's physics has run (`weapons/fire/follow-camera.md` § When a thrown pig can first
// be picked). One never off the ground has none (`[gap]`: what the exe's memory holds
// for it was not read).
//
// Sampled once an exe frame, as the exe's step is. A pig lands between two samples here,
// so its last move is the share of that frame it flew.
//
// Pure, game space.

import { FRAME_SECONDS } from './ballistics'
import type { Pig } from './game'
import type { Point } from './pose'

export interface LastMovesWorld {
  pigs(): readonly Pig[]
  /** Whether its body is in the physics: in a flight or under a canopy. */
  awake(pig: Pig): boolean
}

export interface LastMoves {
  /** One step, after everything has moved. */
  update(delta: number): void
  /** The square of its last move awake, 0 for a pig that has not been. */
  of(pig: Pig): number
}

export function createLastMoves(world: LastMovesWorld): LastMoves {
  const moves = new Map<Pig['id'], number>()
  /** Where each pig awake at the last sample was then. */
  const flying = new Map<Pig['id'], Point>()
  let carry = 0

  const sample = (pig: Pig): void => {
    const was = flying.get(pig.id)
    const { x, y, z } = pig.position
    if (was !== undefined) moves.set(pig.id, (x - was.x) ** 2 + (y - was.y) ** 2 + (z - was.z) ** 2)
    if (world.awake(pig)) flying.set(pig.id, { x, y, z })
    else flying.delete(pig.id)
  }

  return {
    update(delta) {
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        for (const pig of world.pigs()) sample(pig)
      }
    },
    of: (pig) => moves.get(pig.id) ?? 0
  }
}
