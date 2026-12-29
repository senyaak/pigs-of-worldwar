// The boxes and the crates a round's spec stands in its way: real ones, met by
// the engine's own test (lib/game/boxesMet.ts), never a stub that answers for a
// point. Game space, Y-down: `top` is the smaller y.

import type { Bodies, HurtCrates } from '../src/lib/game/bodyTouch'
import { crateTouching, cratesStanding } from '../src/lib/game/bodyTouch'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import type { Pickup } from '../src/lib/game/pickups'

/** Between which two places a box stands along each axis. */
export interface Extent {
  x: readonly [number, number]
  y: readonly [number, number]
  z: readonly [number, number]
}

/** An upright box filling `extent`, square to the world. */
export const block = (id: number, { x, y, z }: Extent): Obstacle => ({
  id,
  x: (x[0] + x[1]) / 2,
  z: (z[0] + z[1]) / 2,
  top: y[0],
  bottom: y[1],
  halfX: (x[1] - x[0]) / 2,
  halfZ: (z[1] - z[0]) / 2,
  turn: 0,
  sloped: false
})

/** A map with these boxes on it. */
export function fieldOf(...boxes: Obstacle[]): ObstacleField {
  const field = new ObstacleField([])
  for (const box of boxes) field.add(box)
  return field
}

/** A health crate whose box fills `extent`. */
export const crateIn = (id: number, extent: Extent): Pickup => {
  const body = block(id, extent)
  return { id, x: body.x, z: body.z, kind: 'crate', skill: null, amount: 10, body }
}

/** These crates as a round meets them, `lift` off their resting places, and the
 * ones told they were touched, and what each was hurt for. */
export function cratesOf(
  crates: readonly Pickup[],
  lift = 0
): { contact: HurtCrates; told: number[]; hurt: { id: number; amount: number }[] } {
  const told: number[] = []
  const hurt: { id: number; amount: number }[] = []
  return {
    contact: {
      touching: (body, way) => crateTouching(body, crates, () => lift, way),
      standing: () => cratesStanding(crates, () => lift),
      touched: (id) => void told.push(id),
      hurt: (id, amount) => void hurt.push({ id, amount })
    },
    told,
    hurt
  }
}

/** No crate anywhere. */
export const NO_CRATES: Bodies['crates'] = { touching: () => null, touched: () => {} }
