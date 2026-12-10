// THE PRICE OF THE SPECIAL KIT — the scorer 0x4423B0's kind 0x2000, read
// whole (`ai/scorer-kind-2000.md`, the switch 0x4436EC..0x443E17; the spot
// search of 50 and 57 in `ai/targeting-arm.md` § The spot of 50 and 57).
//
// A charge (35..38) is worth a quarter of its damage, more for the target's
// class number and for a kill, and hardly less across the map; 34 HOMING
// MISSILE 7500 and 8500 more for every enemy beside its target; an air strike
// (58, 59) 5000 or 5500 for every enemy of the count round the target, held
// back early in the battle at a lone one; SUICIDE only from a pig under 20
// points; the jetpack and, past round 20, 57 SPECIAL OPS by a spot to fly to.
// Anything just picked up from a crate is worth 5000 more. What the player
// sees is which of its specials the computer reaches for; the price itself is
// never shown.
//
// Two defects of the exe are built as it has them (docs/facts/exe-fixes.md):
// the probe 0x447110 reads the map's centre tile whatever it is asked
// (`centre` below), so every charge is worth 7500 more on the 20 maps whose
// centre tile it finds; and a BIG_GUN the spot search finds after a crate
// moves the plan's point onto the gun but keeps the crate's price
// (0x443D1F..0x443DA3).
//
// The think asks the price of the charges (lib/game/plan.ts, `priceCharge`)
// and of the jetpack (`priceJetpack`), whose arms are built
// (lib/game/chargeArm.ts, lib/game/jetpackArm.ts): a kept plan of kind 0x2000
// needs its arm, and the others' are not — 34 and 57..59's targeting view
// #687, and SUICIDE's walk #976.
//
// Pure: the pig, its target, the field and the game's few flags in, a price
// and the plan's point out.

import type { FieldPig } from './ai'
import type { BuildingSpot } from './buildingPrice'
import type { Slot } from './inventory'
import type { Rand } from './ambientAirship'
import { lobOf } from './grenade'
import type { CrateSpot } from './lister'
import { isMine, laidDamage } from './mines'
import { BIG_GUN } from './shotPrice'
import { SKILL } from './skills'
import { crowd, exeDistance } from './targetPick'

/** A building on the map as the spot search reads it, from the list
 * `[0x51BC00]` in its order (lib/game/ai.ts, `MountFact`): its place, its
 * kind `[B+0xD4]`, its health `[B+0x4C]` in 128ths, how many pigs fit
 * `[B+0xD8]` and how many are in it `[B+0xE4]`. */
export type GunSpot = Pick<BuildingSpot, 'x' | 'y' | 'z' | 'kind' | 'health' | 'room' | 'aboard'>

/** What a deed of kind 0x2000 is priced with. */
export interface SpecialAsk {
  /** The skill, `+0xC` of the record: 34..38, 50, 51 or 57..59 as the lister
   * makes them (lib/game/lister.ts). */
  skill: Slot['skill']
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** The target, `[ai+0x3C4]`: always an enemy pig. */
  target: FieldPig
  /** The pig list in its order (0x447640 walks it). */
  field: readonly FieldPig[]
  /** The round, `[game+0x410]`. */
  round: number
  /** How many players the game is for, `[0x5206F0]`: 1 in the campaign. */
  players: number
  /** The skill just picked up, `[ai+0x4E4]`, or null for none (0). */
  picked: Slot['skill'] | null
  /** The probe 0x447110's answer: whether map tile (32, 32) is water, lava,
   * a wall or a mine (`AiFacts.centre`). */
  centre: boolean
  /** `[ai+0x509]`, the campaign's second lap (`ai/aim-error.md` § The second
   * lap, 0x430A13..0x430A25). */
  secondLap: boolean
  /** `[game+0x536]`: anybody has called 58 or 59 this battle (0x494208), or
   * the skip-turn ladder has handed out its air strikes (0x4972F9;
   * lib/game/skipLadder.ts). */
  airCalled: boolean
  /** The turn's time left, seconds (`AiFacts.timeLeft`): the exe's
   * `[game+0x490]` − `[game+0x4CC]` in hundredths. */
  timeLeft: number
  /** `[ai+0x51C]`: the pig has flown its jetpack this think (0x446BD1). */
  flown: boolean
  /** The pickups lying, in the list's order `[0x51ED90]`: placed ones only,
   * and no promotion points (kind 3) — the crates the lister reads
   * (`AiFacts.crates`). A health crate is `skill` null. */
  crates: readonly CrateSpot[]
  /** The map's buildings, in the list's order `[0x51BC00]`. */
  buildings: readonly GunSpot[]
  /** The C runtime's `rand()` 0x4AE3E0, 0..0x7FFF, the spot search draws in
   * a game of several players (0x443A9A). */
  rand: Rand
}

/** A deed of kind 0x2000 priced. */
export interface SpecialPrice {
  /** 0 or less is not kept (0x443F7F). */
  price: number
  /** The record's packed point `+0x14`, with bit 3 of `+0x10` set: where the
   * arm goes, or null for the target. Only the spot search of 50 and 57
   * writes it here; 34's, the middle of the target's group that 0x447640
   * packs, is #830's and #687's. */
  point: { x: number; z: number } | null
  /** The record's `+8` when the spot search took a crate in a game of
   * several players (0x443AD3), or null when it stays the target. */
  crate: CrateSpot | null
}

/** 34 HOMING MISSILE, and the charges 35 MINE .. 38 (lib/game/skills.ts names
 * none of them but 37 TNT). */
const HOMING_MISSILE = 34
const FIRST_CHARGE = 35
const LAST_CHARGE = 38

/** **A charge**: 35..38, case 1 of the switch (skill − 34, 0x4436EC) and the
 * skills kind 0x2000's executor sends to 0x446010 (`ai/executor-arms.md`). */
export const isCharge = (skill: Slot['skill']): boolean => skill >= FIRST_CHARGE && skill <= LAST_CHARGE

/** The probe's find at step 0, `1500 × (5 − 0)` (0x443769..0x44378E): the
 * probe reads tile (32, 32), which it finds at its first step or not at all
 * (`ai/scorer.md` § The probe 0x447110 reads the map's centre). */
export const CHARGE_PROBE = 1500 * 5

/** A charge that would kill, +1500 (0x44379D). */
const CHARGE_KILL = 1500

/** 34's price for each pig of the count, beside 0x447640's own ±1000
 * (0x443DCF..0x443DE5). */
const HOMING_EACH = 7500

/** 58's and 59's price for each pig of the count (0x44388B, 0x4438F7), and
 * the last round each holds back at a lone target (0x443874, 0x4438E0). */
const strikeTerms = (skill: Slot['skill']): { each: number; held: number } =>
  skill === SKILL.CLUSTER_AIR_STRIKE ? { each: 5500, held: 24 } : { each: 5000, held: 20 }

/** 57 is not priced up to round 20 (0x443916). */
const SPECIAL_OPS_HELD = 20

/** 50 and 57 are not priced with 10 s or less of the turn left
 * (0x443923..0x443943). */
const SPOT_SECONDS = 10

/** How far the spot may be: 0x4000 for 50, 0x8000 for 57 (0x443960..0x443973). */
export const spotRange = (skill: Slot['skill']): number => (skill === SKILL.JETPACK ? 0x4000 : 0x8000)

/** A pickup nearer than 512 on the flat is not a spot in a game of several
 * players, the squared distance against 0x40000 (0x443A82). */
const SPOT_NEAREST = 0x40000

/** What each spot adds to `(R − d) / 4` (0x443ABF, 0x443BDC, 0x443C46,
 * 0x443D36). */
const SPOT_PICKUP = 2000
const SPOT_HEALTH = 3500
const SPOT_STRIKE = 3000
const SPOT_GUN = 4000

/** A BIG_GUN of 100 points or more, in 128ths (0x443CDE). */
const GUN_HEALTH = 0x3200

/** SUICIDE is priced only by a pig under 20 points (0x4437E3)… */
const SUICIDE_BELOW = 20
/** …500 with another enemy near the target (0x44380E), else 250 at a target
 * under 50 points, 0x1900 in 128ths (0x44381E..0x44382E). */
const SUICIDE_CROWD = 500
const SUICIDE_WEAK = 250
const SUICIDE_WEAK_BELOW = 0x1900

/** Just picked up, +5000 (0x443E0F). */
const JUST_PICKED = 5000

/** Signed division truncated, as the exe's `cdq`/`and`/`sar`. */
const quarter = (n: number): number => Math.trunc(n / 4)

/** A pig's health in whole points, `[pig+0x4C] >> 7`. */
const points = (health: number): number => Math.round(health * 128) >> 7

/**
 * **The damage of a charge's row**, `[0x4C203C + (id − 388)·40]` with the row
 * id at `+8` of its record (0x443710..0x443747): the rows the engine lays and
 * plants — 35 MINE 2560 and 36 AP MINE 3200 (lib/game/mines.ts, `laidDamage`),
 * 37 TNT 6400 and 38 25600 (lib/game/grenade.ts).
 */
export function chargeDamage(skill: Slot['skill']): number {
  if (isMine(skill)) return laidDamage(skill)
  const lob = lobOf(skill)
  if (lob === null) throw new RangeError(`skill ${skill} is no charge`)
  return lob.damage
}

/** What a charge's price reads of `SpecialAsk`. */
export type ChargePriceAsk = Pick<SpecialAsk, 'skill' | 'me' | 'target' | 'centre' | 'picked'>

/** **Case 1, a charge**, 0x443710..0x4437DE. */
const priceChargeCase = (ask: ChargePriceAsk): number => {
  const dmg = chargeDamage(ask.skill)
  // `d`, the head's 3-D distance pig to target, masked to 16 bits.
  const d = exeDistance(ask.me, ask.target)
  let price = 0
  // The probe's term, 1500 × (5 − step) on a find (0x443769..0x44378E).
  if (ask.centre) price += CHARGE_PROBE
  // A kill: the target's raw health at most the damage (0x443798..0x44379D).
  if (Math.round(ask.target.health * 128) <= dmg) price += CHARGE_KILL
  // dmg / 4 − 15 × (d / 512) + 50 × (class + 20), the class the raw number
  // `[T+0x19C]`, not its tier (0x4437A3..0x4437DA).
  price += quarter(dmg) - 15 * Math.trunc(d / 512) + 50 * (ask.target.rank + 20)
  return price
}

/** **Case 0, 34 HOMING MISSILE**, 0x443DA8..0x443DE5: 0x447640 keeps its
 * ±1000 for each pig round the target, 34 being in its set 19..34, and
 * answers n; the case adds 7500 × n. */
const priceHoming = (ask: SpecialAsk): number => {
  const n = crowd(ask.field, ask.me, ask.target)
  return 1000 * (n - 1) + HOMING_EACH * n
}

/** **Case 3, 51 SUICIDE**, 0x4437E3..0x443833. */
const priceSuicide = (ask: SpecialAsk): number => {
  if (points(ask.me.health) >= SUICIDE_BELOW) return 0
  // 51 is outside 0x447640's set, so it only counts.
  if (crowd(ask.field, ask.me, ask.target) > 1) return SUICIDE_CROWD
  // `[T+0x4C] & ~0x7F` against 0x1900 (0x443818..0x443824).
  if ((Math.round(ask.target.health * 128) & ~0x7f) < SUICIDE_WEAK_BELOW) return SUICIDE_WEAK
  return 0
}

/** **Cases 5 and 6, 58 and 59**, 0x443838..0x443911. */
const priceStrike = (ask: SpecialAsk): number => {
  // 58 and 59 are outside 0x447640's set, so it only counts.
  const n = crowd(ask.field, ask.me, ask.target)
  // At a lone target, held back while all three gates are shut
  // (0x44385F..0x443885, 0x4438CB..0x4438F1).
  const { each, held } = strikeTerms(ask.skill)
  if (n <= 1 && !ask.secondLap && ask.round <= held && !ask.airCalled) return 0
  return each * n
}

/**
 * **Cases 2 and 4, 50 and 57: the spot search**, 0x443916..0x443DA6. The
 * price, the point the arm goes for, and, in a game of several players, the
 * crate the record is now about.
 */
const priceSpot = (ask: SpotPriceAsk): SpecialPrice => {
  const none: SpecialPrice = { price: 0, point: null, crate: null }
  if (ask.skill === SKILL.SPECIAL_OPS && ask.round <= SPECIAL_OPS_HELD) return none
  // ([game+0x490] − [game+0x4CC]) / 100 against 10, the division unsigned
  // (0x443923..0x443943).
  const left = Math.round(ask.timeLeft * 100) >>> 0
  if (Math.trunc(left / 100) <= SPOT_SECONDS) return none
  if (ask.flown) return none
  const R = spotRange(ask.skill)
  const { me } = ask
  let price = 0
  let point: SpecialPrice['point'] = null
  let crate: SpecialPrice['crate'] = null
  // `[esp+0x17]`, a pickup taken (0x44393E, 0x443B3C, 0x443CB6).
  let taken = false
  const at = (spot: { x: number; z: number }): SpecialPrice['point'] => ({ x: Math.trunc(spot.x), z: Math.trunc(spot.z) })
  if (ask.players > 1) {
    // Every skill crate, kind 0 or 2 (0x44398E..0x4439A6).
    for (const one of ask.crates) {
      if (one.skill === null) continue
      const d = exeDistance(me, one)
      const dx = Math.trunc(one.x) - Math.trunc(me.x)
      const dz = Math.trunc(one.z) - Math.trunc(me.z)
      if (dx * dx + dz * dz < SPOT_NEAREST) continue
      if (d > R) continue
      // One in three, the draw made only for a crate past the two tests
      // (0x443A9A..0x443AA9).
      if (ask.rand() % 3 !== 0) continue
      const p = quarter(R - d) + SPOT_PICKUP
      if (p <= price) continue
      price = p
      crate = one
      point = at(one)
      taken = true
    }
  } else {
    // The first lying pickup within R that is a health crate while the pig
    // is at a quarter of its ceiling or under, or a crate of 58 or 59
    // (0x443B58..0x443CBB).
    const health = points(me.health)
    const ceiling = points(me.maxHealth)
    for (const one of ask.crates) {
      const d = exeDistance(me, one)
      if (d > R) continue
      let add: number
      if (one.skill === null) {
        if (health > Math.trunc(ceiling / 4)) continue
        add = SPOT_HEALTH
      } else if (one.skill === SKILL.AIR_STRIKE || one.skill === SKILL.CLUSTER_AIR_STRIKE) {
        add = SPOT_STRIKE
      } else continue
      price += quarter(R - d) + add
      point = at(one)
      taken = true
      break
    }
  }
  // The first BIG_GUN of 100 points or more that is not full, within R: its
  // 4000 only when no pickup was taken, its point whatever (0x443CC1..0x443DA3;
  // the overwrite an exe defect, docs/facts/exe-fixes.md).
  for (const gun of ask.buildings) {
    if (gun.kind !== BIG_GUN || gun.health < GUN_HEALTH || gun.room === gun.aboard) continue
    const d = exeDistance(me, gun)
    if (d > R) continue
    if (!taken) price += quarter(R - d) + SPOT_GUN
    point = at(gun)
    break
  }
  return { price, point, crate }
}

/** What the spot search and the just-picked-up term read of `SpecialAsk`. */
export type SpotPriceAsk = Pick<
  SpecialAsk,
  'skill' | 'me' | 'round' | 'players' | 'picked' | 'timeLeft' | 'flown' | 'crates' | 'buildings' | 'rand'
>

/** Just picked up, +5000, but not for a jetpack priced 0
 * (0x443DE9..0x443E17). */
const justPicked = (ask: Pick<SpecialAsk, 'skill' | 'picked'>, price: number): number =>
  ask.picked !== null && ask.skill === ask.picked && !(ask.skill === SKILL.JETPACK && price === 0) ? price + JUST_PICKED : price

/**
 * **The price of a charge**, 35..38: case 1 and the just-picked-up term
 * (0x443710..0x4437DE, 0x443DE9..0x443E17). It writes no point, so the arm
 * goes for the target. 0 or less is not kept.
 */
export function priceCharge(ask: ChargePriceAsk): number {
  if (!isCharge(ask.skill)) throw new RangeError(`skill ${ask.skill} is no charge`)
  return justPicked(ask, priceChargeCase(ask))
}

/**
 * **The price of 50 JETPACK**: case 2, the spot search, and the
 * just-picked-up term (0x443916..0x443DA6, 0x443DE9..0x443E17). The point is
 * where the arm flies to (lib/game/jetpackArm.ts); 0 or less is not kept.
 */
export function priceJetpack(ask: SpotPriceAsk): SpecialPrice {
  if (ask.skill !== SKILL.JETPACK) throw new RangeError(`skill ${ask.skill} is no jetpack`)
  const priced = priceSpot(ask)
  return { ...priced, price: justPicked(ask, priced.price) }
}

/** **The price of kind 0x2000**, 0x4436EC..0x443E17. 0 or less is not kept. */
export function priceSpecial(ask: SpecialAsk): SpecialPrice {
  const { skill } = ask
  if (isCharge(skill)) return { price: priceCharge(ask), point: null, crate: null }
  let priced: SpecialPrice = { price: 0, point: null, crate: null }
  if (skill === HOMING_MISSILE) priced.price = priceHoming(ask)
  else if (skill === SKILL.SUICIDE) priced.price = priceSuicide(ask)
  else if (skill === SKILL.AIR_STRIKE || skill === SKILL.CLUSTER_AIR_STRIKE) priced.price = priceStrike(ask)
  else if (skill === SKILL.JETPACK || skill === SKILL.SPECIAL_OPS) priced = priceSpot(ask)
  // Case 7, any other skill, adds nothing (0x443DE9); the lister makes none.
  // Every case ends in the just-picked-up term, which a 50 at 0 does not get
  // (0x443DE9..0x443E0F).
  return { ...priced, price: justPicked(ask, priced.price) }
}
