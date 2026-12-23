// VEHICLES — the other thing a pig climbs into.
//
// A different exe class from a building and it says so in one byte: the
// constructor at 0x499870 stamps `[this+0x38] = 0x1358` where a BUILDING is
// 0x1359 (lib/game/buildings.ts). The entry code tells them apart on exactly
// that and nothing else — `cmp eax, 0x1358` at 0x47d730 — and then does the
// same thing to the pig either way: hide it, still it, hang it off the thing's
// occupant list, and set its state to **3** for a vehicle where a building is
// **4**.
//
// So most of getting in is shared, and `indoors.ts` holds both. What is NOT
// shared is here: which names are vehicles, how much they take, how many they
// hold, and which of them has a gun.
//
// Driving and ramming are `drive.ts` and `ram.ts`; the carrier's EJECT is
// `ejectPig.ts`. What is here is the half a parked tank already is: **a mount
// you get into and shoot from**, which is the pillbox's own machinery with a
// different table behind it.
//
// Pure data, no state. Game space, Y-down.

import { UNLIMITED } from './inventory'
import type { Slot } from './inventory'
import { SKILL } from './skills'

/**
 * The exe's VEHICLES group, in its own order — object name table 0x4D9680,
 * entries **445..451**, and the KIND is the offset into that run: the runtime
 * spawner at 0x470430 takes a kind and makes object `kind + 0x1BD`, and the
 * constructor turns it back with `[this+0xa4] = objectId − 0x1BD`.
 *
 * What the shipped campaign actually places, measured over all 61 POGs:
 * **six TANKs on OASIS**, **two CARRYs on SNAKE**, **one AMLAUNCH on BAY**.
 * AM_TANK exists only on the six `GEN*` templates; **BOAT, AIRSHIP1 and PP1
 * are on no map at all**. The last two are not scenery — they are what an AIR
 * STRIKE spawns to fly the bomb in (0x470430 with kind 5), which is why their
 * health is one point rather than a hundred and fifty.
 */
export const VEHICLE_NAMES = [
  'AMLAUNCH',
  'AM_TANK',
  'BOAT',
  'TANK',
  'CARRY',
  'AIRSHIP1',
  'PP1'
] as const

/** The kind a POG record's model name names, or null when it is not one. */
export function vehicleKind(name: string): number | null {
  const at = VEHICLE_NAMES.indexOf(name.toUpperCase() as (typeof VEHICLE_NAMES)[number])
  return at < 0 ? null : at
}

/**
 * **The vehicle table, 0x4D94A0 — twelve bytes a kind, and nothing had read
 * it.** The constructor takes two of the three, at twelve bytes a kind
 * (0x499916): the first is the vehicle's health in 128ths (0x49991d), the
 * second the number below (0x499930) (objects/vehicle-kinds.md § The stat
 * table).
 *
 * The second column is the CAPACITY, and the proof is not in the exe alone —
 * it is the manual meeting the exe. Ten for AMLAUNCH and CARRY, one for
 * everything else; and the manual's own line is "the troop **carriers** can be
 * handy for picking up a group of your chums". The two kinds that hold ten are
 * exactly the two the ram switch at 0x478580 sends to a DIFFERENT arm from the
 * three that knock a pig flying.
 *
 * The third column is 30 on all seven, so it separates nothing and is not
 * named here. `[gap]` — 0x499aaa and 0x499ac2 read it, into the physics body.
 */
const VEHICLE_ROW: readonly (readonly [number, number])[] = [
  [19200, 10], // 0 AMLAUNCH
  [19200, 1], // 1 AM_TANK
  [19200, 1], // 2 BOAT
  [19200, 1], // 3 TANK
  [19200, 10], // 4 CARRY
  [128, 1], // 5 AIRSHIP1
  [128, 1] // 6 PP1
]

/**
 * What one takes before it is wrecked, in the engine's 128ths — **a hundred
 * and fifty points** for everything that stands on the ground, which is half
 * again what the toughest building takes (the BIG_GUN's 200 is the only thing
 * above it).
 *
 * Applied by lib/game/hullDamage.ts (`hullHealthOf`), and what happens when it
 * runs out is lib/game/hullWreck.ts — the manual's "it's best to abandon a
 * vehicle before it is destroyed. Its death throes can cause you a large amount
 * of damage."
 */
export const vehicleHealth = (kind: number): number => VEHICLE_ROW[kind]?.[0] ?? 0

/** How many pigs fit — ten in a carrier, one in everything else. */
export const vehicleRoom = (kind: number): number => VEHICLE_ROW[kind]?.[1] ?? 1

/**
 * **The three tank weapons**, and which kinds have them is read the same way
 * the pillbox's pair was: by which kinds have a barrel that MOVES.
 *
 * `Vehicle::ChangeAim` (0x49b6e0) is the mirror of the building's, and its
 * clamp is a two-way switch on `[veh+0xa4]`, the kind (objects/vehicle-turret.md
 * § The turret): kind 1, AM_TANK (0x49b72f), and kind 3, TANK (0x49b732),
 * get a maximum elevation; every other kind gets 0 (0x49b737); and the range is
 * always from level up to that maximum.
 *
 * So **AM_TANK and TANK elevate and nothing else does** — a CARRY is transport
 * and a BOAT is a hull. The three skills are the icon names' own claim as well:
 * `tankairb`, `tankbazo`, `tankmort` (lib/game/skills.ts, `SKILL_ICON`).
 *
 * **But no tank has all three.** `[exe]` the constructor fills a two-slot
 * magazine at `[veh+0x84]` on the kind, `skills/crate-makers.md` § The
 * vehicles' magazines and `skills/menu.md` § A vehicle's magazine:
 *
 * - kind 3 TANK (0x499B09): 47 TANK AIRBURST with ONE round, 48 TANK BAZOOKA
 *   unlimited;
 * - kind 1 AM_TANK (0x499B90): 48 unlimited, 49 TANK MORTAR with ONE round.
 *
 * Unlimited is the constructor's −1 (`ebp`, set at 0x4999EC). The rounds are
 * the VEHICLE's, not the pig's, so they outlast whoever is inside: each
 * mount carries its own copy (lib/game/indoors.ts, `Building.magazine`).
 *
 * **The two carriers offer 62 EJECT PIG**, and nothing else: `[exe]` the
 * constructor fills the first cell of kinds 0 and 4 with {62, 0} (0x499C15,
 * 0x499C1F) and sets the count to one (0x499C27), `skills/menu.md` § A
 * vehicle's magazine. It is no weapon — `Pig::Shoot`'s fire table stops at 61 —
 * and what it does is `ejectPig.ts`; its amount is kept at the passengers by
 * `ejectAmount`, not by this table.
 *
 * BOAT, AIRSHIP1 and PP1 get no magazine at all, so a pig that boards a
 * skills' airship (lib/game/flyingMounts.ts) has none of its own to fire.
 */
const VEHICLE_MAGAZINE: readonly (readonly Slot[])[] = [
  [{ skill: SKILL.EJECT_PIG, amount: 0 }], // 0 AMLAUNCH — a carrier
  [
    { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED },
    { skill: SKILL.TANK_MORTAR, amount: 1 }
  ], // 1 AM_TANK
  [], // 2 BOAT
  [
    { skill: SKILL.TANK_AIRBURST, amount: 1 },
    { skill: SKILL.TANK_BAZOOKA, amount: UNLIMITED }
  ], // 3 TANK
  [{ skill: SKILL.EJECT_PIG, amount: 0 }], // 4 CARRY — a carrier
  [], // 5 AIRSHIP1
  [] // 6 PP1
]

/** A fresh, full magazine for a vehicle of this kind, in the exe's cell order. */
export const vehicleMagazine = (kind: number): Slot[] =>
  (VEHICLE_MAGAZINE[kind] ?? []).map((slot) => ({ ...slot }))

/** The skills a vehicle of this kind offers, full or not. */
export const vehicleSkills = (kind: number): number[] =>
  vehicleMagazine(kind).map((slot) => slot.skill)

/**
 * How far the TURRET elevates, in the 4096-unit circle — `[0, 0x400]` for the
 * two tanks and nothing for the rest (0x49b740..0x49b75c).
 *
 * **A turret reaches twice as high as a pillbox's barrel**: ninety degrees
 * against forty-five. And like the pillbox's it only goes UP — the minimum is
 * a hard zero, so a tank cannot shoot downhill at all.
 */
const TURRET_RANGE: readonly (readonly [number, number] | null)[] = [
  null, // 0 AMLAUNCH
  [0, 1024], // 1 AM_TANK
  null, // 2 BOAT
  [0, 1024], // 3 TANK
  null, // 4 CARRY
  null, // 5 AIRSHIP1
  null // 6 PP1
]

export const turretRange = (kind: number): readonly [number, number] | null =>
  TURRET_RANGE[kind] ?? null

/**
 * **Which vehicles KNOCK what they drive into, and which pick it up.**
 *
 * Not built — driving is not built — but it is read, and it is the cleanest
 * split in the class. `Pig::OnHit`'s arm for a body of type 0x1358 (0x478061)
 * refuses unless the pig hit is not the driver, the driver is in THIS vehicle,
 * and `[veh+0xc0]` — the motion register — is non-zero, i.e. **a parked
 * vehicle never touches anybody**. Then it switches on the kind through the
 * five-entry table at 0x478580 (movement/pig-onhit.md, objects/vehicle-ram.md):
 * AMLAUNCH and CARRY go to the arm at 0x4781f3, AM_TANK, BOAT and TANK to the
 * one at 0x4780bb.
 *
 * The two carriers take one arm and the three fighting vehicles the other, and
 * the manual says which is which: "be careful who you drive into when you are
 * in a tank… it'll give them a nasty knock", against "just drive into one of
 * your team-mates and he will oblige by jumping in with you".
 */
export const vehicleCarries = (kind: number): boolean => vehicleRoom(kind) > 1

/**
 * **One kind's box, as three half-extents in world units.**
 *
 * `along` is the hull's own x — the axis the drive moves it along (0x49BB04) and
 * the model's long one — `across` its z, `up` the vertical.
 */
export interface HullShape {
  along: number
  up: number
  across: number
}

/**
 * `[exe]` objects/vehicle-collision.md § The body and its box: the three
 * half-extents each kind's resize leaves on its collider (the jump table at
 * 0x499EFC; the sizes are halved by 0x405650 into `[shape+0x20..+0x28]`).
 *
 * World units as read: the five ground probes use the same three numbers and
 * add them to the hull's world position (0x49E4D4), and a TANK's 192 across
 * matches its drawn half-width, about 188 (`objects/barrels.py`, quoted in the
 * note: z −375..378 as stored, which is twice the drawn size), and its
 * record's own box, 384 wide.
 * Indexed by the vehicle kind, the place in `VEHICLE_NAMES`.
 */
export const HULL_SHAPES: readonly HullShape[] = [
  { along: 384, up: 192, across: 192 }, // 0 AMLAUNCH, 0x499CBF
  { along: 320, up: 192, across: 192 }, // 1 AM_TANK, 0x499CE0
  { along: 512, up: 192, across: 256 }, // 2 BOAT, 0x499D01
  { along: 352, up: 192, across: 192 }, // 3 TANK, 0x499D1F
  { along: 384, up: 192, across: 256 }, // 4 CARRY, 0x499D3D
  { along: 1024, up: 1024, across: 1024 }, // 5 AIRSHIP1, 0x499D5B
  { along: 384, up: 256, across: 512 } // 6 PP1, 0x499D79
]
