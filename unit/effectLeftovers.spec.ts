// PHASE 002 (domain) — WHAT A SLOT HANDS ON (#807 R3): the effect made in the slot of a
// swamp death's thrower of streamers, id 0x03, starts with that one's count and with what
// lies in the particle memory. The field over its pool and its memory; pure, no Electron.
// The memory alone: unit/effectMemory.spec.ts.
//
// `effects/pool.md` in the disasm repo, § `[+0xA0]`, the inert state: 0x48838B leaves the 2,
// and 0x488104 reads it.

import { expect, test } from '@playwright/test'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import type { Effect } from '../src/lib/game/effects'
import { NO_DRIFT, PuffId } from '../src/lib/game/hurtPuff'
import type { HurtPuff } from '../src/lib/game/hurtPuff'
import { FLASH_MOTE } from '../src/lib/game/litDrum'
import { liveMotes } from '../src/lib/game/particleSlots'

/** exe: weapons/round-arms.md — 17 MEDIC DART's kind, whose end is effect 0x3F. */
const MEDIC_DART_KIND = 36

/** High over the map, out of reach of the particles' floor (0x48A75A). */
const HERE = { x: 0, y: -100_000, z: 0 }
const THERE = { x: 500, y: -100_000, z: 0 }

/** Every death alike: five streamers, and so the same places in the memory. */
const battle = (): EffectField => createEffectField(() => 0.5)

const frames = (field: EffectField, n: number): void => {
  for (let i = 0; i < n; i++) field.update(FRAME_SECONDS)
}

/** A pig dead on swampy ground: its blast, then its streamers (0x46896C, 0x4689B4). */
const death = (field: EffectField): void => {
  field.blast(HERE, 0x42)
  field.streamers(HERE)
}

/** The second cloud of the death just died, the near-black one, on its second frame. */
const secondCloud = (field: EffectField): Effect => {
  frames(field, 2)
  const found = field.all().find(({ clouds }) => clouds.some(({ colours }) => colours[0].join() === '4,3,0'))
  if (found === undefined) throw new Error('the death threw no second cloud')
  return found
}

/** How many updates more it stays in the list, up to a limit. */
const stays = (field: EffectField, one: Effect, limit = 300): number => {
  let n = 0
  while (field.all().includes(one) && n < limit) {
    frames(field, 1)
    n += 1
  }
  return n
}

test('#807 R3: a death\'s second cloud is made in the slot its thrower of streamers left', { tag: '@nodata' }, () => {
  const field = battle()
  death(field)
  const thrower = field.all()[1].slot
  // exe: effects/pool.md § The inert state — the thrower goes in its first update and its
  // slot is the next one handed out (0x48760A).
  const cloud = secondCloud(field)
  expect(cloud.slot).toBe(thrower)
  // Over memory nothing has used it is as it should be: twenty steps of 5 (0x48C11F), of
  // which it has had one.
  expect(cloud.clouds[0].blobs).toHaveLength(70)
  expect(stays(field, cloud)).toBe(19)
})

test('#807 R3: over a particle that is out the cloud plays, and then stands unseen in its slot', { tag: '@nodata' }, () => {
  const field = battle()
  death(field)
  frames(field, 200)
  expect(field.all()).toEqual([])
  // The second death's is given the place of the first one's, whose particle died there.
  death(field)
  const cloud = secondCloud(field)
  expect(cloud.clouds[0].blobs).toHaveLength(70)
  frames(field, 18)
  expect(cloud.clouds).toHaveLength(1)
  frames(field, 1)
  // exe: effects/pool.md — the count it inherited, 1, refused it its own particle, and
  // nothing is left to take the count to 0.
  expect(cloud.clouds).toEqual([])
  frames(field, 300)
  expect(field.all()).toEqual([cloud])
  expect(field.busy()).toBe(false)
  // …until the pool takes its slot, as the oldest (0x487541).
  for (let n = 0; n < 50; n++) field.roundOver(MEDIC_DART_KIND, HERE)
  expect(field.all()).not.toContain(cloud)
})

test('#807 R3: over a particle that is still up the cloud is cut short', { tag: '@nodata' }, () => {
  const field = battle()
  death(field)
  const cut = secondCloud(field)
  frames(field, 10)
  // Eleven steps of 5.
  expect(cut.clouds[0].age).toBe(55)
  // A warp deletes it as it is, with its particle up.
  field.clear()
  death(field)
  const cloud = secondCloud(field)
  // exe: effects/pool.md — the step 5 goes onto the age that lies there, so the entry is out
  // after (100 − 55) / 5 = 9 steps, of which it has had one, and the cloud with it.
  expect(stays(field, cloud)).toBe(8)
  expect(cloud.clouds).toHaveLength(1)
  expect(cloud.clouds[0].age).toBe(45)
})

test('#807 R3: a ring in that slot lasts by its own age step, one of 1 too', { tag: '@nodata' }, () => {
  const field = battle()
  field.streamers(HERE)
  const thrower = field.all()[0].slot
  field.blast(HERE, 0x60)
  frames(field, 1)
  const ring = field.all().find(({ rings }) => rings.length > 0)
  if (ring === undefined) throw new Error('the blast threw no ring')
  expect(ring.slot).toBe(thrower)
  // exe: 0x48C82C..0x48C844 — the spawner always writes the step, at least 1, into the
  // particle that lies there, a zero over memory nothing has used. The blast was the last
  // thing made, so its ring takes its first step a frame later, and is out on its hundredth.
  expect(ring.particles.slots.map(({ age, kind }) => [age, kind.ageStep])).toEqual([[0, 1]])
  expect(stays(field, ring)).toBe(100)
})

/** What a pig let go, in the slot a thrower of streamers has left. */
const puffAfter = (field: EffectField, id: PuffId): { one: Effect; puff: HurtPuff } => {
  field.streamers(HERE)
  frames(field, 1)
  field.puff(id, HERE, NO_DRIFT)
  const [one] = field.all().filter(({ puff }) => puff !== null)
  if (one.puff === null) throw new Error('there is no puff')
  return { one, puff: one.puff }
}

test('#807 R3: a puff over memory nothing has used is never seen and never ends', { tag: '@nodata' }, () => {
  const field = battle()
  const { one, puff } = puffAfter(field, PuffId.Breath)
  for (let n = 0; n < 200; n++) {
    // exe: effects/pool.md, case 2 — zeros read as particles that are up, so its own find
    // no slot in the array and run past its end (0x48A890..0x48A8A6).
    expect(liveMotes(puff.slots)).toEqual([])
    frames(field, 1)
  }
  expect(field.all()).toEqual([one])
})

test('#807 R3: a puff over particles still up shows them too, and ends early by them', { tag: '@nodata' }, () => {
  const alone = battle()
  alone.puff(PuffId.EarSteam, HERE, NO_DRIFT)
  const [own] = alone.all()
  // The last of its five is laid on its fourth update and lives twenty (`ageStep` 5).
  expect(stays(alone, own)).toBe(23)

  const field = battle()
  field.streamers(HERE)
  field.lit(THERE)
  frames(field, 3)
  field.clear()
  // The puff's place is the flash's, behind five streamers.
  const { one, puff } = puffAfter(field, PuffId.EarSteam)
  const strays = (): number[] =>
    liveMotes(puff.slots)
      .filter(({ kind }) => kind.type === FLASH_MOTE.type)
      .map(({ age }) => age)
  // exe: effects/pool.md, case 3 — they go on where they were, at the age they had…
  expect(strays()).toEqual([21, 21])
  expect(liveMotes(puff.slots)[0].x).toBeCloseTo(THERE.x, -2)
  frames(field, 11)
  expect(strays()).toEqual([98, 98])
  frames(field, 1)
  expect(strays()).toEqual([])
  // …and each that goes out counts against the puff, which had one counted for the two: it
  // is over with its last particle still up.
  expect(12 + stays(field, one)).toBe(22)
  expect(liveMotes(puff.slots)).toHaveLength(1)
})

test('#807 R3: any other effect\'s slot is handed on clean', { tag: '@nodata' }, () => {
  const field = battle()
  field.lit(HERE)
  frames(field, 3)
  field.clear()
  field.puff(PuffId.EarSteam, HERE, NO_DRIFT)
  const [{ puff }] = field.all()
  // exe: 0x48810D..0x48813F — the array reset and the count 0, then its one particle.
  if (puff === null) throw new Error('there is no puff')
  expect(liveMotes(puff.slots)).toHaveLength(1)
  expect(puff.live).toBe(1)
})

test('#807 R3: two battles on one seed inherit the same', { tag: '@nodata' }, () => {
  const run = (): string[] => {
    const field = battle()
    const seen: string[] = []
    for (let frame = 0; frame < 150; frame++) {
      if (frame % 13 === 0) death(field)
      if (frame % 4 === 1) field.puff(PuffId.Breath, THERE, NO_DRIFT)
      if (frame % 7 === 2) field.lit(HERE)
      frames(field, 1)
      seen.push(JSON.stringify(field.all()))
    }
    return seen
  }
  expect(run()).toEqual(run())
})
