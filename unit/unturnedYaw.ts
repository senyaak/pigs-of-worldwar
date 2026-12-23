// The stored yaw that leaves a record lying along the world's own axes, for the specs
// that build one and mean its box to be square to the pig.

import type { MapObject } from '../src/lib/formats/pog'
import { pickupModelOf } from '../src/lib/game/pickupModel'

/** exe: movement/turned-bodies.md § The other classes — a pickup stands at field 5 as it
 * is (0x46444D), so 0; a prop and a building take a quarter off (0x48D51F, 0x43F3A3), so
 * −π/2, a half turn, which is the same box. */
export const unturnedYaw = (name: MapObject['name']): MapObject['yaw'] => (pickupModelOf(name) === null ? -Math.PI / 2 : 0)
