// WHO LAYS WHICH TRAIL: the projectile kinds and the trail effect each one
// carries (lib/game/trail.ts), where it hangs and when it is made.
//
// Read in `weapons/fire/constructor-other-switch.md` § The update's
// once-only effect map (the disasm repo; its proof script
// `weapons/fire/update-effect-map.py` asserts the table). Three places hang a
// trail on a projectile:
//
// - the UPDATE's once-only dispatch, which takes the kind straight through
//   the byte map at 0x436D68 (kinds 0..54, 0x436755..0x436760) into the
//   seventeen arms at 0x436D24, on the projectile's second counted frame
//   (`TrailHang.made` false; lib/game/trailHang.ts);
// - the CONSTRUCTOR's arm 0x43247B, which hangs 0x15 at offset zero on the
//   whole grenade family, kinds 24..33 and 37, as it is made
//   (`weapons/fire/grenade-trail-and-friction.md`);
// - the MINE SHELL's destructor, which hangs 0x14 on each of its five
//   children, kind 38, as it makes them (0x434A99, 0x434BBD;
//   `weapons/cluster.md` § 40 ARTILLERY CLUSTER).
//
// A pack let go carries 0x14 too, hung by the let-go (0x435E1B,
// `weapons/jetpack-doused.md`): `PACK_TRAIL`.
//
// Pure.

import { MINE_LAYER } from './grenade'
import type { Lobbed } from './grenade'
import type { Projectile } from './projectile'
import { TrailId } from './trail'

/** How a trail hangs on what carries it. */
export interface TrailHang {
  effect: TrailId
  /** How far behind it hangs along the way its carrier flies, exe units: the
   * offset (0, −behind, 0) turned by the carrier's matrix (0x4367DE, the
   * rotate argument 1 at 0x4367D4). Zero: at the carrier itself. */
  behind: number
  /** Made with its carrier — by the constructor, a destructor or the
   * let-go — rather than on its second counted frame by the update. */
  made: boolean
}

/** 0x4367AD's offset: (0, −0xC8, 0), turned (`weapons/fire/rocket-trail.md`
 * § Where 0x4367AD hangs its 0x14). */
export const MISSILE_TRAIL_BEHIND = 0xc8

/** The update's map at 0x436D68, kind → slot, kinds 0..54. */
export const TRAIL_SLOTS: readonly number[] = [
  0, 0, 16, 16, 16, 1, 1, 1, 1, 1, 1, 2, 3, 3, 3, 3, 3, 3, 4, 4, 16, 16, 16, 5, 16, 16, 16, 16, 16, 16, 16, 16, 16, 16,
  6, 6, 7, 16, 16, 16, 16, 16, 8, 16, 9, 10, 11, 16, 12, 12, 13, 14, 16, 16, 15
]

/** What each of the seventeen arms at 0x436D24 hangs, by slot: the effect
 * id each pushes last before the shared tail (0x4367A6, 0x4367E5, 0x436825,
 * 0x436865, 0x43689E, 0x4368E3), or none for slot 16, the exit 0x4368F5. */
const SLOT_HANGS: readonly (TrailHang | null)[] = (() => {
  const at = (effect: TrailId): TrailHang => ({ effect, behind: 0, made: false })
  const rocket = at(TrailId.Rocket) // 0x43676D
  const missile: TrailHang = { effect: TrailId.Rocket, behind: MISSILE_TRAIL_BEHIND, made: false } // 0x4367AD
  const burst = at(TrailId.Burst) // 0x4367EC
  const grenade = at(TrailId.Grenade) // 0x43682C
  const shotgun = at(TrailId.Shotgun) // 0x436869
  const flame = at(TrailId.Flame) // 0x4368A2
  return [rocket, rocket, burst, grenade, shotgun, flame, missile, grenade, rocket, grenade, flame, missile, rocket, burst, rocket, grenade, null]
})()

/** The grenade family, which the constructor's arm 0x43247B gives 0x15. */
const GRENADE_FAMILY: ReadonlySet<Projectile['kind']> = new Set([24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37])

/** The slot the update's map gives a kind, or the exit's 16 for one past
 * its 55 bytes (`ja` at 0x436755). */
export const trailSlot = (kind: Projectile['kind']): number => TRAIL_SLOTS[kind] ?? 16

/** The trail a projectile carries for its kind alone, or null for none. */
export function trailOf(kind: Projectile['kind']): TrailHang | null {
  if (GRENADE_FAMILY.has(kind)) return { effect: TrailId.Grenade, behind: 0, made: true }
  return SLOT_HANGS[trailSlot(kind)]
}

/**
 * …and what a LOB of this kind carries: its kind's, but for the MINE SHELL's
 * children, which the shell's own destructor gives 0x14. They are kind 38 like
 * a MINE out of a hand, which carries none: the update's map sends kind 38 to
 * the exit and the lay arm hangs nothing (0x47B2C8..0x47B3AC).
 */
export const lobTrail = (skill: Lobbed['skill'], kind: Projectile['kind']): TrailHang | null =>
  skill === MINE_LAYER ? { effect: TrailId.Rocket, behind: 0, made: true } : trailOf(kind)

/** A pack let go: 0x14 at offset zero, hung by the let-go itself
 * (0x435E1B). */
export const PACK_TRAIL: TrailHang = { effect: TrailId.Rocket, behind: 0, made: true }
