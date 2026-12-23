// What a pig that dies on LAND spills besides its boots: up to four crates of
// what it took in the battle.
//
// The death dispatcher's kind-0 block (`damage/remains.md` § Kind 0 only,
// 0x468335), with the body strictly inside ±0x3000 on x and on z
// (0x468362..0x4683DD), walks the pig's slots (0x468453) and makes a crate
// (0x464150 at 0x4684F7, model 0x14) of every slot whose byte +8 is 1
// (0x468477) while the bearing is under 0x1000 (0x46846B). Each holds its
// slot's skill and amount, 0x84 out from the body along the bearing through
// the polar helper 0x44E620 (cos into x, sin into z, each cut toward zero off
// the exe's tables: 132 at bearing 0, 131 at the others), at the body's height and
// turned about the vertical by that bearing (0x4684DA, 0x46444D); the
// bearing moves 0x400 only after a crate is made (0x468504). So the first FOUR
// slots the pig filled in the battle come out, at bearings 0, 0x400, 0x800 and
// 0xC00, and the rest of the inventory is gone with it.
//
// The byte is the slot's `gained` (lib/game/inventory.ts): a crate's or a
// theft's new slot, never the kit. The exe's slots are always in rising skill
// order — the re-sort 0x468F80 runs after the kit copy (0x466D10), every new
// slot (0x4657CE), a theft (0x47C652) and a slot spent to nothing, carrying the
// byte with its slot (0x46906D..0x469070; `skills/shockwave-held.md`) — while
// the remake's keep the order they were filled in. So "the first four in slot
// order" is taken here as the four lowest skills among the marked slots.
//
// Pure: the slots and the body's x and z in, the crates to make out. When it
// runs is the corpse's (lib/game/corpses.ts); where a crate goes on the field
// is the scenery's (lib/game/scenery.ts, `handOut`).

import type { Slot } from './inventory'
import { along } from './targetView'

/** How far out each crate is put: 0x84 (the push at 0x468492). */
export const SPILL_REACH = 0x84
/** The turn between crates: 0x400, a quarter (0x468504). */
export const SPILL_TURN = 0x400
/** The loop makes crates only while the bearing is under this (0x46846B). */
export const SPILL_END = 0x1000
/** The body must lie strictly inside ±this on x and z (0x468362..0x4683DD). */
export const SPILL_BOX = 0x3000

/** One crate the death makes. */
export interface Spilled {
  skill: Slot['skill']
  amount: Slot['amount']
  /** World x and z, the body's whole-number position plus the offset. */
  x: number
  z: number
  /** The exe bearing it lies along and is turned by, in 4096ths. */
  bearing: number
}

/** The test on one axis: the word strictly between −0x3000 and 0x3000. */
const inside = (v: number): boolean => v > -SPILL_BOX && v < SPILL_BOX

/**
 * Whether a land death at (`x`, `z`) leaves anything at all: the body's x and
 * z, each cut to a whole number (0x4AE390), strictly inside ±0x3000. The box
 * guards the WHOLE kind-0 block, the crates and the boots alike — outside it
 * the dispatcher jumps past both to 0x468837 (0x468362, 0x46838B, 0x4683B4,
 * 0x4683DD; `damage/remains.md` § Kind 0 only).
 */
export const insideDropBox = (x: number, z: number): boolean => inside(Math.trunc(x)) && inside(Math.trunc(z))

/**
 * The crates a land death at (`x`, `z`) makes of `slots`, in the order it
 * makes them. The position is cut to whole numbers first, as the dispatcher
 * cuts it (0x4AE390 at 0x468401, 0x468447).
 */
export function spillOf(slots: readonly Slot[], x: number, z: number): Spilled[] {
  if (!insideDropBox(x, z)) return []
  const bx = Math.trunc(x)
  const bz = Math.trunc(z)
  const marked = slots.filter((slot) => slot.gained === true).sort((a, b) => a.skill - b.skill)
  const crates: Spilled[] = []
  let bearing = 0
  for (const slot of marked) {
    if (bearing >= SPILL_END) break
    const out = along(SPILL_REACH, bearing)
    crates.push({ skill: slot.skill, amount: slot.amount, x: bx + out.x, z: bz + out.z, bearing })
    bearing += SPILL_TURN
  }
  return crates
}
