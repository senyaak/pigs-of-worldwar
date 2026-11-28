// PHASE 002 (domain) — the BAZOOKA's blast is parameter row 1: a near-black cloud,
// two grey bursts and a five-way fan of smoke jets, and no red fireball. Pure, no
// Electron.
//
// Every number is out of the original's effect table (0x4D61E8, scaled by
// 0x4D6C88) and the jet spawner 0x48C410: `effects/rows.md`, § Row 1, and
// `effects/smoke-jets.md`.

import { test, expect } from '@playwright/test'

import { EXE_FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import { BAZOOKA_EFFECT, BLAST_EFFECT, MINE_EFFECT, advanceEffect, beginEffect, spent } from '../src/lib/game/effects'
import type { Effect } from '../src/lib/game/effects'
import { lobOf } from '../src/lib/game/grenade'
import { JET_DEAD, JET_STEP, jetChannel, jetWidth } from '../src/lib/game/smokeJets'
import { cloudLit } from '../src/renderer/src/three/cloudSprite'
import { BLOB_SCALE } from '../src/renderer/src/three/cloudSprite'
import { jetSprite } from '../src/renderer/src/three/jetSprite'

const BAZOOKA = 29
const GRENADE = 19
const AT = { x: 0, y: 0, z: 0 }

/** Step an effect by whole engine frames, rolling `roll` every time. */
const frames = (effect: Effect, n: number, roll: () => number): void => {
  for (let i = 0; i < n; i++) advanceEffect(effect, EXE_FRAME_SECONDS, roll)
}

test('a bazooka round goes off as effect 0x53, which reads row 1', { tag: '@nodata' }, () => {
  // exe: effects/rows.md, § Row 1 — kind 10's destructor arm 0x433220 (table
  // 0x435A6C) pushes 0x53, and byte [0x489680 + 0x53 − 1] gives the arm 0x488FAA,
  // `push 1; call 0x48CCC0`.
  const row = lobOf(BAZOOKA)
  expect(row).not.toBeNull()
  expect(row!.kind).toBe(10)
  expect(row!.effect).toBe(0x53)
  expect(BAZOOKA_EFFECT).toMatchObject({ id: 0x53, kind: 1 })
  // …and the grenade keeps its 0x54, row 0 (the destructor arm at 0x432e75).
  expect(lobOf(GRENADE)!.effect).toBeUndefined()

  // The field builds row 1 for 0x53: its one cloud is the near-black one, and the
  // jets go up on frame 3.
  const field = createEffectField(() => 0.5)
  field.blast(AT, 0x53)
  for (let i = 0; i < 3; i++) field.update(EXE_FRAME_SECONDS)
  const [effect] = field.all()
  expect(effect.clouds.map((one) => one.colour)).toEqual([[3, 2, 0]])
  expect(effect.jets).toHaveLength(15)
  // …and 0x54 is still the grenade's red fireball, with no jets at all.
  const grenade = createEffectField(() => 0.5)
  grenade.blast(AT, 0x54)
  for (let i = 0; i < 3; i++) grenade.update(EXE_FRAME_SECONDS)
  expect(grenade.all()[0].clouds.map((one) => one.colour)).toEqual([
    [16, 0, 0],
    [4, 3, 0]
  ])
  expect(grenade.all()[0].jets).toHaveLength(0)
})

test("row 1's four live stages are the table's, to the number", { tag: '@nodata' }, () => {
  // exe: effects/rows.md, row 1, stage A — 70 sprites, (3,2,0), up 3, out 7,
  // gravity 10, size 4, `when` 0 (VA 0x4D6277).
  expect(BAZOOKA_EFFECT.clouds).toEqual([
    { at: 1, count: 70, colour: [3, 2, 0], up: 3, out: 7, gravity: 10, size: 4 }
  ])
  // exe: effects/smoke-jets.md, row 1, stage D, 0x48C410 — 5 jets, up 200, out
  // 200, gravity 20, colour (8,8,8), size 3 + rand % 2, `when` 2.
  expect(BAZOOKA_EFFECT.jets).toEqual([
    { at: 3, count: 5, up: 200, out: 200, gravity: 20, colour: [8, 8, 8], size: 3, roll: 2 }
  ])
  // exe: effects/rows.md, row 1 — I: 4 puffs, up 10, out 10, jitter 45, gravity 0,
  // step 3, `when` 2, in 0x48C160's own 0x4210 grey (effects/burst.md); K: 10
  // particles, up 10, out 10, jitter 35, gravity 0, step 3, (16,16,16), `when` 0.
  expect(BAZOOKA_EFFECT.bursts).toEqual([
    { at: 3, count: 4, colour: [16, 16, 16], out: 10, up: 10, jitter: 45, gravity: 0, step: 3 },
    { at: 1, count: 10, colour: [16, 16, 16], out: 10, up: 10, jitter: 35, gravity: 0, step: 3 }
  ])
  // No ring: F, G and H are off in row 1.
  expect(BAZOOKA_EFFECT.rings).toEqual([])
  // …and no red fireball: the one cloud is too dark to be light (three/cloudSprite.ts,
  // `LIT`), where row 0's first cloud is the red flash.
  expect(BAZOOKA_EFFECT.clouds!.every((one) => !cloudLit(one))).toBe(true)
  expect(cloudLit(BLAST_EFFECT.clouds![0])).toBe(true)
})

test('the grenade and the mine throw no jets', { tag: '@nodata' }, () => {
  // exe: effects/rows.md — row 0's stages are A B I J K; row 14 carries a D block
  // with its enable byte at 0.
  expect(BLAST_EFFECT.jets).toBeUndefined()
  expect(MINE_EFFECT.jets).toBeUndefined()
})

test('five jets leave on frame 3, three particles each, at 200 a frame out', { tag: '@nodata' }, () => {
  const effect = beginEffect(BAZOOKA_EFFECT, AT)
  const half = (): number => 0.5
  frames(effect, 2, half)
  expect(effect.jets).toHaveLength(0)
  frames(effect, 1, half)
  // exe: effects/smoke-jets.md, 0x48C410 — `param(b)` jets (5 in row 1), and three
  // particles each (the inner loop to 0x78 at 0x48c682).
  expect(effect.jets).toHaveLength(15)
  // exe: 0x48c53d..0x48c5ba — `out × cos >> 8` and `out × sin >> 8`, the trig in
  // 256ths; jet 0 sits at angle 0, so it goes 200 along x and nothing along z.
  expect(effect.jets[0]).toMatchObject({ dx: 200, dz: 0 })
  // The three particles of a jet share its velocity (one roll of the climb a jet,
  // 0x48c5c7, before the particle loop at 0x48c5fd).
  for (let jet = 0; jet < 5; jet++) {
    const [a, b, c] = effect.jets.slice(jet * 3, jet * 3 + 3)
    expect(b).toMatchObject({ dx: a.dx, dy: a.dy, dz: a.dz })
    expect(c).toMatchObject({ dx: a.dx, dy: a.dy, dz: a.dz })
    // Every jet does about 200 sideways: 200 off the truncated trig.
    const speed = Math.hypot(a.dx, a.dz)
    expect(speed).toBeLessThanOrEqual(200)
    expect(speed).toBeGreaterThan(195)
  }
  // The fan goes round the circle: the accumulator steps a whole 0x648 a jet and
  // is divided by the count (0x48c698), so five bearings 0x648 / 5 of a turn
  // apart, the turn being 1638.4 (0x48c52f..0x48c549).
  const bearings = [0, 3, 6, 9, 12].map((i) => Math.atan2(effect.jets[i].dz, effect.jets[i].dx))
  const turns = bearings.map((one) => ((one / (2 * Math.PI)) % 1 + 1) % 1)
  turns.forEach((one, n) => expect(one).toBeCloseTo(Math.floor((n * 0x648) / 5) / 1638.4, 2))
})

test('a jet climbs half to all of its 200, and gravity 20 brings it back', { tag: '@nodata' }, () => {
  // exe: 0x48c5c7..0x48c5ec — `up × (rand % 64 + 64) >> 7`. Rolled low, 100; rolled
  // high, 198. Upward is −y in the remake's Y-down space; the spawn frame has
  // already taken one 20 of gravity off it (0x48a73e).
  const low = beginEffect(BAZOOKA_EFFECT, AT)
  frames(low, 3, () => 0)
  expect(low.jets[0].dy).toBe(-100 + 20)
  const high = beginEffect(BAZOOKA_EFFECT, AT)
  frames(high, 3, () => 0.999)
  expect(high.jets[0].dy).toBe(-198 + 20)
  // exe: effects/smoke-jets.md, row 1 — gravity 20, a frame.
  frames(high, 1, () => 0.999)
  expect(high.jets[0].dy).toBe(-198 + 40)
})

test('a jet particle is size 3 or 4, and smokes for fifty frames', { tag: '@nodata' }, () => {
  // exe: 0x48c64e..0x48c670 — `param(b+7) + rand % param(b+8)`, 3 + rand % 2.
  const low = beginEffect(BAZOOKA_EFFECT, AT)
  frames(low, 3, () => 0)
  expect(low.jets.every((one) => one.size === 3)).toBe(true)
  const high = beginEffect(BAZOOKA_EFFECT, AT)
  frames(high, 3, () => 0.999)
  expect(high.jets.every((one) => one.size === 4)).toBe(true)

  // exe: 0x48c647 — the age step is the constant 2, so fifty frames to 100
  // (0x48a783).
  expect(JET_DEAD / JET_STEP).toBe(50)
  const effect = beginEffect(BAZOOKA_EFFECT, AT)
  const half = (): number => 0.5
  frames(effect, 3, half)
  // Born on frame 3 and stepped in that frame's own tail.
  expect(effect.jets[0].age).toBe(2)
  frames(effect, 48, half) // frame 51
  expect(effect.jets).toHaveLength(15)
  frames(effect, 1, half) // frame 52
  expect(effect.jets).toHaveLength(0)
  expect(spent(effect)).toBe(true)
})

test('a jet particle is nudged ±10 on each axis a frame', { tag: '@nodata' }, () => {
  // exe: effects/system.md, § The particle, 0x48a6d6..0x48a735 — with flag bit 0,
  // each axis gets `rand % 1024 × g >> 9 − g`, g the setter's a4, 0xA for a jet
  // (0x48c645). A middling roll nudges nothing, so jet 0 is out 200 a frame flat.
  const still = beginEffect(BAZOOKA_EFFECT, AT)
  frames(still, 3, () => 0.5)
  expect(still.jets[0]).toMatchObject({ x: 200, z: 0 })
  frames(still, 2, () => 0.5)
  expect(still.jets[0]).toMatchObject({ x: 600, z: 0 })
  // A roll of 0 takes the whole 10 off every axis, the exe's y included — which
  // is +10 in the remake's Y-down space.
  const low = beginEffect(BAZOOKA_EFFECT, AT)
  frames(low, 3, () => 0)
  expect(low.jets[0].x).toBe(200 - 10)
  expect(low.jets[0].z).toBe(0 - 10)
  expect(low.jets[0].y).toBe(-100 + 20 + 10)
})

test('a jet particle is drawn the exe size, in its grey, fading out', { tag: '@nodata' }, () => {
  // exe: 0x489D01..0x489D16 — `(a1·10 + a2·age/10) × 6000`, a2 = 0 for a jet
  // (0x48c649); library/notes.md, § The SIZE unit — a 480th of a world unit. So 375
  // and 500 units across, round a pig of 320.
  expect(jetWidth({ size: 3 })).toBe(375)
  expect(jetWidth({ size: 4 })).toBe(500)
  // exe: 0x489CD7..0x489D90 — each five-bit channel × (a10 × (100 − age) >> 4) / 16,
  // a10 = 0x10 (0x48c62b): (8,8,8) is 50 of 255 at birth and nothing at 100.
  expect(jetChannel(8, 0)).toBe(50)
  expect(jetChannel(8, 50)).toBe(25)
  expect(jetChannel(8, 100)).toBe(0)

  const effect = beginEffect(BAZOOKA_EFFECT, { x: 1000, y: -200, z: 3000 })
  frames(effect, 3, () => 0.5)
  const one = effect.jets[0]
  const shown = jetSprite(one, effect.at)
  expect(shown.width).toBe(500)
  shown.colour.forEach((channel) => expect(channel).toBeCloseTo(50 / 255, 9))
  // The fade goes onto the opacity, linear over the hundred ticks.
  expect(shown.opacity).toBeCloseTo(0.98, 9)
  // How far it has flown rides the model scale, as every effect's offset does.
  expect(shown.x).toBeCloseTo(1000 + (one.x - 1000) * BLOB_SCALE, 9)
  expect(shown.y).toBeCloseTo(-200 + (one.y + 200) * BLOB_SCALE, 9)
})
