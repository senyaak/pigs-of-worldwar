// THE MAP SCRIPT'S POINT TAKEN — the byte `[ai+0x4F8]` and the two re-thinks
// that test it (`ai/scorer-arms.md` § The byte `[ai+0x4F8]`).
//
// The walk of a shot, 0x447A50, writes the byte with the answer of the map
// script's chooser 0x448440 every time it asks it (0x447BDB): set when the
// chooser took the pig's point and the search found a path there, which only
// a game of one player can (0x448484, lib/game/fallbackSpot.ts), clear
// otherwise. A fresh reset clears it (0x444380 with 0, 0x44456A).
//
// What the player sees: a computer pig that walked for its map point, in the
// campaign or a one-player skirmish, does not fire at the end of that walk.
// It thinks again: with a building within 1536 of it, about the buildings
// alone; otherwise with its shots, blows, crates and charges. Kind 0x10000's
// walk toward the target likewise thinks about the buildings alone after it.
// Until either re-think clears it, the byte makes a SHELTER or a tent worth
// having at any health (lib/game/buildingPrice.ts).
//
// On the PC the walk is refused, the chooser never finds its path, and the
// byte is never set: all of this runs only with the walk patch on
// (lib/game/patches.ts).
//
// Pure: the pig and the buildings in, a mask out.

import type { FieldPig, MountFact } from './ai'
import { GIVE_UP_MASK, Kind } from './lister'
import { exeDistance } from './targetPick'

/** 0x44A2C0's reach: a building at 0x600 or nearer (`cmp eax, 0x600`,
 * `jle`, 0x44A2DE..0x44A2E3). */
export const BUILDING_NEAR = 0x600

/**
 * **0x44A2C0** (read whole, 0x44A2C0..0x44A2FE): whether any building of
 * the map's list `[0x51BC00]` stands within 1536 of the pig, by 0x4A8800,
 * whatever its side, health or room.
 */
export const buildingNear = (me: FieldPig, mounts: readonly MountFact[]): boolean =>
  mounts.some((one) => one.mount === 'building' && exeDistance(me, one) <= BUILDING_NEAR)

/**
 * **The shot's re-think with the byte set** (0x445B8D..0x445BD6): 0x80, the
 * buildings alone, with a building near; otherwise 0x2043.
 */
export const shotRethinkMask = (me: FieldPig, mounts: readonly MountFact[]): number =>
  buildingNear(me, mounts) ? Kind.IntoBuilding : GIVE_UP_MASK

/** **Kind 0x10000's re-think with the byte set** (0x4448DB..0x4448F7): the
 * buildings alone. */
export const TARGET_SCRIPT_MASK: number = Kind.IntoBuilding
