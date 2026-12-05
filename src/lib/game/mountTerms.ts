// WHAT THE SCORER READS OF A MOUNT — the terms the prices of getting into and
// out of a building or a vehicle share (`ai/scorer-arms.md` § Kind 0x80,
// § Kind 0x100, § Kind 0x200, § Kind 0x400): a mount's health in points,
// whether its magazine holds a round, and what is left of a price for a pig
// already sitting in something.
//
// The prices themselves are lib/game/buildingPrice.ts (into a building),
// lib/game/vehiclePrice.ts (into a vehicle) and lib/game/leavePrice.ts (out
// of either).
//
// Pure.

import type { Slot } from './inventory'
import type { MountClass } from './mounts'

/** The building or vehicle the acting pig sits in, `[pig+0x170]`, as the
 * scorer reads it. */
export interface Seat {
  /** Its class, the tag `[+0x38]`: 0x1359 a building, else a vehicle. */
  mount: MountClass
  /** Its kind: a building's 1..6, a vehicle's 0..6 (lib/game/indoors.ts). */
  kind: number
  /** `[+0x4C]`, its health in 128ths. */
  health: number
  /** Its cells, `[+0x88]` on, in magazine order. */
  magazine: readonly Slot[]
}

/** A mount's health in points, `[+0x4C]` / 128 to zero (0x4434A2..0x4434AB,
 * 0x443386..0x44338F). */
export const mountPoints = (health: number): number => Math.trunc(Math.trunc(health) / 128)

/** Whether any cell of a magazine has an amount, unlimited included
 * (0x4433B1..0x4433CD, 0x44368F..0x4436AB, 0x44330C..0x443328). */
export const holdsRound = (magazine: readonly Slot[]): boolean => magazine.some((cell) => cell.amount !== 0)

/** A mount whose `[+0x4C]`, raw, is above 25 is standing: a wrecked one is
 * set to 0 (0x443343, 0x443624; `objects/buildings.md` § TakeDamage). */
export const STANDING = 25

/**
 * **The tail of kinds 0x80 and 0x200 for a pig already inside something**
 * (0x4432DF..0x443354, 0x4435D0..0x443632): −250; then in a building, 0 when
 * `halfDown` (kind 0x80's own test, the pig at half its ceiling or under,
 * 0x44332A..0x443339), and 0 when the building holds a round and stands; in a
 * vehicle, 0 when it stands. So a pig in a loaded gun or a whole vehicle is
 * offered no other.
 */
export function seatedTail(price: number, seat: Seat | null, halfDown: boolean): number {
  if (seat === null) return price
  const left = price - 250
  if (seat.mount === 'building') {
    if (halfDown) return 0
    if (!holdsRound(seat.magazine)) return left
  }
  return seat.health > STANDING ? 0 : left
}
