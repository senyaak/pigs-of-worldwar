// WHAT THE COMPUTER'S PATH GRID READS OF THE FIELD AS IT STANDS NOW — the
// part of a changed battle the brain is told with every ask, because its own
// copy of the map is the file's (lib/game/aiGround.ts): the other pigs still
// drawn, HIDE's decoys, the boots the dead left, the mine tiles the battle has
// changed, and the floors and roofs no longer at rest (`ai/path-search.md`
// § The other pigs, § A mine that has gone off, § Which floors and roofs are
// rings).
//
// Pure: the battle's parts in, data out.

import type { MapObject } from '../formats/pog'
import { breakableHealth } from './breakable'
import type { Pig } from './game'
import type { Decoy } from './hide'
import type { MineBit } from './mines'
import { isFloor } from './searchMarks'
import type { Target } from './targets'

/** One other pig the grid rings for the length of a search (0x462530). */
export interface FieldPig {
  id: Pig['id']
  x: number
  z: number
}

export interface PathField {
  /** Every pig drawn but the acting one (`drawn`). */
  pigs: FieldPig[]
  /** HIDE's decoys standing: the model and where (lib/game/hide.ts). */
  decoys: Pick<Decoy, 'model' | 'x' | 'z'>[]
  /** The other breakables the battle built, still standing: a dead pig's
   * boots, the model and where (lib/game/targets.ts, `bootsTarget`). */
  built: Pick<Decoy, 'model' | 'x' | 'z'>[]
  /** The tiles whose mine bit the battle has changed (lib/game/mines.ts,
   * `Mines.bits`). */
  mines: MineBit[]
  /** The floors and roofs whose `[obj+0x89]` is 0 (`loose`). */
  loose: MapObject['id'][]
}

/**
 * **Whether a pig is drawn** — its `[pig+0x30]`, the one thing the loop
 * 0x462530 asks a pig besides its body type (`ai/path-search.md` § The other
 * pigs, the table of the byte's writers). Drawn alive, and drawn while DYING:
 * nothing on the way from the hit (state 6) through the dying clip (state 7)
 * writes the byte. Not drawn once `gone` (the death dispatcher's 0 at
 * 0x4682C0, which an overkill reaches from the same hit), hidden by HIDE
 * (0x47D3AC), inside a vehicle or building (0x47CAB0, 0x47CB64, 0x47D723) or
 * aboard the airship (0x469B7B) — `away` says those last two.
 */
export const drawn = (pig: Pig, away: boolean): boolean => !pig.gone && !pig.hidden && !away

/** Bit 6 of a record's field 13, which the loader copies to `[obj+0x28]` for
 * anything not a pig (0x4A6162..0x4A616A): the piece is fixed, and both the
 * wake and TakeDamage refuse it, so its `[obj+0x89]` stays 1
 * (`objects/breakable-wake.md` § The wake 0x4A9720). CAMP's and DEMO's floors
 * carry it. */
const FIXED = 0x40

/**
 * **Whether a floor or roof is loose** — its `[obj+0x89]` at 0. TakeDamage
 * clears it the first time a hit leaves the piece under two thirds of its
 * TABLE health, `2·table / 3` in 128ths, truncated (0x48DBB7..0x48DBE7;
 * `objects/breakable-wake.md` § Its writers): for a floor's 7680, under 5120,
 * which is more than 20 of its 60 points taken. Nothing in this engine gives a
 * piece health back, so a piece under the line stays under it, as the byte
 * stays 0. The wake 0x4A9720 is the byte's other writer, and nothing in this
 * engine wakes a piece at rest.
 */
export function loose(object: MapObject, health: number): boolean {
  if ((object.flags & FIXED) !== 0) return false
  const table = breakableHealth(object.name)
  if (table === null) return false
  return health * 128 < Math.trunc((2 * table * 128) / 3)
}

/** The battle's parts the field is read from. */
export interface FieldWorld {
  /** Every pig on the map. */
  pigs: readonly Pig[]
  /** The pig whose turn it is: the grid is built round it, not on it. */
  acting: Pig
  /** Whether a pig is inside a vehicle or building, or aboard the airship. */
  away: (pig: Pig) => boolean
  decoys: readonly Decoy[]
  mines: readonly MineBit[]
  /** The map's records as fielded, and what is still standing of the
   * breakable ones with its health (lib/game/targets.ts). */
  objects: readonly MapObject[]
  targets: readonly Target[]
}

/** The field the path grid reads, now. */
export function pathFieldOf(world: FieldWorld): PathField {
  const records = new Map(world.objects.map((one) => [one.id, one]))
  const floors: MapObject['id'][] = []
  const built: PathField['built'] = []
  for (const target of world.targets) {
    // A piece the battle built is on the object list as any record is, and
    // marks when a grid is built from it (`ai/path-search.md` § The other
    // pigs: the boots, 0x461DE4).
    if (target.built !== undefined) built.push({ model: target.built, x: target.x, z: target.z })
    const object = records.get(target.id)
    if (object === undefined || !isFloor(object.name)) continue
    if (loose(object, target.health)) floors.push(target.id)
  }
  return {
    pigs: world.pigs
      .filter((pig) => pig !== world.acting && drawn(pig, world.away(pig)))
      .map((pig) => ({ id: pig.id, x: pig.position.x, z: pig.position.z })),
    decoys: world.decoys.map((one) => ({ model: one.model, x: one.x, z: one.z })),
    built,
    mines: world.mines.map((one) => ({ ...one })),
    loose: floors
  }
}
