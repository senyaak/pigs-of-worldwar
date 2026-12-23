// A BUILDING BROKEN — the blast and the round that reach it, the health it runs
// out of, the pigs it puts out and the blast it goes up in.
//
// `[exe]` `objects/buildings.md` § It takes blast damage, and it breaks, in the
// disasm repo. The building class (vtable 0x4BC5D0) has its own contact handler,
// 0x4406B0, which answers an EFFECT and nothing else; its TakeDamage (0x43F6C0)
// counts its health down and marks it dead at under a point; the update's dead arm
// (0x43FE48) plays the bang, raises a blast of the kind's own and marks it for
// finishing; and the finish (0x43F660) runs the record's command and puts every
// pig inside out (0x46A5B0) before the building is deleted.
//
// A blast meets the buildings in `lib/game/blast.ts` (`burst`), beside the pigs
// and the scenery, through `BlastWorld.buildings`, which is this module's
// `Wrecks`. A ROUND, or a fire-rain droplet, hurts one from its own side
// (`Projectile::OnHit` 0x4381F0, `objects/building-hits.md`): `Wrecks.hurt`, and a
// building that leaves with nothing goes on its next update
// (lib/game/buildingWreck.ts). The record's command, the art and the collision box are the battle's
// to take off, on the `wrecked` event (lib/game/battle/listeners.ts).
//
// Pure, and game space (Y-down) like the rest of lib/game.

import type { MapObject } from '../formats/pog'
import { buildingHealth, buildingKind } from './buildings'
import type { Charge } from './blast'
import type { Emit } from './events'
import { blastReach } from './grenade'
import type { Pig } from './game'
import { isDead } from './health'
import type { Hulls } from './hullDamage'
import type { Building, PutOut } from './indoors'
import { orientedOf } from './obstacles'
import type { Obstacle } from './obstacles'
import type { Oriented } from './orientedBox'
import { originY } from './body'
import type { Patches } from './patches'
import type { Point } from './pose'
import type { Random } from './random'
import { ownHealth } from './targets'
import { HEIGHT_SCALE } from './terrain'

/** The engine's 128ths of a point (lib/game/projectile.ts, `DAMAGE_UNIT`). */
const UNIT = 128

/** One building still standing, as a blast sees it. */
export interface Wreckable {
  /** The POG record's own id — the same id `Indoors` and the art know it by. */
  id: MapObject['id']
  /** 1..6 (lib/game/buildings.ts, `BUILDING_NAMES`). */
  kind: Building['kind']
  /** Its position, game space: the record's own, like a breakable's
   * (lib/game/targets.ts). The exe measures a blast against it and raises its
   * own blast there (0x43FEC0..0x43FECD). */
  x: number
  y: number
  z: number
  /** What it has left, in points. Under one it is dead, and goes on its next
   * update (`Wrecks.due`). */
  health: number
}

/**
 * Every building on the map, at full health.
 *
 * `[exe]` the constructor puts the row's health in `[+0x4C]` (0x43F1CE), and the
 * loader's common tail overwrites it with the record's own field 12 when that is
 * not 0xFF, for every class but the pickup (0x4A6179..0x4A61AA,
 * `objects/name-table.md` § A record may carry its own health). So a PILLBOX off
 * GENMUD, whose field 12 is 25, takes twenty-five points and not a hundred.
 */
export function wreckablesOf(objects: readonly MapObject[]): Wreckable[] {
  const out: Wreckable[] = []
  for (const object of objects) {
    const kind = buildingKind(object.name)
    if (kind === null) continue
    out.push({
      id: object.id,
      kind,
      x: object.x,
      y: -object.y * HEIGHT_SCALE,
      z: object.z,
      health: ownHealth(object) ?? buildingHealth(kind) / UNIT
    })
  }
  return out
}

/**
 * Whether a blast of this effect id hurts a building at all.
 *
 * `[exe]` 0x4406BB..0x4406E8: the toucher must be an effect, its id 0x41..0x63,
 * and not 0x5C..0x61 — the gases and the medicine ball's heal pass a building by.
 */
export const hurtsBuildings = (effect: number): boolean =>
  effect >= 0x41 && effect <= 0x63 && !(effect >= 0x5c && effect <= 0x61)

/** The two kinds that CLANG — `[+0xD4]` 0 and 3, BIG_GUN and PILLBOX (0x44070A..0x440717). */
const METAL_KINDS: ReadonlySet<Wreckable['kind']> = new Set([1, 4])

/**
 * Whether this blow on a building rings `I_METAL`.
 *
 * `[exe]` 0x44070A..0x4407BA: a big gun or a pillbox only, and then only when
 * `rand & 1` is clear — half the blows. The roll is drawn for those two kinds
 * alone, as the exe draws it.
 */
export const ringsMetal = (kind: Wreckable['kind'], random: Random): boolean =>
  METAL_KINDS.has(kind) && Math.floor(random() * 2) === 0

/** What every wreck's own blast does at its middle: 0xA00, twenty points. */
const WRECK_DAMAGE = 0xa00

/**
 * **THE BLAST A BUILDING GOES UP IN**, by kind: `[exe]` the dead arm's switch
 * on kind − 1 through the table at 0x440094, each arm raising an effect of
 * its own id, radius and force and 0xA00 damage. Both ids read parameter row 0, the grenade's
 * picture (`effects/parameters.md`).
 */
const WRECK_BLAST: readonly { effect: number; radius: number; force: number }[] = [
  { effect: 0x43, radius: 0x800, force: 0xfa0 }, // 1 BIG_GUN, 0x43FF05
  { effect: 0x42, radius: 0x200, force: 0x320 }, // 2 M_TENT1, 0x43FF3E
  { effect: 0x42, radius: 0x200, force: 0x320 }, // 3 M_TENT2, the same arm
  { effect: 0x43, radius: 0x600, force: 0x7d0 }, // 4 PILLBOX, 0x43FF6E
  { effect: 0x42, radius: 0x400, force: 0x3e8 }, // 5 SHELTER, 0x43FF9C
  { effect: 0x42, radius: 0x200, force: 0x190 } // 6 TENT_S, 0x43FFCC
]

/**
 * The charge a building of this kind goes up with — the radius run through
 * the same divisor every other blast's is (lib/game/grenade.ts, `blastReach`).
 *
 * `quiet`, because the bang is the building's own and comes first: the dead arm
 * plays E_1 itself (0x43FEE5) and the effect plays nothing (the `wrecked`
 * event carries the sound).
 */
export function wreckCharge(kind: Wreckable['kind']): Charge {
  const row = WRECK_BLAST[kind - 1]
  return {
    damage: WRECK_DAMAGE,
    reach: blastReach(row.radius),
    effect: row.effect,
    force: row.force,
    quiet: true
  }
}

/** The exe's angle unit: 4096 to a turn. */
const TURN = 4096

/**
 * **WHERE A PIG IS PUT OUT OF A WRECK**, and which way it faces — `[exe]`
 * 0x46A5B0, three draws of the stream in its own order:
 *
 * 1. the bearing from where the pig sits to the middle of the map, turned by
 *    `(rand & 0x3FF) − 0x200` — within 45° of it (0x46A66F..0x46A691);
 * 2. that far along it: `0x40 + (rand & 0x3F)`, 64..127 (0x46A69A..0x46A6AC);
 * 3. and up by `0x40 + (rand & 0x3F)` more (0x46A713..0x46A740).
 *
 * It faces the way it was moved (vtbl+0x48 at 0x46A6B8). `from` is where it sat,
 * which is the building's own position: the building's update seats everyone
 * inside there every frame (0x4400B0). Its ORIGIN, not its soles — the caller
 * stands the body on it.
 *
 * The bearing to the middle reads as it does for the ambient airship, which steers
 * by the same pair (`objects/airship.md`, 0x47072B). The middle is (0, 0) in both
 * spaces; the remake's z being the file's negated is a mirror, and "toward the
 * middle, give or take 45°" survives a mirror.
 */
export function setOutSpot(from: Point, random: Random): Point & { heading: number } {
  const toward = Math.atan2(-from.x, -from.z)
  const spread = Math.floor(random() * 0x400) - 0x200
  const heading = toward + (spread * 2 * Math.PI) / TURN
  const step = 0x40 + Math.floor(random() * 0x40)
  const rise = 0x40 + Math.floor(random() * 0x40)
  return {
    x: from.x + Math.sin(heading) * step,
    y: from.y - rise * HEIGHT_SCALE,
    z: from.z + Math.cos(heading) * step,
    heading
  }
}

/** What `createWrecks` needs of the battle. */
export interface WreckParts {
  objects: readonly MapObject[]
  /** Every pig of the battle, on the field or not, dead or not: an occupant list
   * holds pigs, and no state takes one off it. */
  pigs: () => Pig[]
  random: Random
  /** Whether this pig's body is out of the physics: it sits inside a building or
   * a vehicle (lib/game/indoors.ts), rides a jetpack (lib/game/jetpack.ts), or its
   * own shot is still leaving (lib/game/launchHold.ts, `misses`). */
  inside: (pig: Pig) => boolean
  /** …and whether this mount's is, its own gun's shot still leaving (`missesMount`). */
  firing: (id: Obstacle['id']) => boolean
  /** Every mount still on the map, where it now stands (lib/game/indoors.ts,
   * `Indoors.all`): a big gun's box turns with it. */
  mounts: () => readonly Building[]
  /** Take a building off the mounts and hand back every pig on its occupant
   * list, in the order they got in, and where each is now (`Indoors.remove`). */
  evict: (id: Wreckable['id']) => readonly PutOut[]
  /** Stand a pig at this spot, origin given, facing `pig.heading`, awake and free
   * to fall: the battle's own throw seam with nothing in it
   * (lib/game/battle.ts, `fling`). */
  setDown: (pig: Pig, origin: Point) => void
  /** State 0 over whatever this pig was in, before it is set down: one dead or
   * waiting off the field is back (lib/game/revival.ts). */
  revive: (pig: Pig) => void
  /** …unless the patch is on, which passes a dead one over. */
  patches: Pick<Patches, 'deadPutOut'>
  /** The ground vehicles a blast can break (lib/game/hullDamage.ts). */
  hulls: Hulls
  /** …and the AMBIENT AIRSHIP, the one flying hull a blast reaches
   * (lib/game/ambientAirships.ts). */
  ambient: Pick<Hulls, 'standing' | 'blasted'>
}

/** The buildings, and the ground vehicles beside them, as a blast sees them
 * (`BlastWorld.buildings`). */
export interface Wrecks {
  /** Every building still standing; a blast takes one off as it goes. */
  standing: Wreckable[]
  /** A standing building's collider as a blast's sweep meets it
   * (lib/game/blastCatch.ts): its record's box, turned as it now is (0x440345, `objects/buildings.md`). */
  collider(building: Wreckable): Oriented
  /**
   * Whether this pig is OUT of every blast because it sits inside a building or a
   * vehicle, rides a jetpack, or has a shot still leaving. `[exe]` getting in sets
   * bit 0 of the body's `[+0x44]` (0x46A3F4 building, 0x46A0ED vehicle), the
   * take-off sets it for the ride (0x47C877), a fire arm for the launch hold
   * (0x47A24B; lib/game/launchHold.ts), and a blast's sweep builds its candidates through
   * 0x406660, which skips that bit (0x406A3F; the sweep's zero list at 0x40A0C4).
   */
  sheltered(pig: Pig): boolean
  /** …and whether this building or vehicle is, its own gun's shot still leaving
   * (0x47B46D). */
  firing(id: Obstacle['id']): boolean
  /** Whether this blow on a building of this kind clangs (`ringsMetal`). */
  rings(kind: Wreckable['kind']): boolean
  /**
   * A round or a fire-rain droplet stopped in the building with this record id:
   * TakeDamage with its row's whole damage, `amount` in 128ths. `[exe]` 0x43832D →
   * 0x43F6C0 (`objects/building-hits.md`): no cut to points and no first hit's
   * multiplier, the number over a point or more (0x43F6D1), and no clang, which
   * is the blast's handler's. It tests nothing, so one already dead is hurt and
   * shows its number too. An id that is no building's is passed by.
   */
  hurt(id: Wreckable['id'], amount: number): void
  /** The buildings `hurt` has left with under a point, taken off `standing`:
   * their update breaks them (lib/game/buildingWreck.ts). Called once a step, at
   * its end. */
  due(): Wreckable[]
  /** Whether a round or a droplet hurt a building in the last step, for nothing
   * too: its TakeDamage raises `[0x537FC0]` (0x43F78B), the first test of the
   * waits (0x495288). */
  holding(): boolean
  /** …and the ground vehicles, whose health is their own module's
   * (lib/game/hullDamage.ts): a blast reaches them beside the buildings. */
  hulls: Hulls
  /** …and the ambient airship, whose body is in the physics (0x499ECA): its
   * contact handler is the vehicle's, `Vehicle::OnHit` 0x49C650, and its health
   * its own module's (lib/game/ambientAirships.ts). None, or one. */
  ambient: Pick<Hulls, 'standing' | 'blasted'>
  /** The finish: everyone inside put out (`setOutSpot`), before the wreck's own
   * blast goes off. `at` is where they sit: a building's own position, or a
   * hull's body, which seats every pig inside there each frame (0x49A490,
   * `objects/vehicle-wreck.md` § The finish). */
  finish(at: Pick<Wreckable, 'id' | 'x' | 'y' | 'z'>): void
}

export function createWrecks(parts: WreckParts, emit: Emit): Wrecks {
  const standing = wreckablesOf(parts.objects)
  /** Whether `hurt` ran since the last `due`, and in the step that one ended. */
  let struck = false
  let held = false
  return {
    standing,
    hurt(id, amount) {
      const building = standing.find((one) => one.id === id)
      if (building === undefined) return
      struck = true
      building.health -= amount / UNIT
      // Over 0x7F, a point or more (0x43F6D1).
      if (amount >= UNIT) {
        const { x, y, z } = building
        emit({ kind: 'damaged', at: { x, y, z }, amount: amount / UNIT, structure: true })
      }
      // Under a point left is dead (0x43F7A8).
      if (building.health < 1) building.health = 0
    },
    due() {
      held = struck
      struck = false
      const out = standing.filter((one) => one.health < 1)
      for (const one of out) standing.splice(standing.indexOf(one), 1)
      return out
    },
    holding: () => held,
    collider: (building) => {
      const mount = parts.mounts().find((one) => one.id === building.id)
      if (mount === undefined) throw new Error(`wreck: building ${building.id} stands and is no mount`)
      return orientedOf(mount.box)
    },
    sheltered: parts.inside,
    firing: parts.firing,
    rings: (kind) => ringsMetal(kind, parts.random),
    hulls: parts.hulls,
    ambient: parts.ambient,
    finish(at) {
      // The occupant list is walked head first (0x43F68F..0x43F6A7; a hull's
      // 0x49A1CE), which is the order they got in.
      for (const out of parts.evict(at.id)) {
        const pig = parts.pigs().find((one) => one.id === out.pig)
        if (!pig) {
          console.warn(`wreck: mount ${at.id} listed pig ${out.pig}, which is in no squad`)
          continue
        }
        // **THE PUTTER-OUT NEVER READS THE STATE** (0x46A5B0..0x46A7B9,
        // `objects/dead-pig-put-out.md`), so a dead pig still on the list gets up.
        // The exe's defect; the patch skips states 6, 7 and 8.
        if (parts.patches.deadPutOut && isDead(pig)) continue
        // From where it is NOW (0x46A5BA..0x46A7B1): the broken one, the other
        // mount it went on into, or its own feet — a pig that went from a
        // building into a vehicle stays on the building's list
        // (`objects/building-to-vehicle.md` § Every reader of the building's list),
        // and one that died in there lies where it was last seated.
        const from = out.seated
          ? at
          : (out.mount ?? { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z })
        // State 0 (0x46A5EB), ahead of the spot's draws.
        parts.revive(pig)
        const spot = setOutSpot(from, parts.random)
        pig.heading = spot.heading
        parts.setDown(pig, { x: spot.x, y: spot.y, z: spot.z })
      }
    }
  }
}
