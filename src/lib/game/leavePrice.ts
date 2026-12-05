// THE PRICE OF GETTING OUT — the scorer 0x4423B0's kinds 0x100 and 0x400,
// read whole (`ai/scorer-arms.md` § Kind 0x100, out of a building,
// 0x443375..0x44344F; § Kind 0x400, out of a vehicle, 0x443653..0x4436E7;
// `ai/inside.md` § Kind 0x100, getting out).
//
// Getting out is worth a few thousand for what is wrong with where the pig
// sits, and 0 otherwise. Out of a building: 1000 when it is under 25 points;
// out of an empty gun or pillbox 1000; out of a medic tent 1000 while the pig
// has more than a quarter of its health and −500 at a quarter or under; out of
// a shelter or a plain tent five times its health in points at half its
// health or more. Out of a vehicle: 3000 when it is wrecked, 1000 when it is
// out of rounds, 2000 when the computer's own pigs crowd its target. Asked
// alone — the give-up's re-think with the mask 0x100 or 0x400 — a price of
// exactly 0 becomes 10000. What the player sees is whether the computer
// climbs out.
//
// Pure: the pig and the mount it sits in, a price out.

import type { FieldPig } from './ai'
import { holdsRound, mountPoints } from './mountTerms'
import type { Seat } from './mountTerms'
import { crowd } from './targetPick'

/** What a deed of kind 0x100 or 0x400 is priced with. */
export interface LeaveAsk {
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** The building or vehicle it sits in, the record's `+8`. */
  seat: Seat
  /** The controller's target, `[ai+0x3C4]`, round which kind 0x400 counts. */
  target: FieldPig
  /** The pig list in its order (0x447640 walks it). */
  field: readonly FieldPig[]
  /** The scorer's second argument `[esp+0xFC]`: the think's mask is exactly
   * 0x100 or 0x400 (0x441B7E..0x441B92, 0x441C4E..0x441C66). */
  alone: boolean
}

// The building kinds in the remake's count (lib/game/buildings.ts), the exe's
// `[B+0xD4]` plus one, and the table 0x44409C they switch through.
const BIG_GUN = 1
const M_TENT1 = 2
const M_TENT2 = 3
const PILLBOX = 4
const SHELTER = 5
const TENT_S = 6

/** A price of exactly 0 asked alone is this (0x443F5F). */
export const ALONE_PRICE = 10000

/** The tail both arms end in: asked alone, 0 is 10000 (0x443434..0x44344F,
 * 0x4436CC..0x4436E7). */
const tail = (price: number, alone: boolean): number => (alone && price === 0 ? ALONE_PRICE : price)

/** **The price of kind 0x100**, 0x443375..0x44344F. 0 or less is not kept. */
export function priceLeaveBuilding(ask: LeaveAsk): number {
  const { me, seat } = ask
  if (seat.mount !== 'building') throw new Error('kind 0x100 prices a building the pig sits in')
  // `h` and `c`, the pig's health and ceiling in points (the head's
  // `[esp+0x38]`, `[esp+0x24]`).
  const h = Math.round(me.health * 128) >> 7
  const c = Math.round(me.maxHealth * 128) >> 7
  let price = 0
  // Under 25 points: +1000 (0x443386..0x443397).
  if (mountPoints(seat.health) < 25) price += 1000
  const kind = seat.kind
  if (kind === BIG_GUN || kind === PILLBOX) {
    // No cell with an amount: +1000 (0x4433B1..0x4433DD).
    if (!holdsRound(seat.magazine)) price += 1000
  } else if (kind === M_TENT1 || kind === M_TENT2) {
    // More than a quarter of c: +1000; else −500 (0x4433E2..0x443409).
    price += c * 0.25 < h ? 1000 : -500
  } else if (kind === SHELTER || kind === TENT_S) {
    // At half of c or more: + 5 × h (0x44340E..0x443430).
    if (h >= Math.trunc(c / 2)) price += 5 * h
  }
  return tail(price, ask.alone)
}

/** **The price of kind 0x400**, 0x443653..0x4436E7. Never below 0. */
export function priceLeaveVehicle(ask: LeaveAsk): number {
  const { me, seat } = ask
  if (seat.mount !== 'vehicle') throw new Error('kind 0x400 prices a vehicle the pig sits in')
  let price = 0
  // 0x447640(pig, the target, …, 1), the skill 0 outside the lobbed set so
  // the count alone: n ≤ 0, +2000 (0x443664..0x443687).
  if (crowd(ask.field, me, ask.target) <= 0) price += 2000
  // No cell with an amount: +1000 (0x44368F..0x4436B1).
  if (!holdsRound(seat.magazine)) price += 1000
  // `[V+0x4C]`, raw, under 25: wrecked, +3000 (0x4436B9..0x4436C3).
  if (seat.health < 25) price += 3000
  return tail(price, ask.alone)
}
