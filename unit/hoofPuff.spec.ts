// PHASE 002 (domain) — the puff a hoof throws, effects 0x27..0x2D. Pure.
//
// Every number below is asserted against the reading in the disasm repo's
// `effects/hoof-puff.md` (and `effects/cloud.md` for the record laws), not
// against what the code came to.

import { test, expect } from '@playwright/test'

import { CLOUD_DEAD, advanceCloud, cloudSpent } from '../src/lib/game/cloud'
import { HOOF_BONES, hoofAt } from '../src/lib/game/footsteps'
import type { Pig } from '../src/lib/game/game'
import { HOOF_PUFF_DEFAULT, hoofPuffOf, throwHoofPuff } from '../src/lib/game/hoofPuff'
import { NO_POSE } from '../src/lib/game/pose'
import type { Point, Pose } from '../src/lib/game/pose'
import { isNight } from '../src/lib/game/sky'

/** A fixed roll, so a run is the same run every time. */
const rolling = (): (() => number) => {
  let seed = 12345
  return () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x80000000
  }
}

const AT: Point = { x: 100, y: -40, z: 300 }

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
    const cloud = throwHoofPuff(type, false, AT, rolling())
    if (colour === null) {
      expect(cloud, `type ${type} throws nothing`).toBeNull()
      continue
    }
    expect(cloud, `type ${type} throws a cloud`).not.toBeNull()
    if (cloud === null) continue
    expect(cloud.colour, `type ${type}'s colour`).toEqual(colour)
  }
  // exe: effects/hoof-puff.md, 0x475195 — anything past type 11 takes the
  // default arm, which is stone's, 0x2D.
  expect(hoofPuffOf(12)).toBe(HOOF_PUFF_DEFAULT)
  expect(HOOF_PUFF_DEFAULT).toBe(0x2d)
})

test('the cloud: twenty records in the cone, gravity 10, size 2, five frames', { tag: '@nodata' }, () => {
  const cloud = throwHoofPuff(7, false, AT, rolling())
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
  // exe: effects/cloud.md, 0x48a7e0 — the age steps by `[+0x76]`; 100 / 20 is
  // five frames, and the draw and the step both stop at 100.
  for (let frame = 1; frame <= 5; frame++) {
    expect(cloudSpent(cloud), `still up before frame ${frame}`).toBe(false)
    advanceCloud(cloud)
  }
  expect(cloud.age).toBe(CLOUD_DEAD)
  expect(cloudSpent(cloud)).toBe(true)
})

test('on a night map only the water puffs', { tag: '@nodata' }, () => {
  // exe: sky/notes.md — moods 2, 3 and 4 are the night ones; BAY is mood 2 and
  // ROAD mood 6 (the mission records at 0x4D5210, lib/game/sky.ts MAP_SKY).
  expect(isNight('BAY')).toBe(true)
  expect(isNight('ROAD')).toBe(false)
  // exe: effects/hoof-puff.md, 0x48936c..0x489396 — with the mood at 2, 3 or 4
  // every id but 0x27 is turned away before the fill.
  for (const { type, id, colour } of PER_TYPE) {
    const cloud = throwHoofPuff(type, true, AT, rolling())
    if (colour !== null && id === 0x27) expect(cloud, `type ${type} splashes at night`).not.toBeNull()
    else expect(cloud, `type ${type} throws nothing at night`).toBeNull()
  }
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
