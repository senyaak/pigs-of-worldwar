// THE PRICE OF GETTING INTO A VEHICLE — the scorer 0x4423B0's kind 0x200,
// read whole (`ai/scorer-arms.md` § Kind 0x200, into a vehicle,
// 0x443454..0x443632).
//
// A TANK, an AM_TANK or a BOAT is worth twenty times its health in points, a
// tank a quarter of each round's damage more (500 for an unlimited cell), less
// 15 for every 512 of distance: a whole TANK is 4780 at the pig's feet. Never
// a launcher or a carrier, never one under 25 points, never a full one or one
// the target stands on; whose it is, the computer does not ask. What the
// player sees is which vehicle the computer makes for; the price itself is
// never shown.
//
// The two health terms compare the pig's raw health, in 128ths, with its
// ceiling in points, so they never hold for a pig with a point of health
// left: built as the exe has it (docs/facts/exe-fixes.md).
//
// Pure: the pig and the vehicle in, a price out.

import type { FieldPig } from './ai'
import { UNLIMITED } from './inventory'
import type { Slot } from './inventory'
import { mountPoints, seatedTail } from './mountTerms'
import type { Seat } from './mountTerms'
import { standsOnTop } from './roofTest'
import type { Footprint } from './roofTest'
import { rowDamage } from './shotPrice'
import { exeDistance } from './targetPick'

/** A vehicle on the map as kind 0x200 prices it. */
export interface VehicleSpot extends Footprint {
  /** Its kind, `[V+0xA4]`, 0..6 (lib/game/vehicles.ts, `VEHICLE_NAMES`). */
  kind: number
  /** `[V+0x4C]`, its health in 128ths. */
  health: number
  /** Its cells, `[V+0x88]` on, `[V+0x9C]` of them. */
  magazine: readonly Slot[]
  /** `[V+0xA8]`, how many pigs fit (lib/game/vehicles.ts, `vehicleRoom`). */
  room: number
  /** `[V+0x130]`, how many are in it. */
  aboard: number
}

/** What a deed of kind 0x200 is priced with. */
export interface IntoVehicleAsk {
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  vehicle: VehicleSpot
  /** The building or vehicle the pig sits in, or null on foot. */
  seat: Seat | null
  /** The controller's target, `[ai+0x3C4]`, whom the roof test asks of. */
  target: FieldPig
}

// The vehicle kinds, `[V+0xA4]` (lib/game/vehicles.ts).
const AMLAUNCH = 0
const AM_TANK = 1
const TANK = 3
const CARRY = 4

/** An unlimited cell of a tank is worth 500 (0x44351B). */
const UNLIMITED_ROUND = 0x1f4

/** **The price of kind 0x200**, 0x443454..0x443632. 0 or less is not kept. */
export function priceIntoVehicle(ask: IntoVehicleAsk): number {
  const { me, vehicle } = ask
  // Full, `[V+0xA8]` = `[V+0x130]` (0x44345E..0x443479).
  if (vehicle.aboard === vehicle.room) return 0
  // An AMLAUNCH or a CARRY (0x44347F..0x44348A).
  if (vehicle.kind === AMLAUNCH || vehicle.kind === CARRY) return 0
  // The target on its roof (0x443490..0x44349C).
  if (standsOnTop(ask.target, vehicle)) return 0
  // Under 25 points (0x4434A2..0x4434B1).
  const points = mountPoints(vehicle.health)
  if (points < 25) return 0
  let price = 0
  // A tank: each cell with an amount, its round's damage / 4, or 500
  // unlimited (0x4434B7..0x44354D).
  if (vehicle.kind === AM_TANK || vehicle.kind === TANK) {
    for (const cell of vehicle.magazine) {
      if (cell.amount === 0) continue
      price += cell.amount === UNLIMITED ? UNLIMITED_ROUND : Math.trunc(rowDamage(cell.skill) / 4)
    }
  }
  // + 20 × its points − 15 × (d / 512), `d` the head's distance pig to V
  // (0x44354F..0x443585).
  price += 20 * points - 15 * Math.trunc(exeDistance(me, vehicle) / 512)
  // The pig's raw health `[pig+0x4C]` against its ceiling in points
  // `[esp+0x24]`: at a quarter or under +500, else at a half or under +150
  // (0x443589..0x4435CC).
  const raw = Math.round(me.health * 128)
  const ceiling = Math.round(me.maxHealth * 128) >> 7
  if (raw <= ceiling * 0.25) price += 500
  else if (raw <= ceiling * 0.5) price += 150
  // A pig already inside something (0x4435D0..0x443632).
  return seatedTail(price, ask.seat, false)
}
