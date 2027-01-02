// The world a canopy comes down in (lib/game/canopyLanding.ts), for the specs
// that let a pig down: a landscape, the records standing on it, the pigs and
// the crates, the projectiles and the decoys — the engine's own list of bodies over them
// (lib/game/canopyBodies.ts), and whatever a spec says moves.

import { createCanopyBodies } from '../src/lib/game/canopyBodies'
import type { FiledProjectile } from '../src/lib/game/canopyContact'
import type { CanopyWorld } from '../src/lib/game/canopyLanding'
import type { Pig } from '../src/lib/game/game'
import type { Decoy } from '../src/lib/game/hide'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Pickup } from '../src/lib/game/pickups'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { MapObject } from '../src/lib/formats/pog'

/** A landscape with nothing on it. */
export const canopyOver = (query: TerrainQuery, over: Partial<CanopyWorld> = {}): CanopyWorld => ({
  query,
  bodies: () => [],
  passed: () => {},
  throwOff: () => {},
  random: () => 0,
  training: false,
  ...over
})

/** What stands under a canopy, and which of it moves. */
export interface Standing {
  objects?: MapObject[]
  tossed?: MapObject['id'][]
  pigs?: Pig[]
  inTheAir?: Pig[]
  pickups?: () => readonly Pickup[]
  descending?: (id: Pickup['id']) => number | null
  projectiles?: FiledProjectile[]
  decoys?: Decoy[]
}

/** The bodies of these, as the engine lists them. */
export const bodiesOf = ({
  objects = [],
  tossed = [],
  pigs = [],
  inTheAir = [],
  pickups = () => [],
  descending = () => null,
  projectiles = [],
  decoys = []
}: Standing): CanopyWorld['bodies'] =>
  createCanopyBodies({
    objects,
    obstacles: new ObstacleField(objects),
    tossed: (id) => tossed.includes(id),
    pigs: () => pigs,
    out: () => false,
    inTheAir: (pig) => inTheAir.includes(pig),
    pickups,
    descending,
    drumsDown: () => [],
    projectiles: () => projectiles,
    decoys: () => decoys
  })

/** A box record standing on ground at height 0: `across` wide and deep and
 * `tall` high, so its top is at game y −`tall`. */
export const standing = (
  id: MapObject['id'],
  at: { x: number; z: number },
  size: { across: number; tall: number },
  over: Partial<Pick<MapObject, 'name' | 'type' | 'contents'>> = {}
): MapObject =>
  ({
    id,
    name: 'BLOCK',
    type: 0,
    shape: 0,
    ...at,
    y: size.tall / 2,
    yaw: 0,
    pitch: 0,
    roll: 0,
    box: { x: size.across, y: size.tall, z: size.across },
    contents: null,
    // No command of the map's script on it (lib/game/script.ts).
    fields: new Int16Array(31),
    ...over
  }) as unknown as MapObject
