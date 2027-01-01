// PHASE 002 (domain) — THERE ARE AT MOST FIFTY EFFECTS (#807 R1, R2): what the fifty-first
// does to the battle's list, to the walk going on over it, to a wait, to what was made
// and to the stream. The field over its pool; pure, no Electron. The slots alone:
// unit/effectPool.spec.ts.
//
// `effects/pool.md`, `effects/self-destroy.md`, `effects/child-first-update.md` in the
// disasm repo.

import { expect, test } from '@playwright/test'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import type { Effect } from '../src/lib/game/effects'
import { hungId } from '../src/lib/game/hungEffect'
import { JETPACK_KIND } from '../src/lib/game/jetpack'
import type { Point } from '../src/lib/game/pose'
import { createProjectileEffects } from '../src/lib/game/projectileEffects'
import type { Carrier, ProjectileEffects } from '../src/lib/game/projectileEffects'
import { seeded } from '../src/lib/game/random'
import type { Random } from '../src/lib/game/random'
import { trailOf } from '../src/lib/game/trailMap'

/** exe: weapons/round-arms.md — 17 MEDIC DART's kind, whose end is effect 0x3F. */
const MEDIC_DART_KIND = 36

/** High over the map, out of reach of the particles' floor (0x48A75A). */
const at = (x: number): Point => ({ x, y: -100_000, z: 0 })

/** Where each effect in the list was made, which tells them apart here. */
const places = (field: EffectField): number[] => field.all().map((one) => one.at.x)

/** A dart's finish, id 0x3F: a parent that lives a hundred updates and builds one ring on
 * its first (`effects/rows.md`, § Row 17). */
const darts = (field: EffectField, from: number, n: number): void => {
  for (let i = 0; i < n; i++) field.roundOver(MEDIC_DART_KIND, at(from + i))
}

const numbers = (field: EffectField, n: number): void => {
  for (let i = 0; i < n; i++) field.number(at(-1 - i), 10, 'damage')
}

const range = (from: number, n: number): number[] => Array.from({ length: n }, (_, i) => from + i)

const counted = (seed: number): { random: Random; rolls: () => number } => {
  const stream = seeded(seed)
  let n = 0
  return {
    random: () => {
      n++
      return stream()
    },
    rolls: () => n
  }
}

test('#807 R1: the fifty-first effect takes the place of the one made longest ago', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  darts(field, 0, 50)
  expect(places(field)).toEqual(range(0, 50))
  const [{ slot }] = field.all()
  darts(field, 50, 1)
  // exe: effects/pool.md, 0x4874F0 — the oldest is deleted there and then, and the new
  // one is built in its slot, at the end of the world's list.
  expect(places(field)).toEqual(range(1, 50))
  expect(field.all()[49].slot).toBe(slot)
})

test('#807 R1: no more than fifty at any time, whatever the stages build', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(4))
  for (let frame = 0; frame < 150; frame++) {
    if (frame < 60) field.blast(at(frame), 0x52)
    field.update(FRAME_SECONDS)
    expect(field.all().length).toBeLessThanOrEqual(50)
    const slots = field.all().map((one) => one.slot)
    expect(new Set(slots).size).toBe(slots.length)
  }
  field.update(FRAME_SECONDS)
  for (let frame = 0; frame < 100; frame++) field.update(FRAME_SECONDS)
  expect(field.all()).toEqual([])
})

test('#807 R2: a number is never the one that goes, and leaves fewer for the rest', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  numbers(field, 3)
  darts(field, 0, 60)
  // exe: effects/pool.md § Which effects are kept — 0x35 keeps its slot (0x488E6D).
  expect(places(field)).toEqual([-1, -2, -3, ...range(13, 47)])
})

test('#807 R1: a lit drum\'s flash and its sparks take a slot each, and go for want of one', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  const spark = (x: number): void => field.spark(() => ({ at: at(x), yaw: 0 }))
  field.lit(at(100))
  spark(101)
  darts(field, 0, 48)
  expect(places(field)).toEqual([100, 101, ...range(0, 48)])
  // exe: effects/pool.md § Which effects are kept — neither 0x13 nor 0x0A is one.
  darts(field, 48, 1)
  expect(places(field)).toEqual([101, ...range(0, 49)])
  // …and each takes the slot of the oldest in its turn.
  spark(102)
  field.lit(at(103))
  expect(places(field)).toEqual([...range(1, 48), 102, 103])
})

test('#807 R2: with fifty kept nothing is made, and nothing of it is rolled', { tag: '@nodata' }, () => {
  const { random, rolls } = counted(1)
  const field = createEffectField(random)
  numbers(field, 50)
  const before = rolls()
  field.roundOver(MEDIC_DART_KIND, at(0))
  field.streamers(at(0))
  field.streamer(at(0))
  field.marker(at(0))
  field.dark(at(0))
  field.lit(at(0))
  field.spark(() => ({ at: at(random()), yaw: 0 }))
  // exe: 0x487506 — no slot, no object, and so no Init to roll in.
  expect(field.all()).toHaveLength(50)
  expect(rolls()).toBe(before)
  // …until they are out, after their hundred updates (0x4870F5).
  for (let frame = 0; frame < 100; frame++) field.update(FRAME_SECONDS)
  expect(field.all()).toHaveLength(0)
  darts(field, 0, 50)
  expect(places(field)).toEqual(range(0, 50))
})

test('#807 R1: a turn is not held by an effect that went for want of a slot', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  field.landingDust(at(0))
  expect(field.busy()).toBe(true)
  numbers(field, 49)
  expect(field.busy()).toBe(true)
  field.marker(at(5))
  // The marker took the dust's slot, and no wait counts a marker. The remake's own wait:
  // what the exe's counts is #1189.
  expect(places(field)).not.toContain(0)
  expect(field.busy()).toBe(false)
})

test('#807 R1: a stage builds in its own parent\'s slot, and none after it goes off', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  // TNT's: a cloud, a ring and a burst on its first frame, more on 3, 4, 5 and 9
  // (`effects/rows.md`, § Row 15).
  field.blast(at(0), 0x59)
  numbers(field, 49)
  field.update(FRAME_SECONDS)
  // exe: effects/self-destroy.md — the cloud is given the slot of the parent, the only one
  // there is to give; the counter the tail goes on with is the cloud's, 0.
  const own = (): Effect[] => field.all().filter((one) => one.number === null)
  expect(own()).toHaveLength(1)
  expect(own()[0].clouds).toHaveLength(1)
  // …and it is stepped in this same walk, once, at its own place.
  expect(own()[0].frame).toBe(1)
  for (let frame = 0; frame < 10; frame++) field.update(FRAME_SECONDS)
  expect(own().flatMap((one) => [...one.rings, ...one.smoke])).toEqual([])
})

test('#807 R1: a child in its own parent\'s slot has the rest of the parent\'s update too', { tag: '@nodata' }, () => {
  // A bazooka's first frame: a cloud, then a burst of ten puffs of step 3
  // (`effects/rows.md`, § Row 1).
  const burst = (kept: number): { ages: number[]; slot: boolean } => {
    const field = createEffectField(seeded(1))
    field.blast(at(0), 0x53)
    const [parent] = field.all()
    const { slot } = parent
    numbers(field, kept)
    field.update(FRAME_SECONDS)
    const [one] = field.all().filter(({ number, particles }) => number === null && particles.room === 10)
    return { ages: one.particles.slots.map(({ age }) => age), slot: one.slot === slot }
  }
  // One slot is free and goes to the cloud, so the burst is given the parent's.
  // exe: 0x48A694, effects/self-destroy.md § The rest of the parent's update runs on the
  // child — two particle passes in the step it is born, that one and its own; § The child
  // reads row −1 — of 17 each, and still the ten the parent's row counts.
  expect(burst(48)).toEqual({ ages: Array(10).fill(2 * 17), slot: true })
  // With room for both it has its own alone.
  expect(burst(47)).toEqual({ ages: Array(10).fill(3), slot: false })
})

test('#807 R1: the walk goes on behind an effect destroyed ahead of it', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  // A bazooka's: a cloud and a burst on its first frame, five jets on its third
  // (`effects/rows.md`, § Row 1). Behind it TNT's: a cloud, a ring and a burst on its
  // first, another burst on its third (§ Row 15).
  field.blast(at(0), 0x53)
  field.blast(at(100), 0x59)
  field.update(FRAME_SECONDS)
  field.update(FRAME_SECONDS)
  const seen = (): [number, string, number][] =>
    field
      .all()
      .filter((one) => one.number === null)
      .map((one) => {
        const what = one.row !== null ? 'parent' : one.jets.length > 0 ? 'jet' : one.rings.length > 0 ? 'ring' : 'smoke'
        return [one.at.x, what, one.frame]
      })
  expect(seen()).toHaveLength(7)
  numbers(field, 43)
  field.update(FRAME_SECONDS)
  // The five jets are given the slots of the bazooka's own parent, of the TNT, which the
  // walk was to go to next, and of the first three children.
  // exe: 0x4A7EA5 — the saved next moves on when that very object is unlinked: the TNT is
  // not updated, and never builds its second burst, and what is left is, once: its third.
  expect(seen()).toEqual([
    [100, 'ring', 3],
    [100, 'smoke', 3],
    ...Array(5).fill([0, 'jet', 1])
  ])
})

test('#807 R1: a thrower of streamers with too few slots loses one of them', { tag: '@nodata' }, () => {
  // A count of 0.99 · 5 + 3 = 7 (0x48831D), into four slots.
  const field = createEffectField(() => 0.99)
  numbers(field, 46)
  field.streamers(at(0))
  const seen = (): number => field.all().filter((one) => one.streamers.length > 0).length
  // exe: effects/self-destroy.md — the Init's last act (0x48838B) makes whoever is in its
  // own slot inert, which is the last child to have been given it.
  expect(field.all()).toHaveLength(50)
  expect(seen()).toBe(3)
  field.update(FRAME_SECONDS)
  expect(field.all()).toHaveLength(49)
  expect(seen()).toBe(3)
})

test('#807 R1: a warp gives the slots back', { tag: '@nodata' }, () => {
  const field = createEffectField(seeded(1))
  numbers(field, 20)
  darts(field, 0, 30)
  const last = field.all()[49].slot
  field.clear()
  expect(field.all()).toEqual([])
  darts(field, 0, 50)
  expect(places(field)).toEqual(range(0, 50))
  // exe: 0x4A6A78 deletes them in the list's order, and 0x48760A puts each slot first: the
  // last one's is the first to be used again.
  expect(field.all()[0].slot).toBe(last)
})

test('#807 R1: two battles on one seed lose the same effects', { tag: '@nodata' }, () => {
  const run = (): string[] => {
    const field = createEffectField(seeded(9))
    const seen: string[] = []
    for (let frame = 0; frame < 120; frame++) {
      if (frame % 2 === 0) field.blast(at(frame), 0x59)
      if (frame % 5 === 0) field.number(at(-frame), 5, 'heal')
      if (frame % 9 === 0) field.streamers(at(frame))
      field.update(FRAME_SECONDS)
      seen.push(JSON.stringify(field.all()))
    }
    return seen
  }
  expect(run()).toEqual(run())
})

interface Hung {
  field: EffectField
  hangs: ProjectileEffects
  ids: () => number[]
  frame: (...carriers: Carrier[]) => void
}

const hung = (): Hung => {
  const field = createEffectField(() => 0.5)
  const hangs = createProjectileEffects(field, () => 0.5)
  const ended = new Map<Carrier['key'], number>()
  return {
    field,
    hangs,
    ids: () => field.all().flatMap((one) => (one.hung === null ? [] : [hungId(one.hung.art)])),
    frame(...carriers) {
      field.owe(FRAME_SECONDS)
      hangs.update(
        carriers.map((one) => {
          const frames = (ended.get(one.key) ?? 0) + 1
          ended.set(one.key, frames)
          return { ...one, frames }
        })
      )
      field.walk()
    }
  }
}

const flying = (kind: number, more: Partial<Carrier> = {}): Carrier => ({
  key: `kind ${kind}`,
  kind,
  trail: trailOf(kind),
  at: at(0),
  velocity: { x: 300, y: 0, z: 0 },
  frames: 0,
  arming: 0,
  sinking: false,
  ...more
})

test('#807 R1: a rocket flies on without the trail that went for want of a slot', { tag: '@nodata' }, () => {
  const { field, ids, frame } = hung()
  frame(flying(10))
  frame(flying(10))
  expect(ids()).toEqual([0x14])
  darts(field, 0, 50)
  // exe: 0x489B70, 0x489B93 — unlinked from its projectile's chain by its destructor.
  expect(ids()).toEqual([])
  // Its trail is a thing of the second counted frame alone (0x43674D): there is no other.
  frame(flying(10))
  frame(flying(10))
  expect(ids()).toEqual([])
  frame()
})

test('#807 R2: a pack\'s jet outlives its smoke, and a pack with no slot has neither', { tag: '@nodata' }, () => {
  const pack = hung()
  pack.frame(flying(JETPACK_KIND))
  const made = pack.ids()
  expect(made).toContain(0x21)
  expect(made).toContain(0x22)
  darts(pack.field, 0, 50)
  // exe: effects/pool.md § Which effects are kept — 0x21 is one, 0x22 is not.
  expect(pack.ids().every((id) => id === 0x21)).toBe(true)
  expect(pack.ids().length).toBeGreaterThan(0)

  const none = hung()
  numbers(none.field, 50)
  none.frame(flying(JETPACK_KIND))
  // exe: 0x488CFD, 0x488D07 — the smoke is built by the jet's Init, so with no jet there
  // is no Init and no smoke.
  expect(none.ids()).toEqual([])
})

test('#807 R1: the water finishes the next on a chain when the one before it went for its slot', { tag: '@nodata' }, () => {
  const { field, hangs, ids, frame } = hung()
  const pack = flying(JETPACK_KIND)
  frame(pack)
  hangs.letGo(pack)
  frame(pack)
  // The jet is out; its smoke is ahead of the let-go pack's trail.
  expect(ids()).toEqual([0x22, 0x14])
  // One more than there is room for, of a kind that builds nothing in its turn.
  for (let left = 51 - field.all().length; left > 0; left--) field.streamer(at(0))
  expect(ids()).toEqual([0x14])
  frame({ ...pack, sinking: true })
  // exe: 0x489B93 — a destroyed effect is off the chain, so the first the water finds on it
  // (`weapons/jetpack-doused.md`) is the trail.
  expect(ids()).toEqual([])
})
