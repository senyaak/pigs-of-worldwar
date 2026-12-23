// PHASE 002 (domain) — THE FIFTY SLOTS (#807 R1, R2): the order they are taken in, given
// back in and kept in. The slots alone, with names for tenants; no effect, no Electron.
// What the limit does to a battle's effects: unit/effectLimit.spec.ts.
//
// `effects/pool.md` in the disasm repo: 0x4874F0 takes one, 0x4875A0 gives one back,
// 0x487410 keeps one.

import { expect, test } from '@playwright/test'
import { POOL_SLOTS, createEffectPool } from '../src/lib/game/effectPool'
import type { EffectPool, Slot } from '../src/lib/game/effectPool'

interface Rig {
  pool: EffectPool<string>
  slots: Map<string, Slot>
  /** Make one; what it destroyed is in `gone`. False when nothing was made. */
  make: (name: string) => boolean
  end: (name: string) => void
  gone: string[]
}

const slotOf = (slots: Map<string, Slot>, name: string): Slot => {
  const slot = slots.get(name)
  if (slot === undefined) throw new Error(`${name} has no slot`)
  return slot
}

const rig = (): Rig => {
  const pool = createEffectPool<string>()
  const slots = new Map<string, Slot>()
  const gone: string[] = []
  const end = (name: string): void => {
    pool.give(slotOf(slots, name))
    slots.delete(name)
  }
  return {
    pool,
    slots,
    gone,
    end,
    make(name) {
      const slot = pool.take((oldest) => {
        gone.push(oldest)
        end(oldest)
      })
      if (slot === null) return false
      pool.settle(slot, name)
      slots.set(name, slot)
      return true
    }
  }
}

const fill = (make: Rig['make'], n: number, prefix = 'e'): void => {
  for (let i = 0; i < n; i++) expect(make(`${prefix}${i}`)).toBe(true)
}

test('#807 R1: fifty live at once, and the fifty-first takes the slot of the oldest', { tag: '@nodata' }, () => {
  const { pool, slots, make, gone } = rig()
  // exe: effects/pool.md, [0x4D61D4] = 50 in the image.
  expect(POOL_SLOTS).toBe(50)
  fill(make, 50)
  expect(gone).toEqual([])
  expect(new Set(slots.values()).size).toBe(50)
  const first = slotOf(slots, 'e0')
  make('new')
  // exe: 0x487541..0x487545 — the tenant of the order's first is deleted, and its slot is
  // the one handed out.
  expect(gone).toEqual(['e0'])
  expect(slotOf(slots, 'new')).toBe(first)
  // exe: 0x487570 — the slot went to the back, so the next to go is the second made.
  make('newer')
  expect(gone).toEqual(['e0', 'e1'])
  expect(pool.run()).toBe(50)
})

test('#807 R1: a freed slot is reused first, the last one freed ahead of the others', { tag: '@nodata' }, () => {
  const { slots, make, end, gone } = rig()
  fill(make, 50)
  const [tenth, thirtieth] = [slotOf(slots, 'e10'), slotOf(slots, 'e30')]
  end('e10')
  end('e30')
  make('a')
  make('b')
  // exe: 0x48760A — a slot given back goes to the order's front.
  expect(slotOf(slots, 'a')).toBe(thirtieth)
  expect(slotOf(slots, 'b')).toBe(tenth)
  expect(gone).toEqual([])
  make('c')
  expect(gone).toEqual(['e0'])
})

test('#807 R2: a kept one is passed by, and the run is one shorter until it goes', { tag: '@nodata' }, () => {
  const { pool, slots, make, end, gone } = rig()
  fill(make, 3, 'kept')
  for (let i = 0; i < 3; i++) pool.keep(slotOf(slots, `kept${i}`))
  // exe: 0x487469..0x48747B — out of the run, which goes down by one.
  expect(pool.run()).toBe(47)
  fill(make, 47)
  expect(gone).toEqual([])
  fill(make, 47, 'f')
  expect(gone).toEqual(Array.from({ length: 47 }, (_, i) => `e${i}`))
  const slot = slotOf(slots, 'kept1')
  end('kept1')
  // exe: 0x4875FB..0x487605 — a slot from beyond the run opens it by one again.
  expect(pool.run()).toBe(48)
  make('last')
  expect(slotOf(slots, 'last')).toBe(slot)
  expect(gone).toHaveLength(47)
  // …and one from inside it does not.
  end('last')
  expect(pool.run()).toBe(48)
})

test('#807 R2: with every slot kept nothing is made and nobody goes', { tag: '@nodata' }, () => {
  const { pool, slots, make, end, gone } = rig()
  fill(make, 50)
  for (const slot of slots.values()) pool.keep(slot)
  // exe: 0x487506 — a run of nothing hands out nothing.
  expect(make('none')).toBe(false)
  expect(gone).toEqual([])
  end('e7')
  expect(make('one')).toBe(true)
})
