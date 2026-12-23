// THE TURN'S PLAN — the exe's list, its head and its cursor.
//
// A think lists every deed the pig could do (lib/game/lister.ts), prices each
// (the scorer: a shot's price is lib/game/shotPrice.ts), keeps the priced ones
// and sorts them highest first (lib/game/planList.ts). The head is the plan;
// when its arm answers that it cannot be done, the next entry is
// (`ai/walk.md` § The turn, 0x4416E4..0x441729). What the brain does with the
// plan is its arms' (lib/game/grunt.ts).
//
// A shot, a blow (lib/game/blowPrice.ts), a heal (lib/game/healPrice.ts), a
// crate (lib/game/cratePrice.ts), the late drop's list
// (lib/game/standPrice.ts), getting into a building or a vehicle
// (lib/game/buildingPrice.ts, lib/game/vehiclePrice.ts) and getting out of one
// (lib/game/leavePrice.ts) and the target once more (lib/game/targetArm.ts)
// are priced, and the special kit (lib/game/specialPrice.ts): the charges
// 35..38, 50 JETPACK, and 34 and 57..59, whose arms are lib/game/chargeArm.ts,
// lib/game/jetpackArm.ts and lib/game/targetingArm.ts. 51 SUICIDE's price is 0
// here, so it is never kept — a kept plan with no arm stops the brain — until
// its walk is built (#976).

import type { AiWorld, Candidate, FieldPig } from './ai'
import type { MountFact } from './ai'
import { priceBlow } from './blowPrice'
import { priceIntoBuilding } from './buildingPrice'
import { priceLeaveBuilding, priceLeaveVehicle } from './leavePrice'
import type { Seat } from './mountTerms'
import { priceIntoVehicle } from './vehiclePrice'
import { priceCrate } from './cratePrice'
import { healPoint, priceHeal } from './healPrice'
import { Kind, listDeeds } from './lister'
import type { Deed } from './lister'
import { listPlans } from './planList'
import type { Entry } from './planList'
import { priceShot } from './shotPrice'
import { exeRand } from './random'
import { SKILL } from './skills'
import { isCharge, priceCharge, priceSpecial } from './specialPrice'
import { priceStand } from './standPrice'
import { TARGET_PRICE } from './targetArm'
import type { Aside } from './targetPick'

/** One turn's plan: the sorted list and the cursor `[ai+0x10E]` on it. */
export interface Plan {
  list: Entry[]
  cursor: number
}

/** The building or vehicle of this id as the brain is told it. */
export const mountOf = (world: AiWorld, id: MountFact['id']): MountFact => {
  const found = world.mounts.find((one) => one.id === id)
  if (found === undefined) throw new Error(`mount ${id} is not on the map`)
  return found
}

/** The entry the plan is on, `[ai+0x3A0]`. */
export const planEntry = (plan: Plan): Entry => plan.list[plan.cursor]

/** What a think is asked with. */
export interface ThinkAsk {
  world: AiWorld
  /** The acting pig as the pig list holds it. */
  me: FieldPig
  /** The controller's target, `[ai+0x3C4]`. */
  target: FieldPig | null
  /** The kinds to list (lib/game/lister.ts). */
  mask: number
  /** The skill just picked up, `[ai+0x4E4]`, or null. */
  picked: number | null
  /** `[ai+0x4E8]`, the crates priced since the turn's think
   * (lib/game/cratePrice.ts). */
  cratesCounted: number
  /** `[ai+0x3C8]`, the pig a laid charge set aside (lib/game/targetPick.ts,
   * `Aside`). */
  aside: Aside
  /** `[ai+0x51C]`: the pig has flown its jetpack this think (0x446BD1),
   * which the spot search reads (0x443949). */
  flown: boolean
  /** `[ai+0x4F8]`, the map script's point taken by the last walk of a shot
   * (lib/game/scriptPoint.ts), which kind 0x80's price reads. */
  scriptPoint: boolean
}

/** A think's sorted list, and `[ai+0x4E8]` after its pricing. */
export interface Thinking {
  list: Entry[]
  cratesCounted: number
}

/**
 * **The list-and-sort 0x441980**: the lister's deeds, each priced by the
 * scorer 0x4423B0, the ones above 0 kept, highest first.
 */
export function thinkList(ask: ThinkAsk): Thinking {
  const { world, me, target } = ask
  const inside = world.acting.inside
  const deeds = listDeeds({
    mask: ask.mask,
    me,
    carrying: world.acting.carrying,
    inside: inside === null ? null : { mount: inside.mount, id: inside.id, kind: inside.kind, magazine: inside.magazine },
    target,
    field: world.field,
    crates: world.crates,
    buildings: world.mounts.filter((one) => one.mount === 'building'),
    vehicles: world.mounts.filter((one) => one.mount === 'vehicle')
  })
  /** The seat the scorer reads, `[pig+0x170]` (lib/game/mountTerms.ts). */
  const seat: Seat | null = inside === null ? null : { mount: inside.mount, kind: inside.kind, health: mountOf(world, inside.id).health, magazine: inside.magazine }
  // `[esp+0x80]`, the scorer's stack word that 24 FREEZE reads: written by a
  // straight shot on foot (0x444015) and left for the records priced after it
  // in the same listing (`ai/scorer.md` § Kind 1, 24 FREEZE's word). What it
  // holds before the listing's first straight shot is another routine's
  // leftover, not read; taken here as none.
  let word: number | null = null
  let cratesCounted = ask.cratesCounted
  const price = (deed: Deed): number | Entry => {
    if (deed.kind === Kind.Crate) {
      if (deed.crate === null) throw new Error('a crate deed names no crate')
      const priced = priceCrate({ me, crate: deed.crate, counted: cratesCounted })
      cratesCounted = priced.counted
      return priced.price
    }
    if (deed.kind === Kind.IntoBuilding || deed.kind === Kind.IntoVehicle) {
      if (deed.mount === null) throw new Error(`a kind-${deed.kind} deed names no mount`)
      // The roof test asks it of the controller's target, `[ai+0x3C4]`
      // (0x443044, 0x443495); a think runs only on one.
      if (target === null) throw new Error(`a kind-${deed.kind} deed is priced with no target`)
      const spot = mountOf(world, deed.mount.id)
      if (deed.kind === Kind.IntoVehicle) return priceIntoVehicle({ me, vehicle: spot, seat, target })
      // `[ai+0x4F8]` as the last walk left it (0x4431F5, 0x44322C, 0x443259).
      return priceIntoBuilding({ me, building: spot, seat, target, field: world.field, scriptPoint: ask.scriptPoint, aside: ask.aside })
    }
    if (deed.kind === Kind.OutOfBuilding || deed.kind === Kind.OutOfVehicle) {
      // The lister keeps no record without a target (`ai/rethink-no-target.md`
      // § No record is ever kept with no target), and lists these only for a
      // pig inside (0x441B58, 0x441C2B).
      if (target === null) throw new Error(`a kind-${deed.kind} deed is priced with no target`)
      if (seat === null) throw new Error(`a kind-${deed.kind} deed is priced for a pig on foot`)
      // The scorer's second argument: the think's mask exactly the kind
      // (0x441B7E..0x441B92, 0x441C4E..0x441C66).
      const leave = { me, seat, target, field: world.field, alone: ask.mask === deed.kind }
      return deed.kind === Kind.OutOfBuilding ? priceLeaveBuilding(leave) : priceLeaveVehicle(leave)
    }
    if (deed.target === null) return 0
    if (deed.kind === Kind.Target) return TARGET_PRICE
    if (deed.kind === Kind.Blow) {
      return priceBlow({
        skill: deed.skill,
        me,
        inside: inside === null ? null : { mount: inside.mount },
        target: deed.target,
        field: world.field,
        centre: world.centre
      })
    }
    if (deed.kind === Kind.Heal) {
      const heal = { skill: deed.skill, me, target: deed.target, field: world.field }
      return { deed: { ...deed, point: healPoint(heal) }, price: priceHeal(heal) }
    }
    // Kind 0x2000: every skill whose arm is built.
    if (deed.kind === Kind.Special) {
      if (isCharge(deed.skill)) {
        return priceCharge({ skill: deed.skill, me, target: deed.target, centre: world.centre, picked: ask.picked })
      }
      if (deed.skill === SKILL.SUICIDE) return 0
      const spot = priceSpecial({
        skill: deed.skill,
        me,
        target: deed.target,
        field: world.field,
        centre: world.centre,
        // `[ai+0x509]`, the campaign's second lap (`Game.secondLap`).
        secondLap: world.secondLap,
        airCalled: world.airCalled,
        round: world.round,
        players: world.players,
        picked: ask.picked,
        timeLeft: world.timeLeft,
        flown: ask.flown,
        crates: world.crates,
        buildings: world.mounts.filter((one) => one.mount === 'building'),
        // The spot search's `rand()` 0x4AE3E0 (0x443A9A) off the brain's
        // stream (lib/game/ai.ts, `roll`).
        rand: exeRand(world.roll)
      })
      // The record as the search left it: its point in `+0x14`, flag 8 of
      // `+0x10` (0x443979..0x443DA6), and a crate taken in a game of several
      // players as its `+8` (0x443AD3).
      const rewritten: Deed =
        spot.crate === null
          ? { ...deed, point: spot.point }
          : { ...deed, point: spot.point, target: null, crate: spot.crate }
      return { deed: rewritten, price: spot.price }
    }
    if (deed.kind === Kind.Stand) {
      return priceStand({
        skill: deed.skill,
        me,
        inside: inside === null ? null : { mount: inside.mount, kind: inside.kind },
        target: deed.target,
        picked: ask.picked,
        round: world.round,
        players: world.players
      })
    }
    if (deed.kind !== Kind.Shot) return 0
    const priced = priceShot({
      skill: deed.skill,
      me,
      inside: inside === null ? null : { mount: inside.mount, kind: inside.kind },
      target: deed.target,
      field: world.field,
      round: world.round,
      handovers: world.handovers,
      players: world.players,
      picked: ask.picked,
      centre: world.centre,
      word,
      aside: ask.aside
    })
    word = priced.word
    return priced.price
  }
  const list = listPlans(deeds, price)
  return { list, cratesCounted }
}

/** The list as the telemetry tells it (lib/game/ai.ts, `Candidate`). */
export const candidatesOf = (list: readonly Entry[]): Candidate[] =>
  list.map((entry) => ({
    kind: entry.deed.kind,
    skill: entry.deed.skill,
    at: entry.deed.target ?? entry.deed.crate,
    price: entry.price
  }))
