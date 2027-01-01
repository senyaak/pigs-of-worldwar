// PHASE 002 (domain) — THE ROW AHEAD OF THE TABLE (#807 R5): what a stage builds when its
// child is given its own parent's slot. The field over a pool with just as many slots open
// as it takes; pure, no Electron.
//
// `effects/self-destroy.md` in the disasm repo, § The child reads row −1, and
// `effects/self-destroy.py`, which prints the bytes at 0x4D6159 and what each stage makes
// of them. The numbers below are its.

import { expect, test } from '@playwright/test'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import type { Effect } from '../src/lib/game/effects'
import { seeded } from '../src/lib/game/random'

/** exe: weapons/round-arms.md — 17 MEDIC DART's kind, whose end is effect 0x3F. */
const MEDIC_DART_KIND = 36

const HERE = { x: 0, y: -100_000, z: 0 }

/** Every number is kept, so with so many up the rest have `50 − kept` slots. */
const blastAmong = (kept: number, effect: number): EffectField => {
  const field = createEffectField(seeded(1))
  field.blast(HERE, effect)
  for (let n = 0; n < kept; n++) field.number(HERE, 10, 'damage')
  return field
}

const others = (field: EffectField): Effect[] => field.all().filter(({ number }) => number === null)

const frames = (field: EffectField, n: number): void => {
  for (let i = 0; i < n; i++) field.update(FRAME_SECONDS)
}

test('#807 R5: a B cloud is a red glow twenty-five times as big', { tag: '@nodata' }, () => {
  // A grenade's first stage, frame 1 (`effects/rows.md`, § Row 0).
  const field = blastAmong(49, 0x54)
  frames(field, 1)
  const [one] = others(field)
  const [cloud] = one.clouds
  // exe: stage B — 460 records, colour 0xC084, up 0, out 0, gravity 0, size 99.
  expect(cloud.blobs).toHaveLength(460)
  expect(cloud).toMatchObject({ gravity: 0, size: 99 })
  expect(cloud.colours).toEqual(Array(460).fill([16, 4, 4]))
  expect(cloud.blobs.every(({ x, z, dx, dz }) => x === HERE.x && z === HERE.z && dx + dz === 0)).toBe(true)
  // It has the rest of its parent's update too: its particle's twenty steps of 5 are over in
  // nineteen updates.
  frames(field, 17)
  expect(others(field)).toHaveLength(1)
  frames(field, 1)
  expect(others(field)).toEqual([])
})

test('#807 R5: an A cloud is a pale flash of over a thousand squares', { tag: '@nodata' }, () => {
  // A bazooka's first stage, frame 1 (§ Row 1).
  const field = blastAmong(49, 0x53)
  frames(field, 1)
  const [one] = others(field)
  // exe: stage A — 1140 records, colour 0xD7F3, up 117, out 110, gravity 114, size 105.
  expect(one.clouds[0].blobs).toHaveLength(1140)
  expect(one.clouds[0]).toMatchObject({ gravity: 114, size: 105 })
  expect(one.clouds[0].colours).toEqual(Array(1140).fill([21, 31, 19]))
  // …which ask for 22,800 bytes of the particle memory, and get them here.
  expect(one.stripped).toBe(false)
})

test('#807 R5: a jet, and every later one of its fan, is a huge grey glow', { tag: '@nodata' }, () => {
  // A guided missile's seven jets, frame 1 (§ Row 16), into five slots: four are free, the
  // fifth jet takes the parent's, and the last two the first two's.
  const field = blastAmong(45, 0x48)
  frames(field, 1)
  const jets = others(field).flatMap((one) => one.jets)
  expect(jets).toHaveLength(5)
  const [third, fourth, ...late] = jets
  // The row's own: size 3 + rand % 2, trail (17,8,3).
  for (const jet of [third, fourth]) {
    expect([3, 4]).toContain(jet.lead.kind.size)
    expect(jet.trail.colour).toEqual([17, 8, 3])
  }
  for (const { lead, trail } of late) {
    // exe: stage D — head size 109 + rand % 97, out 1150, gravity 101, trail 0xD6AE.
    expect(lead.kind.size).toBeGreaterThanOrEqual(109)
    expect(lead.kind.size).toBeLessThan(109 + 97)
    expect(lead.kind.gravity).toBe(101)
    expect(Math.hypot(lead.dx, lead.dz)).toBeCloseTo(1150, -1)
    expect(trail.colour).toEqual([21, 21, 14])
  }
})

test('#807 R5: an F or a G ring is gone in the step it is made in', { tag: '@nodata' }, () => {
  // A dart's one ring, stage F (§ Row 17), and a 15 ROCKET's first, stage G (§ Row 13).
  for (const effect of ['dart', 0x4b]) {
    const field = createEffectField(seeded(1))
    if (typeof effect === 'number') field.blast(HERE, effect)
    else field.roundOver(MEDIC_DART_KIND, HERE)
    for (let n = 0; n < 49; n++) field.number(HERE, 10, 'damage')
    frames(field, 1)
    // exe: age steps 110 and 92 — the first out in the parent's particle pass, the second
    // in its own update of the same step.
    expect(others(field)).toEqual([])
  }
})

test('#807 R5: an H ring never fades, and its radius wraps round', { tag: '@nodata' }, () => {
  // A 15 ROCKET's third ring, on frame 6, behind a ring, three bursts and a ring (§ Row 13).
  const field = blastAmong(44, 0x4b)
  frames(field, 6)
  const one = others(field).at(-1)
  if (one === undefined) throw new Error('nothing is left of it')
  const [ring] = one.rings
  // exe: stage H — colour 0x0CC8, age step 0, so it is drawn as brightly as on the frame it
  // was made (0x48A840..0x48A858).
  expect(ring).toMatchObject({ colour: [3, 6, 8], age: 0 })
  expect(ring.radius).toBe(92 + 545)
  frames(field, 20)
  expect(ring.radius).toBe(92 + 21 * 545 + (97 * 21 * 20) / 2)
  // exe: the 16-bit radius word wraps on its 22nd update (0x48A878..0x48A882).
  frames(field, 1)
  expect(ring.radius).toBe(92 + 22 * 545 + (97 * 22 * 21) / 2 - 65_536)
  // Its particle's step is raised to 1 (0x48C83C), a hundred passes, one of them its
  // parent's: ninety-nine updates in all.
  frames(field, 76)
  expect(others(field)).toContain(one)
  expect(ring.age).toBe(0)
  frames(field, 1)
  expect(others(field)).not.toContain(one)
})

test('#807 R5: a burst is not seen, and lasts six passes or none', { tag: '@nodata' }, () => {
  // A mortar's first stage, I, on frame 1 (§ Row 3).
  const first = blastAmong(49, 0x58)
  frames(first, 1)
  // exe: stage I — age step 114, out in the parent's particle pass.
  expect(others(first)).toEqual([])

  // The cattle prod's burst, stage K, on frame 1 behind a ring (§ Row 9).
  const field = createEffectField(seeded(1))
  field.hit(5, HERE)
  for (let n = 0; n < 48; n++) field.number(HERE, 10, 'damage')
  frames(field, 1)
  const [, one] = others(field)
  // exe: stage K — age step 17, brightness 0, and still the fifteen its parent's row counts.
  expect(one.particles.slots.map(({ age }) => age)).toEqual(Array(15).fill(2 * 17))
  expect(one.smoke).toEqual([])
  frames(field, 3)
  expect(others(field)).toContain(one)
  frames(field, 1)
  expect(others(field)).not.toContain(one)
})
