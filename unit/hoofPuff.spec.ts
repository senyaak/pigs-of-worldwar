// PHASE 002 (domain) — the puff a hoof throws, effects 0x27..0x2D. Pure.
//
// Every number below is asserted against the reading in the disasm repo's
// `effects/hoof-puff.md` (and `effects/cloud.md` for the record laws), not
// against what the code came to.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { HOOF_BONES, hoofAt } from '../src/lib/game/footsteps'
import type { Pig } from '../src/lib/game/game'
import { HOOF_PUFF_DEFAULT, hoofPuffOf, throwHoofPuff } from '../src/lib/game/hoofPuff'
import { nightFor } from '../src/lib/game/sky'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point, Pose } from '../src/lib/game/pose'

/** A fixed roll, so a run is the same run every time. */
const rolling = (): (() => number) => {
  let seed = 12345
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x80000000
  }
}

/** …and how many times it was asked. */
const counted = (): { random: () => number; rolls: () => number } => {
  const stream = rolling()
  let n = 0
  return {
    random: () => {
      n++
      return stream()
    },
    rolls: () => n
  }
}

const AT: Point = { x: 100, y: -40, z: 300 }

const frames = (field: EffectField, n: number): void => {
  for (let i = 0; i < n; i++) field.update(FRAME_SECONDS)
}

/**
 * What each terrain type throws: the effect id the switch's third register
 * carries, and the colour the records wear — or no cloud at all.
 *
 * exe: effects/hoof-puff.md — the ids are `edi` off the twelve-way switch
 * (0x4750f9..0x47519f, table 0x4754B8); the colours are the (id, colour) pairs
 * laid on the stack at 0x4892e5..0x48934d, red in bits 10..14; ids 0x2C and 0x2D
 * get no count out of the table at 0x4896F4 (0x489276), so no cloud.
 */
const PER_TYPE: { type: number; id: number; colour: [number, number, number] | null }[] = [
  { type: 0, id: 0x2a, colour: [10, 8, 3] }, // 0x2903
  { type: 1, id: 0x28, colour: [0, 4, 0] }, // 0x0080
  { type: 2, id: 0x2d, colour: null },
  { type: 3, id: 0x2d, colour: null },
  { type: 4, id: 0x27, colour: [13, 13, 16] }, // 0x35B0
  { type: 5, id: 0x2d, colour: null },
  { type: 6, id: 0x2d, colour: null },
  { type: 7, id: 0x29, colour: [7, 5, 0] }, // 0x1CA0
  { type: 8, id: 0x2b, colour: [15, 15, 15] }, // 0x3DEF
  { type: 9, id: 0x2b, colour: [15, 15, 15] }, // 0x3DEF
  { type: 10, id: 0x2a, colour: [10, 8, 3] }, // 0x2903
  { type: 11, id: 0x2c, colour: null }
]

test('a step on each ground asks for its own id, and its own cloud or none', { tag: '@nodata' }, () => {
  for (const { type, id, colour } of PER_TYPE) {
    expect(hoofPuffOf(type), `type ${type}'s id`).toBe(id)
    const { id: made, cloud } = throwHoofPuff(type, AT, false, rolling())
    expect(made, `type ${type}'s effect`).toBe(id)
    if (colour === null) {
      expect(cloud, `type ${type} throws nothing`).toBeNull()
      continue
    }
    expect(cloud, `type ${type} throws a cloud`).not.toBeNull()
    if (cloud === null) continue
    expect(cloud.colours, `type ${type}'s colour`).toEqual(Array(20).fill(colour))
  }
  // exe: effects/hoof-puff.md, 0x475195 — anything past type 11 takes the
  // default arm, which is stone's, 0x2D.
  expect(hoofPuffOf(12)).toBe(HOOF_PUFF_DEFAULT)
  expect(HOOF_PUFF_DEFAULT).toBe(0x2d)
})

test('the cloud: twenty records in the cone, gravity 10, size 2', { tag: '@nodata' }, () => {
  const { cloud } = throwHoofPuff(7, AT, false, rolling())
  expect(cloud).not.toBeNull()
  if (cloud === null) return
  // exe: effects/hoof-puff.md, 0x489268 — `[+0x6E]` = 20 for ids 0x27..0x2B.
  expect(cloud.blobs).toHaveLength(20)
  // exe: effects/hoof-puff.md, 0x48939c — `0x489740(1, 1, 10, colour, 0, 0)`: the
  // gravity byte is 10.
  expect(cloud.gravity).toBe(10)
  // exe: effects/hoof-puff.md, 0x489475 — `[+0x7E]` = 2.
  expect(cloud.size).toBe(2)
  // exe: effects/hoof-puff.md, 0x48946f — `[+0x76]` = 0x14.
  expect(cloud.step).toBe(20)
  // exe: effects/cloud.md, 0x489740 — every record starts on the effect's own
  // position, and up 1 sends each one UP (Y-down here, so a negative dy)
  // between once and twice 32·cos(pitch) >> 3 per unit of `up`.
  for (const blob of cloud.blobs) {
    expect({ x: blob.x, y: blob.y, z: blob.z }).toEqual(AT)
    expect(blob.dy).toBeLessThan(0)
    expect(blob.dy).toBeGreaterThanOrEqual(-64)
  }
})

test('#807: a puff is an effect of the list for five updates, the first in the step of the hoof', { tag: '@nodata' }, () => {
  const { random, rolls } = counted()
  const field = createEffectField(random)
  field.hoof(7, AT)
  // exe: effects/cloud.md, 0x489890 — three draws a record, all of them as Init fills
  // the twenty (0x489740, called at 0x48946A).
  expect(rolls()).toBe(60)
  const [effect] = field.all()
  const ages: number[] = []
  while (field.all().length > 0) {
    frames(field, 1)
    if (field.all().length > 0 && effect.hoof !== null && effect.hoof.cloud !== null) ages.push(effect.hoof.cloud.age)
  }
  // exe: effects/hoof-puff.md, 0x48946f and 0x4890be — an age step of 0x14, so the
  // fifth update is the last (0x48A796) and the walk deletes it there.
  expect(ages).toEqual([20, 40, 60, 80])
  // …and a cloud's step draws nothing (effects/cloud.md, 0x48a7e0).
  expect(rolls()).toBe(60)
})

test('#807: stone and the lava tile make an effect that shows nothing and stands as long', { tag: '@nodata' }, () => {
  for (const { type, id } of PER_TYPE.filter((one) => one.colour === null)) {
    const { random, rolls } = counted()
    const field = createEffectField(random)
    field.hoof(type, AT)
    // exe: effects/hoof-puff.md, 0x475404 — the footstep builds its effect whatever
    // the id; 0x489276 — no count for 0x2C and 0x2D, so no record and no draw.
    expect(field.all().map((one) => one.hoof)).toEqual([{ id, cloud: null }])
    frames(field, 4)
    expect(field.all(), `type ${type} after four updates`).toHaveLength(1)
    // exe: 0x4890be — the one particle's age step 0x14.
    frames(field, 1)
    expect(field.all(), `type ${type} after five`).toHaveLength(0)
    expect(rolls()).toBe(0)
  }
})

test('#807: a hoof between two frames of the older effects steps at once, and then on its own frames', { tag: '@nodata' }, () => {
  const field = createEffectField(rolling())
  field.hoof(7, AT)
  frames(field, 1)
  const age = (n: number): number | undefined => field.all()[n]?.hoof?.cloud?.age
  // The battle's step is under half a frame: the older one waits for the rest of it.
  field.hoof(7, AT)
  field.update(FRAME_SECONDS * 0.4)
  // exe: 0x4A896B, effects/child-first-update.md § The two cases — a pig has the
  // effects behind it in the list, so the walk that updates it comes to its puff.
  expect([age(0), age(1)]).toEqual([20, 20])
  field.update(FRAME_SECONDS * 0.6)
  expect([age(0), age(1)]).toEqual([40, 20])
  field.update(FRAME_SECONDS * 0.4)
  expect([age(0), age(1)]).toEqual([40, 40])
})

test('#807: nothing waits on a hoof, and it holds no other effect longer', { tag: '@nodata' }, () => {
  const field = createEffectField(rolling())
  field.hoof(7, AT)
  field.hoof(2, AT)
  // The remake's own until #1189: a step held no turn before it was an effect.
  expect(field.busy()).toBe(false)
  frames(field, 2)
  expect(field.busy()).toBe(false)
})

test('#807: a hoof behind a blast has what the blast builds stepped the frame it is made', { tag: '@nodata' }, () => {
  const field = createEffectField(rolling())
  field.blast(AT, 0x4c)
  field.hoof(7, AT)
  frames(field, 1)
  // exe: effects/child-first-update.md § The two cases, 0x4A896B — the blast has a
  // next object, the hoof's effect, so the walk goes on to the cloud it made.
  // effects/cloud.md, 0x48C118 — an age step of 5.
  expect(field.all().flatMap((one) => one.clouds).map((cloud) => cloud.age)).toEqual([5])
})

test('#763 R2: at night only the water throws a cloud, and the rest roll nothing', { tag: '@nodata' }, () => {
  // exe: effects/hoof-puff.md, 0x48936c..0x489396 — moods 2, 3 and 4 fill id 0x27
  // alone; the others' records are never aimed (0x489890), so nothing is drawn off
  // the stream for them.
  for (const { type, id, colour } of PER_TYPE) {
    const { random, rolls } = counted()
    const field = createEffectField(random, true)
    field.hoof(type, AT)
    const [{ hoof }] = field.all()
    if (hoof === null) throw new Error('no hoof puff in the list')
    expect(hoof.id, `type ${type}'s id at night`).toBe(id)
    expect(hoof.cloud === null ? null : hoof.cloud.colours[0], `type ${type} at night`).toEqual(id === 0x27 ? colour : null)
    expect(rolls(), `type ${type}'s rolls at night`).toBe(id === 0x27 ? 60 : 0)
    // exe: 0x4890be — five updates, cloud or none.
    frames(field, 4)
    expect(field.all()).toHaveLength(1)
    frames(field, 1)
    expect(field.all()).toHaveLength(0)
  }
})

/** exe: sky/notes.md, the mood of each map by its record — BAY and CREEPY2 the night's,
 * 2; TRENCH the ominous one, 5; DEVI the desert's, 1; LUNAR1 the space one, 10, which
 * is as dark and no night. */
const NIGHTS: [string, boolean][] = [
  ['BAY', true],
  ['CREEPY2', true],
  ['DEVI', false],
  ['TRENCH', false],
  ['LUNAR1', false]
]

test('#763 R2: a night map is one of moods 2, 3 and 4', { tag: '@nodata' }, () => {
  // exe: effects/hoof-puff.md, 0x48936c..0x48938d — the word [0x520708] against 2, 3
  // and 4; the moods are sky/notes.md's per-map table.
  for (const [map, night] of NIGHTS) expect(nightFor(map), map).toBe(night)
})

test('the puff comes off the hoof: bone 11 for foot 1, bone 14 for foot 2, the feet for 0', { tag: '@nodata' }, () => {
  // exe: effects/hoof-puff.md, 0x475293 and 0x475311 — the bone-to-world call
  // 0x440fb0 gets bone 11 (0x0B) for foot 1 and bone 14 (0x0E) for foot 2, with
  // the offset words zeroed at 0x4750b3..0x4750bd.
  expect(HOOF_BONES).toEqual({ 1: 11, 2: 14 })
  const asked: { bone: number; offset: Point }[] = []
  const posed: Pose = {
    boneToWorld: (_pig, bone, offset) => {
      asked.push({ bone, offset })
      return { x: bone, y: 0, z: 0 }
    }
  }
  const pig = { position: { x: 5, y: 6, z: 7 } } as unknown as Pig
  expect(hoofAt(posed, pig, 1)).toEqual({ x: 11, y: 0, z: 0 })
  expect(hoofAt(posed, pig, 2)).toEqual({ x: 14, y: 0, z: 0 })
  expect(asked).toEqual([
    { bone: 11, offset: { x: 0, y: 0, z: 0 } },
    { bone: 14, offset: { x: 0, y: 0, z: 0 } }
  ])
  // exe: effects/hoof-puff.md, 0x4751da..0x475270 — foot 0 is the body's position
  // less its shape's foot offset: the feet, where the remake stands a pig.
  expect(hoofAt(posed, pig, 0)).toEqual(pig.position)
  expect(asked).toHaveLength(2)
  // A pig with no posed body answers with its feet.
  expect(hoofAt(NO_POSE, pig, 1)).toEqual(pig.position)
})
