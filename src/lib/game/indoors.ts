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

import { TENT_BOOST, buildingKind } from './buildings'
import { SCAN_RANGE, inReach, scanDistance } from './doorScan'
import { hangHeading, seatHeading } from './doorway'
import { mountHeal, mountMagazine, mountRoom } from './mounts'
import { mountCentre } from './mountCentre'
import type { MountClass } from './mounts'
import { vehicleKind } from './vehicles'
import type { HullFlight } from './hullFlight'
import { flies, levelLean } from './hullLean'
import type { HullLean } from './hullLean'
import { ejectAmount } from './ejectPig'
import type { Slot } from './inventory'
import { SKILL } from './skills'
import { heal, maxHealthFor } from './health'
import { originY } from './body'
import { copyLocomotion } from './locomotion'
import type { LocomotionState } from './locomotion'
import { boxOf } from './obstacles'
import { PIG_HALF } from './pigBox'
import type { Point } from './pose'
import type { Obstacle, ObstaclePose } from './obstacles'
import type { MapObject } from '../formats/pog'
import type { Pig } from './game'
import type { Emit } from './events'
import type { MotorAxis } from './gunMotor'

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
  /**
   * How its hull leans with the ground under it (lib/game/hullLean.ts) — level
   * for a building and for the two flyers, which never lean.
   *
   * **The mount's**: `[exe]` the vehicle's own rotation, turned by 0x49E610
   * (`objects/vehicle-collision.md` § Setting the hull down).
   */
  lean: HullLean
  /**
   * Whether its hull's last contact gather met the ground — a corner of its
   * box at or under it (lib/game/hullGround.ts) — and no other body: the gate
   * of the water sink (lib/game/hullWater.ts). Written by every
   * gather the remake runs: a frame it is driven (lib/game/battle/hull.ts) and
   * a frame it settles (lib/game/battle/lean.ts); kept unchanged while it is
   * parked. Meaningless for a building and for the two flyers.
   *
   * **The mount's**: `[exe]` `[veh+0x105]`, written 0 by the gather 0x49E270
   * (0x49E28D) and 1 on a ground record (0x49E337), the gather stopping at the
   * first record that is not the ground (0x49E335 → 0x49E351)
   * (`objects/hull-wake.md` § `[veh+0x105]` when it goes back to sleep).
   */
  onGround: boolean
  /**
   * Its hull's flight while a pig walking home has it in the air, or null while
   * it stands (lib/game/hullFlight.ts, lib/game/battle/toss.ts). `[exe]` the
   * body on the world's awake list, `[body+0x84]`: the update runs the airborne
   * arm and none of the drive, the settle or the water (0x49A86D → 0x49A873,
   * `objects/hull-wake.md`).
   */
  flight: HullFlight | null
  /**
   * Its own rounds, cell by cell — what the skill menu lists inside it and
   * what a shot fired from its seat is paid out of (lib/game/magazine.ts).
   *
   * **The mount's, not the pig's**: `[exe]` the constructor fills it at
   * `[+0x84]` once (`skills/menu.md` § A vehicle's magazine, 0x499AF9..0x499C27;
   * § A building's magazine), so a round fired is gone for every pig that
   * climbs in after, for the rest of the battle.
   */
  magazine: Slot[]
  /**
   * Which of its motors' keys are up this exe frame: the turn's or the aim's
   * (lib/game/gunMotor.ts). Raised by the battle's turn and tilt
   * (lib/game/battle/gun.ts), cleared once the motor has read them.
   *
   * **The mount's**: `[exe]` a building's `[+0xEC]`, the bits 0x0F raised by
   * its turn (0x4402F2) and 0x30 by `Building::ChangeAim` (0x44025C), cleared
   * at the end of its update (0x43FDC7) (`objects/buildings.md` § The motor).
   * Never raised on a vehicle, whose own keys are `[veh+0xC0]`.
   */
  motorKeys: Set<MotorAxis>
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
  /** Where the pig's body hangs, for one that climbed to a flying airship, which
   * never seats it (0x49A490; `objects/airship-boarding.md`); null in a mount
   * that does. */
  hangsAt: Point | null
  /**
   * What became of one that DIED in here, null while it lives. The entry stays,
   * after the mount itself has broken too, because its body stays out of the
   * physics and unseen as a living one's in a mount is (`holdsBody`), until
   * something brings the pig back (`Indoors.clear`).
   */
  dead: {
    /** Its body: where the last seat left it. A mount seats only the pigs of its
     * list in state 3 or 4 (0x49A59B..0x49A5A2, 0x4400CE), so it carries a dead
     * one nowhere. */
    body: Point
    /** Whether `[pig+0x170]` still names the mount, and the mount's list still
     * holds it: a departed side's pig (0x499170..0x499198), not one that was
     * killed (0x467D7E). */
    listed: boolean
  } | null
}

/**
 * One node of a mount's OCCUPANT LIST, `[+0x80]` (node `+0` the pig): kept on
 * the mount, not on the pig, because the two can disagree — a pig that goes
 * from a building straight into a vehicle stays on the building's list
 * (`objects/building-to-vehicle.md` § Every reader of the building's list).
 */
interface Occupant {
  pig: Pig['id']
  /** Whose side the pig fights for: a mount is HELD by the side of the first pig
   * in it (0x43F910, `objects/door-scan.md`). */
  side: number
}

/**
 * **The pig's own door scan**, `[pig+0x314]` and `[pig+0x310]` — what the
 * computer's arms read (lib/game/boardArm.ts). Null for none.
 */
export interface DoorScan {
  building: Building['id'] | null
  vehicle: Building['id'] | null
}

/** A pig a broken mount's finish puts out, and where it is now: the putter-out
 * acts on whatever `[pig+0x170]` is now (0x46A5BA..0x46A5E3). */
export interface PutOut {
  pig: Pig['id']
  /** It sits in the broken mount. */
  seated: boolean
  /** …or in another mount, whose place it is put out from; or hanging where an
   * airship was, or dead inside a mount, and then the place is its own body's;
   * null on foot or seated. */
  mount: Point | null
}

/** The vehicle kind the vehicle scan skips before anything else, 6, PP1
 * (0x46C742, `objects/door-scan.md`). */
const UNSCANNED_VEHICLE = 6

export interface Indoors {
  /** Every building on the map, in record order. The airships in the air are not
   * among them (`mount`). */
  all(): readonly Building[]
  /** The mount by this id, an airship in the air included
   * (lib/game/flyingMounts.ts), or null when it is gone. */
  mount(id: Building['id']): Building | null
  /**
   * The one this pig could get into from where it stands, or null: the exe's door
   * scan (lib/game/doorScan.ts) — the nearest in reach, not full, and not held by
   * another side.
   *
   * **An AIRSHIP in the air is the one the pig's own scan last named**
   * (`doorScan`), wherever it has flown since: the press takes `[pig+0x310]` as
   * it stands and tests nothing (0x492F3D, 0x469F7F..0x469FB4), and an airship is
   * the one mount that leaves while the pig stands still.
   */
  reachable(pig: Pig): Building | null
  /**
   * **The pig's own door scan as the exe keeps it** (`objects/door-scan.md`;
   * `objects/building-to-vehicle.md` § The scan does not run again while the pig
   * sits): the building scan and the vehicle scan, each the nearest in reach, run
   * only when the pig's place made whole has changed since the last scan — or, on
   * foot, its facing, which a turn raises the move byte for (0x46AF86) — and
   * otherwise both answers kept (0x46D906..0x46D965). A seated pig moves only with
   * its mount, so its scan is the one it last made getting in. With both found the
   * building is kept only when strictly nearer (0x46DB45..0x46DB55). Asked for the
   * acting computer pig (lib/game/battle/machineFacts.ts).
   */
  doorScan(pig: Pig): DoorScan
  /**
   * **The pig carried by a door's glide**, in or out, which runs no scan: the
   * glide moves its body and the world step rewrites the words the gate compares
   * (0x4A89C0..0x4A8ACB) before the pig's next update reads them (0x46D938,
   * 0x46D961). So the answers stay the press's.
   */
  carried(pig: Pig): void
  /**
   * **The door IN's first frame: the pig onto the mount's list**, before its
   * climb has begun. `[exe]` the building IN arm writes `[pig+0x170]` and calls
   * `Building::AddOccupant` at its start (0x46A2BB, 0x46A2C1), the vehicle IN arm
   * the vehicle's adder (0x469FB4, 0x469FBA); the pig is in only when the clip's
   * end takes it in (`settle`). So for the whole climb the mount counts it, is
   * held by its side, and a BIG_GUN or a TENT_S is full (`objects/climb-hit.md`
   * § Going in, the pig is already on the list).
   */
  list(pig: Pig, mount: Building): void
  /**
   * **The clip's end taking the pig in**: the toggle's IN half, which writes the
   * state and seats the pig through `[pig+0x170]` and adds nothing to the list
   * (building 0x47CB5B..0x47CB9B, vehicle 0x47CAB0; `objects/climb-thrown.md`
   * § The climb goes on). A pig already in a building keeps the footing it went
   * into that one from, and stays on its list (`goIn`).
   *
   * **A flying airship seats nobody** (`flies`): the pig stays where the climb
   * left it, handed the hull's object angle (0x47CAE4), which is its flight's
   * heading negated (0x49CE1C), so it faces the mirrored way: under an airship
   * flying along −z it faces +z (`hangHeading`). The airship flies on without it.
   */
  settle(pig: Pig, mount: Building, footing: LocomotionState): void
  /**
   * **A door IN onto a named mount, whole**: `list` and `settle` at once, the arm
   * 0x469F21's way: no test of distance, room or side
   * (`objects/building-to-vehicle.md` § What the IN arm does with a pig that is in
   * a building). A pig already in a building goes on WITHOUT leaving its list (an
   * exe defect, docs/facts/exe-fixes.md), and keeps the footing it went into the
   * building from.
   */
  goIn(pig: Pig, mount: Building, footing: LocomotionState): void
  /** Which building this pig is in, or null: a pig killed in one is inside
   * nothing from then on (0x467D7E). */
  inside(pig: Pig): Building | null
  /**
   * **Whether a mount has this pig's body: out of the physics and not drawn**,
   * its shadow neither. One that sits in it, and one that DIED in it, for good:
   * getting in raised bit 0 of `[body+0x44]` and cleared `[pig+0x30]`, and no
   * death writes either back (`damage/dying-inside.md`; the draw loop's gate,
   * 0x44E43E..0x44E4FC). The mount breaking changes nothing for a dead one: the
   * finish puts out its list, which no longer holds it.
   */
  holdsBody(pig: Pig): boolean
  /**
   * **The body's point of a pig inside, or null for one outside**: the body of
   * the mount it is seated in (lib/game/mountCentre.ts). `[exe]` the building's
   * seat 0x4400B0 writes all three axes of the pig's body from the building's
   * (0x440124..0x44018D), and the vehicle's 0x49A490 from the hull's
   * (0x49A5F2..0x49A652): `objects/inside-update.md` § The smoke for a pig
   * inside. `pig.position` keeps the pig's own height, so whatever needs the
   * body of a pig inside asks here. One hanging where an airship was is at its
   * own place, and one that died in here stays where it was seated last, wherever
   * the mount has gone since (`died`).
   */
  seatedAt(pig: Pig): Point | null
  /** Whether this pig hangs in the air where it climbed to a flying airship: in
   * its mount, and seated nowhere (`settle`). */
  hanging(pig: Pig): boolean
  /** How many pigs are in this one. */
  occupants(id: number): number
  /** The side of the pig on its list longest, 0x43F910, or null when it is
   * empty. */
  holder(id: Building['id']): number | null
  /**
   * Who is in this one, by pig id, in the order they got in — the exe's occupant
   * list, which `AddOccupant` appends at its tail (0x49A382..0x49A3A8,
   * `skills/menu.md`). A pig that leaves and comes back is at the end again.
   */
  aboard(id: number): Pig['id'][]
  /**
   * Put the pig in, if it can go: what `reachable` answers. True when it went. The pig is moved to the mount's own middle, which is where the glide
   * in aimed it, and faces the mount's heading (lib/game/doorway.ts, `seatHeading`).
   *
   * `footing` is what it was standing on at the door, kept whole so that
   * leaving can put it back rather than derive a new one.
   */
  enter(pig: Pig, footing: LocomotionState): boolean
  /**
   * Put a pig in a NAMED mount with no test at all: the map loader's own
   * boarding, for a pig that opens the level inside (lib/game/startInside.ts).
   *
   * `[exe]` `objects/getting-inside.md` § The sweep: the loader calls the
   * class's `AddOccupant` (0x43F7F0, 0x49A320) straight, and neither reads the
   * capacity — only the door scan does (0x46CA50) — nor the side. Nothing is
   * announced either: there is no clip and no glide, the pig is simply in.
   */
  seat(pig: Pig, building: Building, footing: LocomotionState): void
  /**
   * **Move a mount.** A VEHICLE drives (lib/game/drive.ts) and a BIG_GUN or a
   * PILLBOX turns where it stands (lib/game/battle/gun.ts), and only its own
   * footprint copy is moved here — the COLLISION world keeps its own
   * and the caller moves that too (`ObstacleField.moveTo`), because a box that
   * drove without re-bucketing would block the tile it was parked in and pass
   * through everything else.
   *
   * Whoever is inside rides along: their position is the hull's, and they face
   * its new heading (`seatIn`). A hull set down lower or higher (a drop, a
   * hill: lib/game/hullSetDown.ts) carries them down or up by as much — `[exe]`
   * the vehicle's per-frame seat puts each pig at the hull's position, every
   * axis (`objects/getting-inside.md` § The angle a pig sits at, 0x49A5F2..
   * 0x49A64D). A dead one does not ride: the seat asks for state 3 or 4.
   */
  driveTo(building: Building, to: ObstaclePose, everyone: readonly Pig[]): void
  /** …and back out, onto the footing it came from — which is handed back, so
   * the battle can stand on it again. Null when the pig was not inside. */
  leave(pig: Pig): LocomotionState | null
  /**
   * **THE TENT PAYS OUT IN THE PIG'S OWN TURN.** Called by the per-turn pass
   * (lib/game/battle/turnPass.ts, which says when), beside the disguise's and
   * the poison's own parts — all three are the same routine in the exe
   * (0x4703A0), and the heal is the FIRST thing in it.
   *
   * A pig that walked into a MASH tent and stayed there is back at full health;
   * a MEDIC tent gives it fifty back (lib/game/buildings.ts, `buildingHeal`).
   * Everything else it might be standing in gives nothing.
   *
   * A pig at its ceiling is healed of nothing, which still cures it when it is
   * `afflicted`, with a status on it; one over its ceiling is not healed at all.
   */
  turnStarted(pig: Pig, afflicted: boolean): void
  /** Whatever the pig is standing in, gone — one an airship takes, a dead one
   * that is back somewhere of its own (lib/game/respawn.ts, lib/game/revival.ts,
   * lib/game/provingDummies.ts), or a battle being torn down. */
  clear(pig?: Pig): void
  /**
   * **A pig DIES in here**: off its own mount's list, one place free again, and
   * inside nothing. `[exe]` the dying arm calls the building's remover for state 4
   * and the vehicle's for state 3 and clears `[pig+0x170]`
   * (0x467D54..0x467D7E), and nothing else does: a pig that dies on foot stays on
   * every list it was left on. Its body stays where the last seat put it, the
   * mount's middle of that moment (`seatedAt`, `damage/dying-inside.md`), and
   * `pig.position` goes there, its feet 160 under the body as any pig's are
   * (0x479860): its dying, its sounds and what it leaves are at the body. A
   * mount it is still listed in puts it out from there (`remove`).
   */
  died(pig: Pig): void
  /**
   * **A departed side's pig is taken off the map in here** (0x499170..0x499198,
   * `objects/dead-pig-put-out.md` § The two deaths that skip the remover): its
   * mount keeps it, on the list and in `[pig+0x170]`, and seats it no more.
   */
  departed(pig: Pig): void
  /**
   * **A building BROKEN**: off the list, so nothing can get into it, turn it or
   * draw it again — and everybody on its occupant list out, in the order they got
   * in, a pig listed twice twice.
   *
   * No door and no doorstep: `[exe]` the building's finish puts each listed pig
   * out (0x43F68F → 0x46A5B0, `objects/buildings.md` § The finish), and where
   * that is, is lib/game/wreck.ts's (`setOutSpot`). A listed pig that has gone on
   * into another mount is taken off THAT one (0x46A5BA..0x46A5E3,
   * `objects/building-to-vehicle.md`); one that died in that other mount is in
   * nothing, and is put out from its body (0x46A5C2, 0x46A5F1). A broken
   * vehicle clears every pig's door scan that names it (0x49A1A0..0x49A1A8).
   * Nothing is announced.
   */
  remove(id: Building['id']): PutOut[]
}

/**
 * @param sideOf which side fields a pig — the exe's `[pig+0x194]`, the team the
 *   door scan compares (0x46CA73).
 * @param flying the airships in the air as the vehicle scan meets them
 *   (lib/game/flyingMounts.ts): on the exe's one vehicle list, and skipped by it
 *   no more than a TANK is (0x46C742). None where no battle flies any.
 */
export function createIndoors(
  objects: readonly MapObject[],
  emit: Emit,
  sideOf: (pig: Pig) => number,
  flying: () => readonly Building[] = () => []
): Indoors {
  const buildings: Building[] = []
  for (const object of objects) {
    // A building first, then a vehicle: the two name lists do not overlap, and
    // the exe's own loader asks the same question in the same order (0x4a58f6
    // takes name-table entries 1..6 as buildings; everything else falls
    // through).
    const built = buildingKind(object.name)
    const driven = built === null ? vehicleKind(object.name) : null
    const kind = built ?? driven
    if (kind === null) continue
    const mount: MountClass = built === null ? 'vehicle' : 'building'
    buildings.push({
      id: object.id,
      mount,
      kind,
      box: boxOf(object),
      // The constructor copies the carrier's own angle, which starts at
      // nothing (`objects/barrels.md`, 0x43E6BB).
      tilt: 0,
      // Level until something leans it (lib/game/hullLean.ts).
      lean: levelLean(),
      // On the ground until a gather says otherwise. The exe's value here is
      // its build gathers' (0x49E200: 0x49E213, 0x49E235, before the first
      // set-down), which the sink never meets: no TANK or CARRY is placed on
      // water it sinks in, on a shipped map or a generated one, so it reaches
      // water only by a drive, whose gathers write the flag first
      // (`objects/hull-water-reach.md`).
      onGround: true,
      // Born asleep (0x4A8D2B).
      flight: null,
      // …and fills its own magazine, full (lib/game/mounts.ts).
      magazine: mountMagazine(mount, kind),
      // No key up: the constructor zeroes `[+0xEC]` (0x43F22D).
      motorKeys: new Set()
    })
  }
  const byId = new Map(buildings.map((one) => [one.id, one]))
  const airshipOf = (id: Building['id']): Building | null => flying().find((one) => one.id === id) ?? null
  const mountOf = (id: Building['id']): Building | null => byId.get(id) ?? airshipOf(id)
  /** Where each pig inside came from, and which mount it is in, `[pig+0x170]`,
   * by pig id. */
  const held = new Map<number, Doorstep>()
  /** Each mount's occupant list `[+0x80]`, head first: `AddOccupant` appends at
   * the tail with no test for a pig already listed (0x43F7F0, 0x43F837..0x43F86B). */
  const lists = new Map<Building['id'], Occupant[]>()
  /** Each pig's door scan and the place it was last run from
   * (`Indoors.doorScan`). */
  const scans = new Map<Pig['id'], { scan: DoorScan; x: number; z: number; heading: number | null }>()

  const listOf = (id: Building['id']): Occupant[] => {
    let list = lists.get(id)
    if (list === undefined) {
      list = []
      lists.set(id, list)
    }
    return list
  }

  const countIn = (id: number): number => listOf(id).length

  /**
   * The side holding this one: the first pig in's, or null when it is empty. The
   * exe answers the head of the occupant list, which `AddOccupant` appends to
   * (0x43F910, 0x43F7F0) — the pig on it longest.
   */
  const holder = (id: number): number | null => {
    const head = listOf(id)[0]
    return head === undefined ? null : head.side
  }

  /** `AddOccupant`, 0x43F7F0 / 0x49A320: onto the tail of the list. */
  const addOccupant = (pig: Pig, id: Building['id']): void => {
    listOf(id).push({ pig: pig.id, side: sideOf(pig) })
  }

  /** The remover 0x43F880 / 0x49A3D0: the first node holding the pig off the
   * list, one off the count (0x43F897..0x43F8DD). */
  const removeOccupant = (pig: Pig['id'], id: Building['id']): void => {
    const list = listOf(id)
    const at = list.findIndex((one) => one.pig === pig)
    if (at >= 0) list.splice(at, 1)
  }

  /**
   * **Seated**: at the mount's own middle, facing its own heading. `[exe]` the
   * mount's update does this to every pig inside, every frame — a building's
   * 0x4400B0 (from 0x43FE43, the angle at 0x4401AB) and a vehicle's 0x49A490 (from
   * 0x49DF50, the angle at 0x49A659), `objects/getting-inside.md` § The angle a pig
   * sits at. The angle the clip's end gave it (0x47CB98, 0x47CAE4) never outlives
   * that. Here a mount moves only through `driveTo`, so seating on the way in and
   * on every move is the same thing.
   *
   * A pig in a building that is still listed in another it left through 60
   * (`goIn`) is seated by both, every frame, and stands where the later of the
   * two in the map's record order puts it (`seatOf`).
   */
  const seatIn = (pig: Pig, building: Building): void => {
    const seat = seatOf(pig, building)
    pig.position.x = seat.box.x
    pig.position.z = seat.box.z
    pig.heading = seatHeading(seat)
  }

  /**
   * **The mount a pig in `building` is seated at as each frame ends.** `[exe]`
   * the building's seat 0x4400B0 seats every pig on its own list that is in a
   * building, with no test of which (0x4400CE), and the world step runs the
   * buildings' updates in the object list's order, which is the POG's record
   * order: the later building's seat is the one left standing
   * (`objects/building-to-vehicle.md` § A pig listed in two buildings;
   * `objects/load-order.md`). `buildings` is in record order (`createIndoors`). A
   * vehicle seats only its own.
   */
  const seatOf = (pig: Pig, building: Building): Building => {
    let last = building
    if (building.mount === 'building') {
      for (const one of buildings) {
        if (one.mount === 'building' && listOf(one.id).some((node) => node.pig === pig.id)) last = one
      }
    }
    return last
  }

  const insideOf = (pig: Pig): Building | null => {
    const step = held.get(pig.id)
    // `[pig+0x170]`, which a death in here cleared and a departure did not.
    if (step === undefined || (step.dead !== null && !step.dead.listed)) return null
    return mountOf(step.building)
  }

  /** Where the body of a pig inside is (`Indoors.seatedAt`). */
  const bodyInside = (pig: Pig): Point | null => {
    const step = held.get(pig.id)
    if (step === undefined) return null
    const own = step.dead === null ? step.hangsAt : step.dead.body
    if (own !== null) return { ...own }
    const mount = mountOf(step.building)
    return mount === null ? null : mountCentre(seatOf(pig, mount))
  }

  /** A pig inside is dead: its body stays where it is seated now. False for one on
   * foot, and for one that was dead in here already. */
  const layDown = (pig: Pig, listed: boolean): boolean => {
    const step = held.get(pig.id)
    if (step === undefined || step.dead !== null) return false
    const body = bodyInside(pig)
    if (body === null) throw new Error(`pig ${pig.id} died in mount ${step.building}, which is off the map`)
    step.dead = { body, listed }
    pig.position = { x: body.x, y: body.y + PIG_HALF[1], z: body.z }
    return true
  }

  /** The pig's own body origin, which is what the exe's position is (0x46C936). */
  const originOf = (pig: Pig): Point => ({ x: pig.position.x, y: originY(pig.position.y, pig.body), z: pig.position.z })

  /**
   * **One pass of the door scan's test** over one mount (0x46CA3A..0x46CB10): its
   * distance when it is a candidate nearer than `nearest`, else null.
   */
  const candidate = (from: Point, heading: number, side: number, building: Building, nearest: number): number | null => {
    const to = mountCentre(building)
    const distance = scanDistance(from, to)
    if (distance >= nearest) return null
    if (countIn(building.id) >= mountRoom(building.mount, building.kind)) return null
    // **HELD BY THE OTHER SIDE**: refused however much room is left
    // (0x46CA6B). Empty, or a friend's, it is not.
    const holding = holder(building.id)
    if (holding !== null && holding !== side) return null
    if (!inReach(from, heading, to)) return null
    return distance
  }

  /** The nearest candidate of one class, and its distance: the building scan
   * 0x46C8F0 or the vehicle scan 0x46C680, which skips a vehicle of kind 6
   * first (0x46C742). */
  const scanOne = (pig: Pig, mount: MountClass): { id: Building['id']; distance: number } | null => {
    const from = originOf(pig)
    const side = sideOf(pig)
    let best: { id: Building['id']; distance: number } | null = null
    for (const building of [...buildings, ...flying()]) {
      if (building.mount !== mount) continue
      if (mount === 'vehicle' && building.kind === UNSCANNED_VEHICLE) continue
      const distance = candidate(from, pig.heading, side, building, best === null ? SCAN_RANGE : best.distance)
      if (distance !== null) best = { id: building.id, distance }
    }
    return best
  }

  return {
    all: () => buildings,
    mount: mountOf,
    occupants: countIn,
    holder,
    aboard: (id) => listOf(id).map((one) => one.pig),
    inside: insideOf,
    holdsBody: (pig) => held.has(pig.id),
    seatedAt: bodyInside,
    hanging: (pig) => (held.get(pig.id)?.hangsAt ?? null) !== null,
    reachable(pig) {
      if (held.has(pig.id)) return null
      const named = scans.get(pig.id)?.scan.vehicle ?? null
      const airship = named === null ? null : airshipOf(named)
      if (airship !== null) return airship
      const from = originOf(pig)
      const side = sideOf(pig)
      let best: Building | null = null
      let nearest = SCAN_RANGE
      for (const building of buildings) {
        const distance = candidate(from, pig.heading, side, building, nearest)
        if (distance === null) continue
        nearest = distance
        best = building
      }
      return best
    },
    doorScan(pig) {
      // The gate 0x46D906..0x46D965: the place made whole against the words the
      // last frame left; on foot the facing too, which `Pig::Turn` raises the
      // move byte for (0x46AF86) and a seated pig never does (0x46AF4C..0x46AF6C).
      const x = Math.trunc(pig.position.x)
      const z = Math.trunc(pig.position.z)
      const heading = held.has(pig.id) ? null : pig.heading
      const kept = scans.get(pig.id)
      const turned = heading !== null && kept !== undefined && kept.heading !== heading
      if (kept !== undefined && kept.x === x && kept.z === z && !turned) return { ...kept.scan }
      const building = scanOne(pig, 'building')
      const vehicle = scanOne(pig, 'vehicle')
      // Both found: the building kept only when strictly nearer (0x46DB45..0x46DB55).
      const both = building !== null && vehicle !== null
      const scan: DoorScan = {
        building: building === null || (both && building.distance >= vehicle.distance) ? null : building.id,
        vehicle: vehicle === null || (both && building.distance < vehicle.distance) ? null : vehicle.id
      }
      scans.set(pig.id, { scan, x, z, heading })
      return { ...scan }
    },
    carried(pig) {
      const kept = scans.get(pig.id)
      if (kept === undefined) return
      kept.x = Math.trunc(pig.position.x)
      kept.z = Math.trunc(pig.position.z)
      kept.heading = pig.heading
    },
    list(pig, mount) {
      // The IN arm appends to the mount's list and calls no remover
      // (0x469FB4..0x469FBA, 0x46A2C1): a building the pig is still in keeps its
      // node.
      addOccupant(pig, mount.id)
    },
    settle(pig, mount, footing) {
      if (mountOf(mount.id) === null) {
        // Broken while the clip ran: there is nothing left to sit in.
        console.warn(`indoors: pig ${pig.id} finished climbing into mount ${mount.id}, which is off the map`)
        return
      }
      const step = held.get(pig.id)
      const hangs = flies(mount)
      held.set(pig.id, {
        building: mount.id,
        footing: step === undefined ? copyLocomotion(footing) : step.footing,
        // The glide takes a pig's place to the mount's body, so where it ends is
        // the body's.
        hangsAt: hangs ? { ...pig.position } : null,
        dead: null
      })
      if (hangs) {
        pig.heading = hangHeading(mount)
        emit({ kind: 'wentIn', pig: pig.id, building: mount.id })
        return
      }
      // Into the middle of it, where the glide aimed him. He is not drawn from
      // here, so where exactly hardly shows —
      // but the CAMERA still watches this point, and the middle is what reads as
      // "he is in there".
      seatIn(pig, mount)
      emit({ kind: 'wentIn', pig: pig.id, building: mount.id })
    },
    goIn(pig, mount, footing) {
      this.list(pig, mount)
      this.settle(pig, mount, footing)
    },
    enter(pig, footing) {
      const building = this.reachable(pig)
      if (!building) return false
      this.goIn(pig, building, footing)
      return true
    },
    seat(pig, building, footing) {
      held.set(pig.id, { building: building.id, footing: copyLocomotion(footing), hangsAt: null, dead: null })
      addOccupant(pig, building.id)
      // At the mount's own middle — where the exe's building update seats an
      // occupant (0x4400B0), and where a carrier's passenger rides.
      seatIn(pig, building)
    },
    driveTo(building, to, everyone) {
      const lowered = to.bottom - building.box.bottom
      building.box.x = to.x
      building.box.z = to.z
      building.box.turn = to.turn
      building.box.top = to.top
      building.box.bottom = to.bottom
      for (const rider of everyone) {
        const step = held.get(rider.id)
        // The seat asks each pig's state (0x49A59B, 0x4400CE): a dead one stays.
        if (!step || step.dead !== null) continue
        if (step.building === building.id) {
          seatIn(rider, building)
          rider.position.y += lowered
          continue
        }
        // In another building and still on this one's list: this seat runs on
        // it too (0x4400CE), and the later one in record order wins.
        const other = byId.get(step.building)
        if (building.mount !== 'building' || other === undefined || other.mount !== 'building') continue
        if (!listOf(building.id).some((node) => node.pig === rider.id)) continue
        seatIn(rider, other)
      }
    },
    leave(pig) {
      const step = held.get(pig.id)
      if (!step) return null
      held.delete(pig.id)
      removeOccupant(pig.id, step.building)
      // One hanging where an airship was goes from there: the vehicle's arm
      // writes no x and no z (lib/game/doorway.ts, `doorwayStart`).
      if (step.hangsAt === null) {
        pig.position.x = step.footing.x
        pig.position.y = step.footing.y
        pig.position.z = step.footing.z
        pig.heading = step.footing.heading
      }
      emit({ kind: 'cameOut', pig: pig.id, building: step.building })
      return step.footing
    },
    turnStarted(pig, afflicted) {
      const building = this.inside(pig)
      if (!building) return
      const worth = mountHeal(building.mount, building.kind)
      if (worth === 'none') return
      // `deficit = [pig+0x3B8] - [pig+0x4C]` (0x470354), the pig's own ceiling
      // less what it has left. Under zero, a pig a health crate took over its
      // ceiling, it is not a wound to close: the two `jl` guards go past the
      // heal (0x47036B, 0x47037A). A deficit of zero goes to `Pig::Heal`, which
      // stops short only with no status on the pig (0x467FDD..0x467FE9): one
      // with a status sighs and is cured (0x4680A6), and no number shows.
      const deficit = maxHealthFor(pig.record) - pig.health
      if (deficit < 0 || (deficit === 0 && !afflicted)) return
      const amount = worth === 'full' ? deficit : Math.min(deficit, TENT_BOOST)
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
      if (pig) {
        const step = held.get(pig.id)
        // One killed in here is off its list already (`died`), and may be on it a
        // second time.
        if (step && (step.dead === null || step.dead.listed)) removeOccupant(pig.id, step.building)
        held.delete(pig.id)
      } else {
        held.clear()
        lists.clear()
      }
    },
    died(pig) {
      const step = held.get(pig.id)
      if (step !== undefined && layDown(pig, false)) removeOccupant(pig.id, step.building)
    },
    departed(pig) {
      layDown(pig, true)
    },
    remove(id) {
      const at = buildings.findIndex((one) => one.id === id)
      const broken = at >= 0 ? buildings[at] : airshipOf(id)
      if (at >= 0) buildings.splice(at, 1)
      byId.delete(id)
      const listed = listOf(id).map((one) => one.pig)
      lists.delete(id)
      const out: PutOut[] = []
      for (const pig of listed) {
        const step = held.get(pig)
        if (step === undefined || out.some((one) => one.pig === pig)) {
          // On foot, or out of this very list once already: no remover, a hop
          // from where it stands (0x46A5E8..0x46A7B1).
          out.push({ pig, seated: false, mount: null })
          continue
        }
        if (step.dead !== null) {
          // Dead in a mount, this one or another: from its body, and off that
          // mount's list only if it was never taken off (0x46A5BA..0x46A5E3).
          if (step.dead.listed) removeOccupant(pig, step.building)
          step.dead.listed = false
          out.push({ pig, seated: false, mount: { ...step.dead.body } })
          continue
        }
        if (step.building === id) {
          held.delete(pig)
          out.push({ pig, seated: step.hangsAt === null, mount: step.hangsAt })
          continue
        }
        // Gone on into another mount: off THAT one, and put out from it
        // (0x46A5BA..0x46A5E3).
        const other = mountOf(step.building)
        removeOccupant(pig, step.building)
        held.delete(pig)
        if (other === null) throw new Error(`pig ${pig} sits in mount ${step.building}, which is off the map`)
        out.push({ pig, seated: false, mount: step.hangsAt ?? mountCentre(other) })
      }
      // One that died in here keeps its entry (`holdsBody`): nobody puts it out,
      // so it stays unseen and out of the physics where it was seated last.
      for (const [pig, step] of held) if (step.building === id && step.dead === null) held.delete(pig)
      // A broken vehicle clears every pig's `[pig+0x310]` that names it
      // (0x49A190, 0x49A1A0..0x49A1A8).
      if (broken !== null && broken.mount === 'vehicle') {
        for (const kept of scans.values()) if (kept.scan.vehicle === id) kept.scan.vehicle = null
      }
      return out
    }
  }
}

/** The pig's own skills a mount's menu still lists (`skills/menu.md`,
 * 0x468DEF..0x468DFC and 0x468EAF..0x468EBE). */
const KEPT_INSIDE: ReadonlySet<Slot['skill']> = new Set([
  SKILL.SPECIAL_OPS,
  SKILL.AIR_STRIKE,
  SKILL.CLUSTER_AIR_STRIKE
])

/**
 * **What the skill menu offers this pig.**
 *
 * Outside, what it is carrying — the menu adds SKIP TURN itself, since a pig with
 * empty hands still has that (`ui/skillMenu.ts`). Inside a building, the
 * building's own list instead, which for a SHELTER is nothing at all: so for a
 * pig with none of 57..59 (below) the menu comes up with one entry in it and
 * that entry is SKIP TURN.
 *
 * Inside, the mount's own MAGAZINE, cell by cell with what is left in it
 * (`skills/menu.md` § The builder, 0x468C26 / 0x468CA0): a TANK's 47 with its
 * one round and 48 unlimited, and after the 47 is fired, 47 at nothing —
 * listed, and refused by SELECT (`ui/skillMenu.ts`, `selectable`).
 *
 * A troop carrier's one cell is 62 EJECT PIG, and its amount is the pigs aboard
 * besides the first (`aboard` counts every pig in it, the asking one included;
 * lib/game/ejectPig.ts).
 *
 * **After the mount's cells, the pig's own 57 SPECIAL OPS, 58 AIR STRIKE and
 * 59 CLUSTER AIR STRIKE**, and nothing else of what it carries (`skills/menu.md`
 * § The builder: in a vehicle or a building the builder skips its first pass
 * and keeps only those three in the other two, 0x468DEF..0x468DFC and
 * 0x468EAF..0x468EBE). Each with its own amount, as on foot: an amount of 0 is
 * listed and SELECT refuses it (0x468DE5 / 0x468EA5, 0x493333).
 *
 * The exe walks the pig's slots twice, the ones not just handed over first and
 * then the ones that were (the slot's `gained`, lib/game/inventory.ts); this
 * list does not order by it yet, so the three follow the pig's slot order — the gap
 * is in docs/facts/vehicles/magazine-and-eject.md, owned by #407.
 */
export const choosableIn = (
  carrying: readonly Slot[],
  inside: Building | null,
  aboard: number
): Slot[] =>
  inside === null
    ? [...carrying]
    : [
        ...inside.magazine.map((cell) => ({
          skill: cell.skill,
          amount: cell.skill === SKILL.EJECT_PIG ? ejectAmount(aboard) : cell.amount
        })),
        ...carrying.filter((slot) => KEPT_INSIDE.has(slot.skill)).map((slot) => ({ ...slot }))
      ]

