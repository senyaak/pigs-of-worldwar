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
// crate (lib/game/cratePrice.ts) and the late drop's list
// (lib/game/standPrice.ts) are priced. The prices of every other kind are 0
// here, so none of them is kept: the special kit and the target once more
// until their own builds (#567, #594); getting into and out of a building or
// a vehicle until their arms, which ask lib/game/buildingPrice.ts,
// lib/game/vehiclePrice.ts and lib/game/leavePrice.ts (#438, #501) — a kept
// plan with no arm stops the brain.

import type { AiWorld, Candidate, FieldPig } from './ai'
import { priceBlow } from './blowPrice'
import { priceCrate } from './cratePrice'
import { priceHeal } from './healPrice'
import { Kind, listDeeds } from './lister'
import type { Deed } from './lister'
import { listPlans } from './planList'
import type { Entry } from './planList'
import { priceShot } from './shotPrice'
import { priceStand } from './standPrice'

/** One turn's plan: the sorted list and the cursor `[ai+0x10E]` on it. */
export interface Plan {
  list: Entry[]
  cursor: number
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
}

/** A think's sorted list, and `[ai+0x4E8]` after its pricing. */
export interface Thinking {
  list: Entry[]
  cratesCounted: number
}

/**
 * **The list-and-sort 0x441980**: the lister's deeds, each priced by the
 * scorer 0x4423B0, the ones above 0 kept, highest first.
 *
 * The map's buildings and vehicles are not in the brain's facts yet: kinds
 * 0x80 and 0x200 would list them, and price them 0 until their arms (#438),
 * so the list is the same without them.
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
    buildings: [],
    vehicles: []
  })
  // `[esp+0x80]`, the scorer's stack word that 24 FREEZE reads: written by a
  // straight shot on foot (0x444015) and left for the records priced after it
  // in the same listing (`ai/scorer.md` § Kind 1, 24 FREEZE's word). What it
  // holds before the listing's first straight shot is another routine's
  // leftover, not read; taken here as none.
  let word: number | null = null
  let cratesCounted = ask.cratesCounted
  const price = (deed: Deed): number => {
    if (deed.kind === Kind.Crate) {
      if (deed.crate === null) throw new Error('a crate deed names no crate')
      const priced = priceCrate({ me, crate: deed.crate, counted: cratesCounted })
      cratesCounted = priced.counted
      return priced.price
    }
    if (deed.target === null) return 0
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
    if (deed.kind === Kind.Heal) return priceHeal({ skill: deed.skill, me, target: deed.target, field: world.field })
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
      word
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
