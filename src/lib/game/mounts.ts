// A MOUNT — the one question both halves of "getting inside" answer the same
// way, asked without caring which half it is.
//
// The exe keeps two classes and one door. A BUILDING is body type 0x1359 and a
// VEHICLE 0x1358; the entry code tells them apart with a single compare and
// then treats the pig identically — hidden, stilled, hung off an occupant list
// — differing only in the state it writes (4 against 3) and which class's
// `AddOccupant` it calls. Everything the RULES want to know afterwards is the
// same shape from both sides: how many fit, what it offers to do, how far its
// gun points, and what a turn inside is worth.
//
// So `indoors.ts` holds occupancy for both and asks here, and this file is
// only the dispatch. The tables themselves stay where they were read:
// `buildings.ts` and `vehicles.ts`.

import { barrelRange, buildingHeal, buildingRoom, buildingSkills } from './buildings'
import type { BuildingHeal } from './buildings'
import { turretRange, vehicleMagazine, vehicleRoom, vehicleSkills } from './vehicles'
import { UNLIMITED } from './inventory'
import type { Slot } from './inventory'
import { SKILL } from './skills'

/** Which of the exe's two classes a mount is. */
export type MountClass = 'building' | 'vehicle'

/** How many pigs it holds. */
export const mountRoom = (mount: MountClass, kind: number): number =>
  mount === 'vehicle' ? vehicleRoom(kind) : buildingRoom(kind)

/** What the skill menu offers whoever is inside it. */
export const mountSkills = (mount: MountClass, kind: number): number[] =>
  mount === 'vehicle' ? vehicleSkills(kind) : buildingSkills(kind)

/**
 * A fresh, full magazine for a mount of this class and kind — the cells its
 * constructor fills, with their amounts (lib/game/magazine.ts spends them).
 *
 * A vehicle's carry the exe's amounts (lib/game/vehicles.ts,
 * `vehicleMagazine`). A building's are unlimited here: their amounts are not
 * built yet (the BIG_GUN's shells are #79's; the PILLBOX's three rounds each
 * are `weapons/emplaced.md`, 0x43F439).
 */
export const mountMagazine = (mount: MountClass, kind: number): Slot[] =>
  mount === 'vehicle'
    ? vehicleMagazine(kind)
    : buildingSkills(kind).map((skill) => ({ skill, amount: UNLIMITED }))

/**
 * Whether it puts a weapon in their trotters at all.
 *
 * A troop carrier's one cell is 62 EJECT PIG, which is no weapon: it has no
 * arm in `Pig::Shoot`'s fire table (`skills/menu.md` § 62 EJECT PIG), no barrel
 * and nothing to aim (lib/game/ejectPig.ts).
 */
export const mountArmed = (mount: MountClass, kind: number): boolean =>
  mountSkills(mount, kind).some((skill) => skill !== SKILL.EJECT_PIG)

/**
 * How far its own gun elevates, or null where it has none.
 *
 * The two ranges are read from two mirrored routines — `Building::ChangeAim`
 * (0x4401d0) and `Vehicle::ChangeAim` (0x49b6e0) — which `Pig::ChangeAimAngle`
 * picks between on the pig's state, 4 or 3 (0x46a8a4). **A turret reaches
 * twice as high as a pillbox's barrel and neither can look down**, except the
 * pillbox, which is the only mount in the game with a negative minimum.
 */
export const mountBarrel = (
  mount: MountClass,
  kind: number
): readonly [number, number] | null =>
  mount === 'vehicle' ? turretRange(kind) : barrelRange(kind)

/**
 * What a turn spent inside is worth in health.
 *
 * Only a building ever pays: the heal is `Pig::PerTurn`'s arm for state **4**
 * alone (0x4703b2), so a pig sitting in a vehicle heals nothing whatever the
 * vehicle is. `[exe]`, and it costs nothing to state — a table of six against
 * a constant.
 */
export const mountHeal = (mount: MountClass, kind: number): BuildingHeal =>
  mount === 'vehicle' ? 'none' : buildingHeal(kind)
