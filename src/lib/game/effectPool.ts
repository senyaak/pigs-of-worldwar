// THE FIFTY SLOTS every effect of the battle lives in, and which effect goes when a
// fifty-first is made.
//
// `[exe]` `effects/pool.md` in the disasm repo, 0x4874F0, 0x4875A0 and 0x487410 read
// whole. The exe keeps the slots in an ORDER of their own, and opens its front, the RUN,
// to reuse:
//
// - TAKING one (0x4874F0) always takes the order's first. Whatever effect still lives
//   in it is deleted there and then (0x487541..0x487545), and the slot goes to the
//   run's back (0x487570). With no run left nothing is taken and nothing is made
//   (0x487506).
// - GIVING one back (0x4875A0) puts it first, free (0x48760A).
// - KEEPING one (0x487410) takes it out of the run, which is one shorter from then on
//   (0x487469..0x48747B), until it is given back (0x4875FB..0x487605).
//
// So the run reads: the free slots, the last one freed first, then the used ones, the
// oldest first. A new effect takes the slot freed last, and when none is free the slot
// of the effect MADE longest ago that is not a kept one, however long it had still to
// go.
//
// Pure: it knows slots and who is in them, and nothing of what an effect is.

/** The run in the image, `[0x4D61D4]`: how many effects there can be. */
export const POOL_SLOTS = 50

/** One of the fifty. The same object for as long as the battle lasts, whoever lives in
 * it: what a tenant leaves behind for the next one belongs here (#763 has more). */
export interface Slot {
  readonly index: number
  /** The live count of a tenant that was made INERT, `[+0xA0]` = 2 with `[+0x54]`: the
   * next one's Init does not reset its particles for it (0x488104..0x488113), and starts
   * with this many counted. Null after any other, whose next starts clean
   * (`effects/pool.md` § What a slot keeps). */
  left: number | null
}

export interface EffectPool<Tenant> {
  /** The slot for an effect about to be made, or null when every slot is kept. The one
   * that lived in it goes first, through `destroy`, which gives its slot back. */
  take(destroy: (tenant: Tenant) => void): Slot | null
  /** Who a slot taken is for. */
  settle(slot: Slot, tenant: Tenant): void
  /** Who lives in it; null in a free one. */
  tenant(slot: Slot): Tenant | null
  /** Out of the run until it is given back. */
  keep(slot: Slot): void
  /** Its effect has gone. */
  give(slot: Slot): void
  /** The one made longest ago that is not kept, whose arrays go when the particle memory
   * is full (0x4873C0): the first of the run with somebody in it. */
  oldest(): Tenant | null
  /** How many slots are open to reuse, `[0x4D61D4]`. */
  run(): number
}

export function createEffectPool<Tenant>(): EffectPool<Tenant> {
  /** The slots in the pool's order: the run, and behind it the kept ones. */
  const order: Slot[] = Array.from({ length: POOL_SLOTS }, (_, index) => ({ index, left: null }))
  const tenants = new Map<Slot, Tenant>()
  let run = POOL_SLOTS

  return {
    take(destroy) {
      if (run === 0) return null
      const [slot] = order
      const oldest = tenants.get(slot)
      // Given back, it is the first again (0x48760A), and is taken from there.
      if (oldest !== undefined) destroy(oldest)
      order.splice(0, 1)
      order.splice(run - 1, 0, slot)
      return slot
    },
    settle: (slot, tenant) => void tenants.set(slot, tenant),
    tenant: (slot) => tenants.get(slot) ?? null,
    keep(slot) {
      const at = order.indexOf(slot)
      if (at >= run) throw new Error(`effectPool: slot ${slot.index} is kept already`)
      order.splice(at, 1)
      order.splice(run - 1, 0, slot)
      run -= 1
    },
    give(slot) {
      const at = order.indexOf(slot)
      tenants.delete(slot)
      if (at >= run) run += 1
      order.splice(at, 1)
      order.unshift(slot)
    },
    oldest() {
      for (const slot of order.slice(0, run)) {
        const one = tenants.get(slot)
        if (one !== undefined) return one
      }
      return null
    },
    run: () => run
  }
}
