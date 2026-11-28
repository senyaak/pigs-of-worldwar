// WHO IS INSIDE WHAT — the shelter a pig jumps into, and what it may do in there.
//
// Play: "бомбоубежище не работает — нельзя залезть внутрь", and then "свин должен
// запрыгивать внутрь. И видит бомбоубежище — в инвентаре скилы только постройки,
// и у бомбоубежища это только пропустить ход."
//
// The original keeps this on the objects themselves: a building has an occupant
// LIST at `[+0x80]` and a count at `[+0xe4]`, and the pig carries `[+0x170]` (the
// one it is in) beside `[+0x2ec]` (**3** a vehicle, **4** a building) and
// `[+0x314]` (the one it COULD get into, filled by a scan every frame). This is
// the same relation, kept in one place instead of on both ends, because nothing
// in the remake's pig wants a field for it.
//
// **Being inside means NOT BEING DRAWN**, and that is the exe's own rule rather
// than a choice: the clip's end taking a pig in (building 0x47CB64, vehicle
// 0x47CAB0) and the loader's own boarding at 0x47D723 clear the byte the draw loop
// tests every object on (0x44E43E), and take its body out of the collision sweep.
// So a pig in a shelter is gone from the picture, and there is nothing behind the
// wall to see through it (see `seeThrough.ts`, which is why the shelter is not
// faded).
//
// Pure, and game space (Y-down) like the rest of lib/game.

import { ENTER_REACH, TENT_BOOST, buildingKind } from './buildings'
import { mountHeal, mountRoom, mountSkills } from './mounts'
import type { MountClass } from './mounts'
import { vehicleKind } from './vehicles'
import { heal, maxHealthFor } from './health'
import { originY } from './body'
import { copyLocomotion } from './locomotion'
import type { LocomotionState } from './locomotion'
import { boxOf } from './obstacles'
import type { Obstacle } from './obstacles'
import type { MapObject } from '../formats/pog'
import type { Pig } from './game'
import type { Emit } from './events'

/**
 * One thing on the map a pig can get into.
 *
 * A BUILDING or a VEHICLE — the exe's two classes, 0x1359 and 0x1358, which
 * share this whole file and differ only in their tables (lib/game/mounts.ts).
 * The name stays `Building` because that is what the rest of the engine calls
 * it and a rename buys nothing; `mount` is what tells the two apart.
 */
export interface Building {
  /** The POG record's own id. */
  id: number
  /** Which class it is — and therefore which table its `kind` indexes. */
  mount: MountClass
  /** A building's 1..6, or a vehicle's 0..6 (lib/game/vehicles.ts). */
  kind: number
  /** Its footprint, the same box the collision world uses. */
  box: Obstacle
  /**
   * Its barrel's tilt, in the 4096-unit circle, positive up — zero for a mount
   * that has none (lib/game/barrel.ts).
   *
   * **The mount's, not the pig's**: `[exe]` the building keeps it at `[+0xE2]`
   * and the vehicle at `[+0x124]`, and it stays where the last occupant left it
   * (`objects/barrels.md` § What moves the angle). Written by the battle once a
   * frame for the mount the acting pig is in (lib/game/battle/gun.ts).
   */
  tilt: number
}

/**
 * Where a pig stood before it went in, so leaving puts it back.
 *
 * The whole FOOTING and not just the spot — position, heading, and what it was
 * standing on. Coming out used to restore the three coordinates and let the
 * battle build a fresh locomotion state from them, which is a DERIVED answer
 * where a kept one was available: the rebuild runs `standOn` again and gives
 * back whatever that spot resolves to, which for a pig that walked in off
 * anything raised is not where it came from (lib/game/locomotion.ts,
 * `copyLocomotion`).
 *
 * NOT the cause of play's "из убежища выпрыгивает на крышу" — that was the
 * guess and it is measured wrong; see docs/history/world.md.
 */
interface Doorstep {
  building: number
  footing: LocomotionState
}

export interface Indoors {
  /** Every building on the map, in record order. */
  all(): readonly Building[]
  /** The one this pig could get into from where it stands, or null. */
  reachable(pig: Pig): Building | null
  /** Which building this pig is in, or null. */
  inside(pig: Pig): Building | null
  /** How many pigs are in this one. */
  occupants(id: number): number
  /**
   * Put the pig in, if it can go: something in reach with room in it. True when
   * it went. The pig is moved to the mount's own middle, which is where the glide
   * in aimed it (lib/game/doorway.ts).
   *
   * `footing` is what it was standing on at the door, kept whole so that
   * leaving can put it back rather than derive a new one.
   */
  enter(pig: Pig, footing: LocomotionState): boolean
  /**
   * Put a pig aboard a NAMED mount, with no reach test.
   *
   * The door's own `enter` asks `reachable` and refuses anything the pig is
   * not standing against. A TROOP CARRIER does not ask: the manual's rule is
   * "just drive into one of your team-mates and he will oblige by jumping in
   * with you" (lib/game/ram.ts), and the hull has already established the
   * contact. Capacity still holds — the tenth is the last.
   */
  board(pig: Pig, building: Building, footing: LocomotionState): boolean
  /**
   * **Move a mount.** A VEHICLE drives (lib/game/drive.ts) and a BIG_GUN or a
   * PILLBOX turns where it stands (lib/game/battle/gun.ts), and only its own
   * footprint copy is moved here — the COLLISION world keeps its own
   * and the caller moves that too (`ObstacleField.moveTo`), because a box that
   * drove without re-bucketing would block the tile it was parked in and pass
   * through everything else.
   *
   * Whoever is inside rides along: their position is the hull's.
   */
  driveTo(
    building: Building,
    x: number,
    z: number,
    turn: number,
    everyone: readonly Pig[]
  ): void
  /** …and back out, onto the footing it came from — which is handed back, so
   * the battle can stand on it again. Null when the pig was not inside. */
  leave(pig: Pig): LocomotionState | null
  /**
   * **THE TENT PAYS OUT AT THE TOP OF THE PIG'S OWN TURN.** Call it for the
   * pig whose turn is starting, beside the disguise's and the poison's own
   * passes — all three are the same routine in the exe (0x4703A0), and the
   * heal is the FIRST thing in it.
   *
   * A pig that walked into a MASH tent and stayed there wakes at full health;
   * a MEDIC tent gives it fifty back (lib/game/buildings.ts, `buildingHeal`).
   * Everything else it might be standing in gives nothing.
   */
  turnStarted(pig: Pig): void
  /** Whatever the pig is standing in, gone — a pig that just died, or a battle
   * being torn down. */
  clear(pig?: Pig): void
}

export function createIndoors(objects: readonly MapObject[], emit: Emit): Indoors {
  const buildings: Building[] = []
  for (const object of objects) {
    // A building first, then a vehicle: the two name lists do not overlap, and
    // the exe's own loader asks the same question in the same order (0x4a58f6
    // takes name-table entries 1..6 as buildings; everything else falls
    // through).
    const built = buildingKind(object.name)
    const driven = built === null ? vehicleKind(object.name) : null
    if (built === null && driven === null) continue
    buildings.push({
      id: object.id,
      mount: built === null ? 'vehicle' : 'building',
      kind: built ?? driven!,
      box: boxOf(object),
      // The constructor copies the carrier's own angle, which starts at
      // nothing (`objects/barrels.md`, 0x43E6BB).
      tilt: 0
    })
  }
  const byId = new Map(buildings.map((one) => [one.id, one]))
  /** Where each pig inside came from, by pig id. */
  const held = new Map<number, Doorstep>()

  const countIn = (id: number): number => {
    let n = 0
    for (const step of held.values()) if (step.building === id) n++
    return n
  }

  /**
   * How far this pig is from the building's own footprint, on the flat.
   *
   * In the box's OWN frame, so a shelter turned three quarters round is the same
   * test as one that is not — the same reduction `obstacles.ts` makes.
   */
  const gapTo = (building: Building, pig: Pig): number => {
    const box = building.box
    const dx = pig.position.x - box.x
    const dz = pig.position.z - box.z
    const cos = Math.cos(box.turn)
    const sin = Math.sin(box.turn)
    const local = { x: dx * cos - dz * sin, z: dx * sin + dz * cos }
    return Math.max(
      Math.abs(local.x) - box.halfX,
      Math.abs(local.z) - box.halfZ
    )
  }

  const insideOf = (pig: Pig): Building | null => {
    const step = held.get(pig.id)
    return step ? (byId.get(step.building) ?? null) : null
  }

  return {
    all: () => buildings,
    occupants: countIn,
    inside: insideOf,
    reachable(pig) {
      if (held.has(pig.id)) return null
      let best: Building | null = null
      let nearest = ENTER_REACH
      for (const building of buildings) {
        if (countIn(building.id) >= mountRoom(building.mount, building.kind)) continue
        const gap = gapTo(building, pig)
        if (gap > nearest) continue
        nearest = gap
        best = building
      }
      return best
    },
    enter(pig, footing) {
      const building = this.reachable(pig)
      if (!building) return false
      held.set(pig.id, { building: building.id, footing: copyLocomotion(footing) })
      // Into the middle of it, where the glide aimed him. He is not drawn from
      // here, so where exactly hardly shows —
      // but the CAMERA still watches this point, and the middle is what reads as
      // "he is in there".
      pig.position.x = building.box.x
      pig.position.z = building.box.z
      emit({ kind: 'wentIn', pig: pig.id, building: building.id })
      return true
    },
    board(pig, building, footing) {
      if (held.has(pig.id)) return false
      if (countIn(building.id) >= mountRoom(building.mount, building.kind)) return false
      held.set(pig.id, { building: building.id, footing: copyLocomotion(footing) })
      pig.position.x = building.box.x
      pig.position.z = building.box.z
      emit({ kind: 'wentIn', pig: pig.id, building: building.id })
      return true
    },
    driveTo(building, x, z, turn, everyone) {
      building.box.x = x
      building.box.z = z
      building.box.turn = turn
      for (const rider of everyone) {
        const step = held.get(rider.id)
        if (!step || step.building !== building.id) continue
        rider.position.x = x
        rider.position.z = z
      }
    },
    leave(pig) {
      const step = held.get(pig.id)
      if (!step) return null
      held.delete(pig.id)
      pig.position.x = step.footing.x
      pig.position.y = step.footing.y
      pig.position.z = step.footing.z
      pig.heading = step.footing.heading
      emit({ kind: 'cameOut', pig: pig.id, building: step.building })
      return step.footing
    },
    turnStarted(pig) {
      const building = this.inside(pig)
      if (!building) return
      const worth = mountHeal(building.mount, building.kind)
      if (worth === 'none') return
      // `deficit = [pig+0x3B8] - [pig+0x4C]` (0x470354), the pig's own ceiling
      // less what it has left. A pig already topped up is healed by nothing,
      // and the exe's two `jl` guards say the same: a deficit under zero is
      // not a wound to close.
      const deficit = maxHealthFor(pig.pigClass) - pig.health
      const amount = worth === 'full' ? deficit : Math.min(deficit, TENT_BOOST)
      if (amount <= 0) return
      heal(pig, amount)
      // The same `healed` beat a crate and the healing hands ride — the number
      // over the head and the sigh under it (lib/game/damage.ts,
      // audio/battleAudio.ts) — because from the outside this IS one.
      emit({
        kind: 'healed',
        at: { x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z },
        amount,
        pig: pig.id
      })
    },
    clear(pig) {
      if (pig) held.delete(pig.id)
      else held.clear()
    }
  }
}

/**
 * **What the skill menu offers this pig.**
 *
 * Outside, what it is carrying — the menu adds SKIP TURN itself, since a pig with
 * empty hands still has that (`ui/skillMenu.ts`). Inside a building, the
 * building's own list instead, which for a SHELTER is nothing at all: so the menu
 * comes up with one entry in it and that entry is SKIP TURN.
 */
export const choosableIn = (
  carrying: readonly { skill: number; amount: number }[],
  inside: Building | null
): { skill: number; amount: number }[] =>
  inside === null
    ? [...carrying]
    : mountSkills(inside.mount, inside.kind).map((skill) => ({ skill, amount: -1 }))
