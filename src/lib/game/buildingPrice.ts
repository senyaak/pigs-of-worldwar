// THE PRICE OF GETTING INTO A BUILDING — the scorer 0x4423B0's kind 0x80,
// read whole (`ai/scorer-arms.md` § Kind 0x80, into a building,
// 0x443000..0x443354).
//
// A building is worth ten times its own health in points and the health the
// pig is missing; a BIG_GUN or a PILLBOX the damage of every round it still
// holds, and more for every enemy within 8192 of it; a medic tent nothing
// (−5000) until the pig is down to a quarter of its health, then 5000 more; a
// SHELTER or a plain tent ±1000 or ±250 by the same quarter. So a free, loaded
// BIG_GUN is about 33000 anywhere on the map, against a shot's few thousand.
// A full building, one another uniform holds, or one the target stands on is
// never chosen. What the player sees is which building the computer makes for;
// the price itself is never shown.
//
// Pure: the pig, the building and the field in, a price out.

import type { FieldPig } from './ai'
import { UNLIMITED } from './inventory'
import type { Slot } from './inventory'
import { seatedTail } from './mountTerms'
import type { Seat } from './mountTerms'
import { tierOf } from './ranks'
import { standsOnTop } from './roofTest'
import type { Footprint } from './roofTest'
import { rowDamage } from './shotPrice'
import { exeDistance, isEnemy } from './targetPick'
import type { Aside } from './targetPick'

/** A building on the map as kind 0x80 prices it. */
export interface BuildingSpot extends Footprint {
  /** Its kind, 1..6 (lib/game/buildings.ts, `BUILDING_NAMES`): the exe's
   * `[B+0xD4]` plus one. */
  kind: number
  /** `[B+0x4C]`, its health in 128ths. */
  health: number
  /** Its cells, `[B+0x88]` on, `[B+0xCC]` of them. */
  magazine: readonly Slot[]
  /** `[B+0xD8]`, how many pigs fit (lib/game/buildings.ts, `buildingRoom`). */
  room: number
  /** `[B+0xE4]`, how many are in it. */
  aboard: number
  /** The uniform of the pig in it longest, 0x43F8F0's answer, or null when
   * it is empty (−1). It is `[+0x1E4]`, the SKIN, and not the side, so on
   * FINAL an ACE never makes for the building IZZY sits in. */
  holder: FieldPig['nation'] | null
}

/** What a deed of kind 0x80 is priced with. */
export interface IntoBuildingAsk {
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  building: BuildingSpot
  /** The building or vehicle the pig sits in, or null on foot. */
  seat: Seat | null
  /** The controller's target, `[ai+0x3C4]`, whom the roof test asks of. */
  target: FieldPig
  /** The pig list in its order (0x443133..0x4431D7 walks it). */
  field: readonly FieldPig[]
  /** `[ai+0x4F8]`, the map script's point taken by the last walk
   * (`ai/scorer-arms.md` § The byte `[ai+0x4F8]`). */
  scriptPoint: boolean
  /** The pig a laid charge set aside, `[ai+0x3C8]` (lib/game/targetPick.ts,
   * `Aside`), which the enemy sum skips (0x44316E). */
  aside: Aside
}

// The building kinds in the remake's count (lib/game/buildings.ts), the exe's
// `[B+0xD4]` plus one, and the table 0x444084 they switch through.
const BIG_GUN = 1
const M_TENT1 = 2
const M_TENT2 = 3
const PILLBOX = 4
const SHELTER = 5
const TENT_S = 6

/** An unlimited cell is worth 2500 (0x4430E0). */
const UNLIMITED_ROUND = 0x9c4

/** The enemies a gun or a pillbox counts stand nearer than 8192 to it
 * (0x443194). */
const GUN_REACH = 0x2000

/** **The price of kind 0x80**, 0x443000..0x443354. 0 or less is not kept. */
export function priceIntoBuilding(ask: IntoBuildingAsk): number {
  const { me, building } = ask
  // Full, `[B+0xD8]` = `[B+0xE4]`: no price (0x443013..0x443028).
  if (building.aboard === building.room) return 0
  // Held by another uniform (0x44302E..0x443039).
  if (building.holder !== null && building.holder !== me.nation) return 0
  // The target on its roof (0x443044..0x44304B).
  if (standsOnTop(ask.target, building)) return 0
  // `h` and `c`, the pig's health and ceiling in points (the head's
  // `[esp+0x38]`, `[esp+0x24]`).
  const h = Math.round(me.health * 128) >> 7
  const c = Math.round(me.maxHealth * 128) >> 7
  // + 10 × (B's points − h + c) (0x443051..0x443071).
  const points = Math.trunc(building.health) >> 7
  let price = 10 * (points - h + c)
  // `[esp+0x17]`: B holds a round.
  let loaded = false
  const kind = building.kind
  if (kind === BIG_GUN || kind === PILLBOX) {
    // Each cell with an amount: its round's damage, raw, or 2500 unlimited
    // (0x44308B..0x443104).
    for (const cell of building.magazine) {
      if (cell.amount === 0) continue
      price += cell.amount === UNLIMITED ? UNLIMITED_ROUND : rowDamage(cell.skill)
      loaded = true
    }
    // A round in it: + 150 × (8 − the pig's tier) (0x443108..0x44312F).
    if (loaded) price += 150 * (8 - tierOf(me.rank))
    // Each enemy within 8192 of B: + 50 × its class + 100 × ((8192 − d_B) /
    // 512) (0x443133..0x4431D7). The test is the one shot 18's count makes:
    // not dead, not of this side, on the field, not hidden, not the pig a
    // laid charge sets aside (0x44316E); the pig list holds no dead pig and
    // no pig off the field.
    for (const pig of ask.field) {
      if (!isEnemy(pig, me, ask.aside)) continue
      const d = exeDistance(building, pig)
      if (d >= GUN_REACH) continue
      price += 50 * pig.rank + 100 * Math.trunc((GUN_REACH - d) / 512)
    }
  } else if (kind === M_TENT1 || kind === M_TENT2) {
    // h at a quarter of c or under, or with the byte at half: +5000; else the
    // price IS −5000 (0x4431E2..0x443217).
    if (h <= Math.trunc(c / 4) || (ask.scriptPoint && h <= Math.trunc(c / 2))) price += 5000
    else price = -5000
  } else if (kind === SHELTER) {
    // ±1000 (0x443219..0x443244).
    price += h <= Math.trunc(c / 4) || ask.scriptPoint ? 1000 : -1000
  } else if (kind === TENT_S) {
    // ±250 (0x443246..0x443271).
    price += h <= Math.trunc(c / 4) || ask.scriptPoint ? 250 : -250
  }
  // + 5 × (40 − d / 512), `d` the head's distance pig to B (0x443277..0x443297).
  price += 5 * (40 - Math.trunc(exeDistance(me, building) / 512))
  // B damaged: under 25 points −2000, under 50 −1000, under 100 −500
  // (0x44329A..0x4432CF).
  if (points < 25) price -= 2000
  else if (points < 50) price -= 1000
  else if (points < 100) price -= 500
  // No round in B: −500 (0x4432D3..0x4432DB).
  if (!loaded) price -= 500
  // A pig already inside something (0x4432DF..0x443354), and in a building
  // nothing at half its ceiling or under (0x44332A..0x443339).
  return seatedTail(price, ask.seat, h <= Math.trunc(c / 2))
}

