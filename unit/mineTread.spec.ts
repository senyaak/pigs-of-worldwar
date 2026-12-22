// WHICH STEPS OF A PIG'S FEET FIND A MINE (lib/game/mineTread.ts): every one but
// the three the water's own arms take, `weapons/wet-mine-tiles.md`.

import { test, expect } from '@playwright/test'

import type { Pig } from '../src/lib/game/game'
import { createMineTread } from '../src/lib/game/mineTread'
import { TrippedBy } from '../src/lib/game/trippedMine'

/** Wet from x = 0 on, and mined everywhere: every step asks the gate alone. */
const shore = (): { step: (x: number, down?: boolean) => boolean; by: TrippedBy[]; forget: () => void } => {
  const by: TrippedBy[] = []
  const tread = createMineTread({
    buried: () => true,
    wet: (x) => x >= 0,
    tread: (_x, _z, whose) => {
      by.push(whose)
      return true
    }
  })
  const pig = { position: { x: 0, y: 0, z: 0 } } as unknown as Pig
  return {
    by,
    step: (x, down = true) => {
      pig.position.x = x
      return tread.step(pig, down)
    },
    forget: () => tread.forget(pig)
  }
}

test('R2: a step on dry ground and one that stays in the water each set it off', { tag: '@nodata' }, () => {
  const dry = shore()
  dry.step(-20)
  // exe: 0x46BD0E — both points dry: on to the mine.
  expect(dry.step(-10)).toBe(true)
  const wading = shore()
  wading.step(10)
  // exe: 0x46BD16 — both wet: on to the mine as well.
  expect(wading.step(20)).toBe(true)
  // …and it is a pig's doing, which seats the mine (weapons/tripped-mine.md).
  expect(new Set([...dry.by, ...wading.by])).toEqual(new Set([TrippedBy.Pig]))
})

test('R2: the step INTO the water and the step OUT of it do not, and the next one does', { tag: '@nodata' }, () => {
  const into = shore()
  into.step(-10)
  into.by.length = 0
  // exe: 0x46BD18 — dry before, wet after: the splash's arm, which never comes
  // to the mine.
  expect(into.step(10)).toBe(false)
  expect(into.by).toEqual([])
  expect(into.step(10)).toBe(true)
  const out = shore()
  out.step(10)
  out.by.length = 0
  // exe: 0x46BE8C — wet before, dry after.
  expect(out.step(-10)).toBe(false)
  expect(out.by).toEqual([])
  expect(out.step(-10)).toBe(true)
})

test('R2: a pig coming down into the water finds none; one coming down on dry ground does', { tag: '@nodata' }, () => {
  const wet = shore()
  expect(wet.step(10, false), 'in the air').toBe(false)
  // exe: 0x46BC87 — feet down now, not before, and wet.
  expect(wet.step(10)).toBe(false)
  expect(wet.step(10)).toBe(true)
  const dry = shore()
  dry.step(-10, false)
  expect(dry.step(-10)).toBe(true)
})

test('R2: a pig that was off the map is met afresh where it comes back', { tag: '@nodata' }, () => {
  const { step, forget } = shore()
  step(-10)
  forget()
  // No step was made from (-10) to here: it stands in the water.
  expect(step(10)).toBe(true)
})
