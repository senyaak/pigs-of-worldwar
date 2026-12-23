// PHASE 002 (domain) — THE PARTICLE MEMORY (#807 R3, R4): where an array goes in it, what
// a full one costs, and what lies in it for the next. The memory alone, then filled
// directly under the battle's list: no scene is known to fill it. Pure, no Electron.
//
// `effects/memory.md` in the disasm repo: 0x486950 places an array, 0x486AB0 gives its
// place back, 0x4873C0 strips the oldest effect.

import { expect, test } from '@playwright/test'
import { createEffectList } from '../src/lib/game/effectList'
import type { EffectList } from '../src/lib/game/effectList'
import { MEMORY_BYTES, PARTICLE_BYTES, RECORD_BYTES, createEffectMemory } from '../src/lib/game/effectMemory'
import type { Block, EffectMemory } from '../src/lib/game/effectMemory'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { BLAST_EFFECT, HEAL_EFFECT, beginEffect, litEffect, waitedOn } from '../src/lib/game/effects'
import type { Effect } from '../src/lib/game/effects'
import { SPARK_MOTE, throwFlash } from '../src/lib/game/litDrum'
import { MOTE_DEAD } from '../src/lib/game/motes'
import { particleAt } from '../src/lib/game/particleSlots'
import { seeded } from '../src/lib/game/random'

const HERE = { x: 0, y: -100_000, z: 0 }

const never = (): void => {
  throw new Error('nothing was to be stripped')
}

const ask = (memory: EffectMemory, bytes: number, reclaim: () => void = never): Block => {
  const block = memory.ask(bytes, reclaim)
  if (block === null) throw new Error(`no place for ${bytes}`)
  return block
}

test('#807 R3: an array goes into the first gap that is longer than it', { tag: '@nodata' }, () => {
  const memory = createEffectMemory()
  const [first, , third] = [400, 40, 800, 40].map((bytes) => ask(memory, bytes))
  memory.freeParticles(first, [])
  memory.freeParticles(third, [])
  // exe: 0x4869CC..0x4869DB — a block that begins right where the array would end is in
  // its way, so a gap of its very length will not do…
  expect(ask(memory, 400).at).toBe(440)
  // …and one 40 bytes longer will.
  expect(ask(memory, 360).at).toBe(0)
})

test('#807 R4: an array ends before the memory does', { tag: '@nodata' }, () => {
  // exe: 0x486A06 — 0x523DC8..0x537DC8, and an end AT the last address is one too far.
  expect(MEMORY_BYTES).toBe(81_920)
  expect(createEffectMemory().ask(MEMORY_BYTES, () => {})).toBeNull()
  expect(createEffectMemory().ask(MEMORY_BYTES - RECORD_BYTES, never)).toEqual({ at: 0, bytes: 81_900 })
})

test('#807 R4: the room a stripped effect leaves is not looked at, and is the next one\'s', { tag: '@nodata' }, () => {
  const memory = createEffectMemory()
  const oldest = ask(memory, 40_000)
  ask(memory, 40_000)
  let tries = 0
  const strip = (): void => {
    tries += 1
    if (tries === 1) memory.freeParticles(oldest, [])
  }
  // exe: 0x486A18..0x486A28 — tried again from where it stood, not from the start: 40,000
  // bytes are free there and all four tries fail (0x486A2A).
  expect(memory.ask(4000, strip)).toBeNull()
  expect(tries).toBe(4)
  expect(ask(memory, 4000).at).toBe(0)
})

test('#807 R3: nothing in it is ever cleared', { tag: '@nodata' }, () => {
  const memory = createEffectMemory()
  const block = ask(memory, 3 * PARTICLE_BYTES)
  // exe: effects/memory.md — no array was ever there: zeros, which read as a particle that
  // is up at the world's origin and never ages.
  expect(memory.read(block).map(({ age, kind }) => [age, kind.ageStep, kind.type])).toEqual(Array(3).fill([0, 0, 0]))
  const spark = { ...particleAt(SPARK_MOTE, { x: 7, y: 8, z: 9 }), age: 30 }
  memory.freeParticles(block, [spark])
  const [left, ...rest] = memory.read(ask(memory, 3 * PARTICLE_BYTES))
  expect(left).toEqual(spark)
  // The slots of it that were never laid in are as the reset left them (0x486C1E).
  expect(rest.map(({ age }) => age)).toEqual([0xff, 0xff])
})

test('#807 R3: a cloud\'s records read as dead particles, one for every two', { tag: '@nodata' }, () => {
  const memory = createEffectMemory()
  const block = ask(memory, 4 * RECORD_BYTES)
  const record = (x: number): { x: number; y: number; z: number; dx: number; dy: number; dz: number } => ({
    x,
    y: 0,
    z: 0,
    dx: 1,
    dy: 2,
    dz: 3
  })
  memory.freeRecords(block, [1, 2, 3, 4].map(record))
  // exe: effects/cloud.md — 20 bytes each, the colour at +0x10, where a particle of 40 has
  // its age.
  const left = memory.read(ask(memory, 2 * PARTICLE_BYTES))
  expect(left.map(({ x }) => x)).toEqual([1, 3])
  expect(left.every(({ age }) => age >= MOTE_DEAD)).toBe(true)
})

// The list over it. A flash is asked for with as many places as it takes to fill the memory.

const list = (): EffectList => createEffectList(seeded(1))

const flash = (effects: EffectList, room: number, kept = false): Effect => {
  const made = effects.make(room, (berth) => {
    throwFlash(HERE, berth.particles)
    return Object.assign(litEffect(HERE, berth), { kept })
  })
  if (made === null) throw new Error('no slot')
  return made
}

const step = (effects: EffectList): void => {
  effects.owe(FRAME_SECONDS)
  effects.walk()
}

test('#807 R4: an effect with no place for its particles shows none, and the oldest loses its own', { tag: '@nodata' }, () => {
  const effects = list()
  const kept = flash(effects, 10, true)
  const oldest = flash(effects, 1000)
  const other = flash(effects, 1000)
  const late = flash(effects, 100)
  // exe: effects/memory.md § When the arena is full — the oldest that is not kept is
  // stripped there and then (0x4873C0), and the new one has no array (0x4880F3).
  expect([kept, oldest, other, late].map(({ lit }) => lit.length)).toEqual([2, 0, 2, 0])
  // Both are still in the list, and hold their slots…
  expect(effects.all()).toEqual([kept, oldest, other, late])
  // …and what is made next has the room.
  const next = flash(effects, 100)
  expect(next.lit).toHaveLength(2)
  expect(other.lit).toHaveLength(2)
  // Gone in their next update (0x48A5AA).
  step(effects)
  expect(effects.all()).toEqual([kept, other, next])
})

test('#807 R4: a stripped ring is not seen either', { tag: '@nodata' }, () => {
  const effects = list()
  effects.make(1, (berth) => beginEffect(HEAL_EFFECT, HERE, berth))
  step(effects)
  // Its ring alone, the oldest now.
  effects.clear(({ rings }) => rings.length > 0)
  const [ring] = effects.all()
  expect(ring.rings).toHaveLength(1)
  flash(effects, 2040)
  flash(effects, 100)
  // exe: 0x489C4B..0x489C54 — with no array the draw leaves ahead of the ring's (0x489C7B).
  expect(ring).toMatchObject({ stripped: true, rings: [] })
  expect(waitedOn(ring)).toBe(false)
  step(effects)
  expect(effects.all()).not.toContain(ring)
})

test('#807 R4: a cloud with no place for its records is not seen, and rolls nothing', { tag: '@nodata' }, () => {
  let rolls = 0
  const stream = seeded(1)
  const effects = createEffectList(() => {
    rolls += 1
    return stream()
  })
  // 80,800 bytes: room for a particle or two, and not for seventy records.
  const filler = flash(effects, 2020)
  const blast = effects.make(1, (berth) => beginEffect(BLAST_EFFECT, HERE, berth))
  if (blast === null) throw new Error('no slot')
  step(effects)
  // exe: 0x48C0A5..0x48C0B4 — with no array the cloud is finished as it is made, before a
  // record is filled: the only rolls are the filler's own two particles', three each.
  expect(rolls).toBe(2 * 3)
  const [, , cloud] = effects.all()
  expect(cloud).toMatchObject({ clouds: [], finished: true })
  expect(filler.lit).toEqual([])
  // Its next cloud, a frame later, has the filler's place, and the two are gone.
  step(effects)
  expect(effects.all()).not.toContain(cloud)
  expect(effects.all()).not.toContain(filler)
  expect(effects.all().flatMap(({ clouds }) => clouds.map(({ blobs }) => blobs.length))).toEqual([70])
})
