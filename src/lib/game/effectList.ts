// THE ONE LIST of the battle's effects, in the order they were made, and the world's walk
// over it.
//
// Every effect goes to the end of the list (0x4A7DB0) and lives in one of the pool's
// fifty slots (lib/game/effectPool.ts), which it is given before it is built: when none
// is free, that DESTROYS the effect made longest ago that is not a kept one. Such an
// effect is out of the list at once, wherever the walk is, with all it had up and all it
// had still to throw, and rolls nothing more (0x4874F0, 0x489B70; `effects/pool.md`).
// What it threw before stays: each child is an effect of its own.
//
// Which effects there are is lib/game/effectField.ts's, and what one of them does in an
// update lib/game/effects.ts's.
//
// Pure, stepped in whole exe frames.

import { FRAME_SECONDS } from './ballistics'
import { advanceEffect, ended } from './effects'
import type { Effect, Raise } from './effects'
import { createEffectPool } from './effectPool'
import type { Slot } from './effectPool'
import type { Random } from './random'

export interface EffectList {
  /** Every effect there is, the oldest first. */
  all(): readonly Effect[]
  /** Make one: its slot, then the building of it, then its place at the list's end. Null
   * when the pool has no slot to give, with nothing built and nothing rolled. */
  make: Raise
  /** Who lives in a slot. */
  tenant(slot: Slot): Effect | null
  /** Owe every entry the frames of this step, for `walk` to take. */
  owe(delta: number): void
  /** Walk the list, once for every whole frame owed. */
  walk(): void
  /** Delete all but those that stay, their slots given back in the list's order, as the
   * end of a level deletes them (0x4A6A78). */
  clear(stays: (effect: Effect) => boolean): void
}

export function createEffectList(random: Random): EffectList {
  const live: Effect[] = []
  const pool = createEffectPool<Effect>()
  /** The one the walk goes to next, saved before an update: `[0x537FC8]`. */
  let next: Effect | null = null

  const after = (one: Effect): Effect | null => live[live.indexOf(one) + 1] ?? null

  /** The destructor (0x489B70), a full pool's and an ended effect's alike. */
  const remove = (one: Effect): void => {
    // The very one the walk was to go to: it goes to the one behind it (0x4A7EA5).
    if (one === next) next = after(one)
    live.splice(live.indexOf(one), 1)
    // Off its projectile's chain, where nothing finds it to finish it any more.
    if (one.hung !== null) one.hung.gone = true
    if (one.slot !== null) pool.give(one.slot)
  }

  const make: Raise = (build) => {
    const slot = pool.take(remove)
    if (slot === null) return null
    const one = build()
    one.slot = slot
    pool.settle(slot, one)
    live.push(one)
    if (one.kept) pool.keep(slot)
    return one
  }

  /** One update of one entry, and the end of whoever is in its slot by then. */
  const step = (one: Effect, newborn: Set<Effect>): void => {
    const born: Effect[] = []
    const here = advanceEffect(one, random, (build) => {
      const child = make(build)
      if (child !== null) {
        child.carry = one.carry
        newborn.add(child)
        born.push(child)
      }
      return child
    })
    for (const child of born) child.late = next === null
    if (ended(here)) remove(here)
  }

  return {
    all: () => live,
    make,
    tenant: (slot) => pool.tenant(slot),

    /**
     * The engine counts FRAMES, at the battle's step, `FRAME_SECONDS`, so `delta` is
     * converted.
     *
     * What a pig let go since the last walk, and what a press made, takes its first step in
     * this one, at its place behind everything older, and counts its frames from there. What hangs on a
     * projectile is owed its projectile's frames instead (`HungEffect.due`).
     */
    owe(delta) {
      const frames = delta / FRAME_SECONDS
      for (const one of live) {
        if (one.hung !== null && one.hung.seat !== null) continue
        one.carry = one.fresh ? Math.max(1, frames) : one.carry + frames
        one.fresh = false
      }
    },

    /**
     * As the world's step walks its objects (0x4A8930), once for every
     * whole frame owed: a long frame must not let a stage go by unfired or a ring skip its
     * whole life. What was made since the frames were owed waits for the next step.
     *
     * What an entry builds goes to the end of the list. The walk saves an object's next
     * before its update (0x4A896B): an entry with one is followed all the way to what was
     * just built, which is then stepped in the same frame; the last entry has none, the
     * walk ends with it, and its children are first drawn as they were made and stepped a
     * frame later (`effects/child-first-update.md`). An entry that has ended goes right
     * after its own update (0x4A8985..0x4A899F).
     */
    walk() {
      for (const one of live) {
        if (one.hung === null) continue
        one.carry += one.hung.due
        one.hung.due = 0
      }
      while (live.some((one) => one.carry >= 1)) {
        const newborn = new Set<Effect>()
        for (let one: Effect | null = live[0]; one !== null; one = next) {
          next = after(one)
          if (!newborn.has(one)) {
            if (one.carry < 1) continue
            one.carry -= 1
          }
          step(one, newborn)
        }
      }
      next = null
    },

    clear(stays) {
      for (const one of live.filter((each) => !stays(each))) remove(one)
    }
  }
}
