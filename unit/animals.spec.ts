// PHASE 002 (domain) — #728: the animals' birth, the battle's start, and the
// model the draw shows. Pure.
//
// `objects/animals.md` (the disasm repo): the constructor 0x4385F0, the draw
// 0x45E110, and `StartGame`'s ten rounds 0x496A19..0x496BAF
// (`turns/pregame-card.md` § PLAY THIS LEVEL). The exe's `rand()` is scripted,
// so each assertion says which draw it is. lib/game/animals.ts.

import { test, expect } from '@playwright/test'

import type { Rand } from '../src/lib/game/ambientAirship'
import { KIND, Species, drawnModel, isFishRecord, makeAnimal, startAnimals } from '../src/lib/game/animals'
import { SHIPPED_PATCHES } from '../src/lib/game/patches'

/** `rand()` answering `draws` in turn, and failing the spec past the end. */
const scripted = (...draws: number[]): Rand => {
  let at = 0
  return () => {
    if (at >= draws.length) throw new Error(`rand drawn a ${at + 1}th time`)
    return draws[at++]
  }
}

/** `rand()` answering `draw` for ever. */
const always = (draw: number): Rand => () => draw

const CEILING = -300
const GROUND = { ceiling: CEILING, training: false, cold: false, networkGame: false }

test('#728 R1: a bird is born with a target on the 512 grid, x then z, at its own height', { tag: '@nodata' }, () => {
  // exe: objects/animals.md, 0x43871E..0x438752 — ((rand % 0x30) − 0x18) << 9,
  // x first: 0x31 % 0x30 = 1 → −0x17 << 9; 0x2F → 0x17 << 9; y its own start y
  // (0x438743).
  const bird = makeAnimal(0, KIND.BYRD2, { x: 10, y: -900, z: 20 }, 0, scripted(0x31, 0x2f))
  expect(bird.species).toBe(Species.Bird)
  expect(bird.target).toEqual({ x: -0x17 << 9, y: -900, z: 0x17 << 9 })
  // exe: 0x4386DC — drawn; 0x43886E — turned by 0x4A95A0(0, (yaw − 0x400) & 0xFFF, 0).
  expect(bird.drawn).toBe(true)
  expect(bird.turn).toEqual({ order: 'xyz', x: 0, y: 0xc00, z: 0 })
})

test('#728 R5: a fish is born hidden in the water and draws no roll', { tag: '@nodata' }, () => {
  // exe: 0x438845, 0x438848 — [obj+0x30] = 0 and [obj+0xAC] = 0; the target is
  // taken by species 1..3 only (0x43870C..0x43871C), so the scripted rand throws
  // if drawn.
  const fish = makeAnimal(0, KIND.FISH, { x: 1, y: -2, z: 3 }, 0x100, scripted())
  expect(fish.species).toBe(Species.Fish)
  expect(fish.drawn).toBe(false)
  expect(fish.aloft).toBe(false)
  // exe: objects/animals.md § Where an animal comes from — no FISH record is
  // drawn where it stands: the first two hidden, the rest no object.
  expect(isFishRecord('fish')).toBe(true)
  expect(isFishRecord('BYRD2')).toBe(false)
})

test('#728 R1, R3: ten rounds, each at its own point of the edge, a bird, a bee and a butterfly', { tag: '@nodata' }, () => {
  // exe: turns/pregame-card.md § PLAY THIS LEVEL, 0x496A2F..0x496AAE; the
  // loop's jne at 0x496BAF goes back to 0x496A2F, so each round rolls a point
  // (objects/animals.md, pigs-disasm#956).
  // Round 1, the x side: the coin 0 (0x496A2F), the sign 0 → +0x3700 (0x496A38),
  // the place 0x7BFE + 5 → 5 − 0x3DFF (0x496A4F), the height 0x1FF (0x496A9C),
  // then each constructor's target, x and z (0x43871E, 0x438738).
  // Round 2, the z side: the coin 1, the place 0 → −0x3DFF (0x496A66), the sign
  // 1 → −0x3700 (0x496A7B), the height 0.
  const draws = [0, 0, 0x7bfe + 5, 0x1ff, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0]
  let at = 0
  const rand: Rand = () => (at < draws.length ? draws[at++] : 0)
  const made = startAnimals(GROUND, 2, rand)
  expect(made).toHaveLength(30)
  expect(made.map((one) => one.kind).slice(0, 6)).toEqual([KIND.BYRD2, KIND.BEE, KIND.BUTTFLY, KIND.BYRD2, KIND.BEE, KIND.BUTTFLY])
  // Numbered on from the map's own animals.
  expect(made[0].id).toBe(2)
  const first = made[0]
  expect({ x: first.x, z: first.z }).toEqual({ x: 0x3700, z: 5 - 0x3dff })
  // exe: 0x496AAE — [map+0x30] + 0x200 + (rand & 0x1FF), over the highest ground.
  expect(first.y).toBe(CEILING - (0x200 + 0x1ff))
  // The round's three share their point; yaw 0 (the push at 0x496AE0).
  for (const one of made.slice(0, 3)) {
    expect({ x: one.x, y: one.y, z: one.z }).toEqual({ x: first.x, y: first.y, z: first.z })
    expect(one.yaw).toBe(0)
  }
  const second = made[3]
  expect({ x: second.x, y: second.y, z: second.z }).toEqual({ x: -0x3dff, y: CEILING - 0x200, z: -0x3700 })
})

test('#728 R3: the training ground and a cold map get the birds alone; a network game none', { tag: '@nodata' }, () => {
  // exe: 0x496AF1..0x496B0E — [0x5207A8] (the training ground) or [game+0x328]
  // (a cold mood) skips the BEE and the BUTTFLY.
  expect(startAnimals({ ...GROUND, training: true }, 0, always(0)).map((one) => one.kind)).toEqual(Array(10).fill(KIND.BYRD2))
  expect(startAnimals({ ...GROUND, cold: true }, 0, always(0)).map((one) => one.kind)).toEqual(Array(10).fill(KIND.BYRD2))
  // exe: 0x496A19..0x496A21 — on one machine only, [game+0x320].
  expect(startAnimals({ ...GROUND, networkGame: true }, 0, scripted())).toEqual([])
})

test('#728 R2: the draw shows BYRD21 and BUTTFLY1, and BYRD22 as BYRD2 — the patch shows it', { tag: '@nodata' }, () => {
  const shipped = SHIPPED_PATCHES.birdWings
  expect(shipped).toBe(false)
  // exe: objects/animals.md § The bird, 0x45E1A8..0x45E1BA — [obj+0x5C] for
  // 0x4D and 0x4B, [obj+0x58] otherwise; 0x45E477 loads only BYRD21 as a bird's
  // second model, so 0x4C draws the record's own BYRD2.
  expect(drawnModel({ species: Species.Bird, kind: KIND.BYRD21 }, shipped)).toBe('BYRD21')
  expect(drawnModel({ species: Species.Bird, kind: KIND.BYRD22 }, shipped)).toBe('BYRD2')
  expect(drawnModel({ species: Species.Bird, kind: KIND.BYRD2 }, shipped)).toBe('BYRD2')
  // exe: 0x4390D1..0x4390E7 and 0x45E4E5 — the butterfly's two.
  expect(drawnModel({ species: Species.Butterfly, kind: KIND.BUTTFLY1 }, shipped)).toBe('BUTTFLY1')
  expect(drawnModel({ species: Species.Butterfly, kind: KIND.BUTTFLY }, shipped)).toBe('BUTTFLY')
  expect(drawnModel({ species: Species.Bee, kind: KIND.BEE }, shipped)).toBe('BEE')
  expect(drawnModel({ species: Species.Fish, kind: KIND.FISH }, shipped)).toBe('FISH')
  // [exe-fix] docs/facts/exe-fixes.md — the patch draws the third model.
  expect(drawnModel({ species: Species.Bird, kind: KIND.BYRD22 }, true)).toBe('BYRD22')
})
