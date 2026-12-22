// PHASE 002 (domain) — the BAZOOKA's blast is parameter row 1: a near-black cloud,
// two grey bursts and a five-way fan of smoke jets, and no red fireball. Pure, no
// Electron.
//
// Every number is out of the original's effect table (0x4D61E8, scaled by
// 0x4D6C88) and the jet spawner 0x48C410: `effects/rows.md`, § Row 1, and
// `effects/smoke-jets.md`. A jet is an id-0x02 streamer (`effects/streamers.md`):
// a grey head of three particles, and behind it a trail in the row's colour.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createEffectField } from '../src/lib/game/effectField'
import { BAZOOKA_EFFECT, BLAST_EFFECT, MINE_EFFECT } from '../src/lib/game/effects'
import { lobOf } from '../src/lib/game/grenade'
import { MOTE_DEAD, MOTE_FLOOR, moteWidth } from '../src/lib/game/motes'
import type { Mote } from '../src/lib/game/motes'
import { particleChannel } from '../src/lib/game/particleDraw'
import type { Random } from '../src/lib/game/random'
import { JET_HEAD_TYPE, JET_STEP, spawnJets } from '../src/lib/game/smokeJets'
import { STREAMER_TRAIL, streamerMotes } from '../src/lib/game/streamers'
import { fromExeY } from '../src/lib/game/terrain'
import { cloudLit } from '../src/renderer/src/three/cloudSprite'
import { JET_FLIGHT, jetSprite } from '../src/renderer/src/three/jetSprite'
import { carried, loneEffect } from './loneEffect'
import type { Carried, LoneEffect } from './loneEffect'

const BAZOOKA = 29
const GRENADE = 19
const AT = { x: 0, y: 0, z: 0 }

/** High over the map, so the exe's floor at y −5000 (0x48A75A) is out of reach for
 * a jet's whole life. */
const HIGH = { x: 0, y: -100_000, z: 0 }

/** exe: effects/streamers.md, § The particles — type 0x1E is the trail. */
const TRAIL_TYPE = 0x1e

/** Step an effect by whole engine frames, rolling `roll` every time. */
const frames = (effect: LoneEffect, n: number, roll: () => number): void => {
  for (let i = 0; i < n; i++) effect.step(roll)
}

/** Every head particle of every jet, jet by jet, in slot order. */
const heads = (effect: Pick<Carried, 'jets'>): Mote[] =>
  effect.jets.flatMap((jet) => streamerMotes(jet).filter((one) => one.kind.type === JET_HEAD_TYPE))

/** …and every trail particle. */
const trail = (effect: Pick<Carried, 'jets'>): Mote[] =>
  effect.jets.flatMap((jet) => streamerMotes(jet).filter((one) => one.kind.type === TRAIL_TYPE))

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
  for (let i = 0; i < 3; i++) field.update(FRAME_SECONDS)
  const effect = carried(field.all())
  expect(effect.clouds.map((one) => one.colour)).toEqual([[3, 2, 0]])
  expect(effect.jets).toHaveLength(5)
  expect(heads(effect)).toHaveLength(15)
  // …and 0x54 is still the grenade's red fireball, with no jets at all.
  const grenade = createEffectField(() => 0.5)
  grenade.blast(AT, 0x54)
  for (let i = 0; i < 3; i++) grenade.update(FRAME_SECONDS)
  expect(carried(grenade.all()).clouds.map((one) => one.colour)).toEqual([
    [16, 0, 0],
    [4, 3, 0]
  ])
  expect(carried(grenade.all()).jets).toHaveLength(0)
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


test('five jets leave on frame 3, three head particles each, at 200 a frame out', { tag: '@nodata' }, () => {
  const effect = loneEffect(BAZOOKA_EFFECT, AT)
  const half = (): number => 0.5
  frames(effect, 2, half)
  expect(effect.jets).toHaveLength(0)
  frames(effect, 1, half)
  // exe: effects/smoke-jets.md, 0x48C410 — `param(b)` jets (5 in row 1), and three
  // particles each (the inner loop to 0x78 at 0x48c682).
  expect(effect.jets).toHaveLength(5)
  expect(heads(effect)).toHaveLength(15)
  // exe: 0x48c53d..0x48c5ba — `out × cos >> 8` and `out × sin >> 8`, the trig in
  // 256ths; jet 0 sits at angle 0, so it goes 200 along x and nothing along z.
  expect(heads(effect)[0]).toMatchObject({ dx: 200, dz: 0 })
  // The three particles of a jet share its velocity (one roll of the climb a jet,
  // 0x48c5c7, before the particle loop at 0x48c5fd).
  for (const jet of effect.jets) {
    const [a, b, c] = streamerMotes(jet).filter((one) => one.kind.type === JET_HEAD_TYPE)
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
  const bearings = effect.jets.map((jet) => Math.atan2(jet.lead.dz, jet.lead.dx))
  const turns = bearings.map((one) => ((one / (2 * Math.PI)) % 1 + 1) % 1)
  turns.forEach((one, n) => expect(one).toBeCloseTo(Math.floor((n * 0x648) / 5) / 1638.4, 2))
})

test('a jet climbs half to all of its 200, and gravity 20 brings it back', { tag: '@nodata' }, () => {
  // exe: 0x48c5c7..0x48c5ec — `up × (rand % 64 + 64) >> 7`. Rolled low, 100; rolled
  // high, 198. Upward is −y in the remake's Y-down space, and a height out of the
  // exe goes through `fromExeY`, as every setter particle's does (lib/game/motes.ts).
  // The spawn frame has already taken one 20 of gravity off it (0x48a73e).
  const low = loneEffect(BAZOOKA_EFFECT, AT)
  frames(low, 3, () => 0)
  expect(heads(low)[0].dy).toBe(-fromExeY(100) + fromExeY(20))
  const high = loneEffect(BAZOOKA_EFFECT, AT)
  frames(high, 3, () => 0.999)
  expect(heads(high)[0].dy).toBe(-fromExeY(198) + fromExeY(20))
  // exe: effects/smoke-jets.md, row 1 — gravity 20, a frame.
  frames(high, 1, () => 0.999)
  expect(heads(high)[0].dy).toBe(-fromExeY(198) + fromExeY(40))
})

test('a head particle is size 3 or 4, and smokes for fifty frames', { tag: '@nodata' }, () => {
  // exe: 0x48c64e..0x48c670 — `param(b+7) + rand % param(b+8)`, 3 + rand % 2.
  const low = loneEffect(BAZOOKA_EFFECT, AT)
  frames(low, 3, () => 0)
  expect(heads(low).every((one) => one.kind.size === 3)).toBe(true)
  const high = loneEffect(BAZOOKA_EFFECT, AT)
  frames(high, 3, () => 0.999)
  expect(heads(high).every((one) => one.kind.size === 4)).toBe(true)

  // exe: 0x48c647 — the age step is the constant 2, so fifty frames to 100
  // (0x48a783).
  expect(MOTE_DEAD / JET_STEP).toBe(50)
  const effect = loneEffect(BAZOOKA_EFFECT, HIGH)
  const half = (): number => 0.5
  frames(effect, 3, half)
  // Born on frame 3 and stepped in that frame's own tail.
  expect(heads(effect)[0].age).toBe(2)
  frames(effect, 48, half) // frame 51
  expect(heads(effect)).toHaveLength(15)
  frames(effect, 1, half) // frame 52
  expect(heads(effect)).toHaveLength(0)
  // exe: effects/streamers.md, § How long it lasts — the trail is laid on a
  // child's steps 1 to 45 and its last puff is gone on step 58; the jet's first
  // step is the fan's frame 3, so the last of the smoke is gone on frame 60.
  frames(effect, 7, half) // frame 59
  expect(trail(effect).length).toBeGreaterThan(0)
  expect(effect.over()).toBe(false)
  frames(effect, 1, half) // frame 60
  expect(effect.jets).toHaveLength(0)
  expect(effect.over()).toBe(true)
})

test('a head particle is nudged ±10 on each axis a frame', { tag: '@nodata' }, () => {
  // exe: effects/system.md, § The particle, 0x48a6d6..0x48a735 — with flag bit 0,
  // each axis gets `rand % 1024 × g >> 9 − g`, g the setter's a4, 0xA for a jet
  // (0x48c645). A middling roll nudges nothing, so jet 0 is out 200 a frame flat.
  const still = loneEffect(BAZOOKA_EFFECT, AT)
  frames(still, 3, () => 0.5)
  expect(heads(still)[0]).toMatchObject({ x: 200, z: 0 })
  frames(still, 2, () => 0.5)
  expect(heads(still)[0]).toMatchObject({ x: 600, z: 0 })
  // A roll of 0 takes the whole 10 off every axis, the exe's y included — which
  // is up-positive there, so the nudge is down here, through `fromExeY`.
  const low = loneEffect(BAZOOKA_EFFECT, AT)
  frames(low, 3, () => 0)
  expect(heads(low)[0].x).toBe(200 - 10)
  expect(heads(low)[0].z).toBe(0 - 10)
  expect(heads(low)[0].y).toBe(-fromExeY(100) + fromExeY(20) + fromExeY(10))
})

test('the floor at exe y −5000 retires a jet\'s head and cuts its trail short', { tag: '@nodata' }, () => {
  // exe: effects/streamers.md, § The particles — the pass retires a particle whose
  // exe y falls under −5000 (0x48A75A..0x48A762), every particle of an id-2 child,
  // a jet's head included; the arm stops laying once particle 0 is at 100
  // (0x48A9D8). From the ground, a jet falls past it long before its fiftieth frame.
  const effect = loneEffect(BAZOOKA_EFFECT, AT)
  const half = (): number => 0.5
  frames(effect, 3, half)
  const lead = effect.jets[0].lead
  let steps = 1
  while (heads(effect).length > 0) {
    frames(effect, 1, half)
    steps++
  }
  expect(steps).toBeLessThan(MOTE_DEAD / JET_STEP)
  expect(lead.y).toBeGreaterThan(MOTE_FLOOR)
  expect(lead.age).toBe(MOTE_DEAD)
  // …and no trail is laid after it: one more step lays nothing new.
  const before = trail(effect).length
  frames(effect, 1, half)
  expect(trail(effect).length).toBeLessThanOrEqual(before)
  expect(trail(effect).every((one) => one.age > 0)).toBe(true)
})

const R1_ROWS: { name: string; id: number; colour: [number, number, number] }[] = [
  // exe: effects/smoke-jets.md, § Where they are on — row 1's jet colour (8,8,8).
  { name: '0x53, the bazooka (row 1)', id: 0x53, colour: [8, 8, 8] },
  // …and row 16's (17,8,3), rust.
  { name: '0x48, the guided missile (row 16)', id: 0x48, colour: [17, 8, 3] }
]

for (const row of R1_ROWS) {
  test(`R1: ${row.name} — each jet is grey at its head and trails the row's colour`, { tag: '@nodata' }, () => {
    const field = createEffectField(() => 0.5)
    field.blast(HIGH, row.id)
    while (carried(field.all()).jets.length === 0) field.update(FRAME_SECONDS)
    for (let n = 0; n < 5; n++) field.update(FRAME_SECONDS)
    const effect = carried(field.all())
    expect(heads(effect).length).toBeGreaterThan(0)
    expect(trail(effect).length).toBeGreaterThan(0)
    // exe: effects/smoke-jets.md, 0x48c62b — the spawner sets each head particle's
    // colour to 0x4210, (16,16,16), and the draw reads it off the particle and
    // tests no bit of it (0x489CFA).
    for (const one of heads(effect)) expect(one.kind.colour).toEqual([16, 16, 16])
    // exe: effects/smoke-jets.md, 0x48c4c8 and 0x48A9D8 — the row's colour goes
    // onto the child at [+0xD2], the arm copies it into [0x537DCC] (0x48AA87), and
    // type 0x1E's setter 0x487043 takes that as its colour.
    for (const one of trail(effect)) {
      expect(one.kind.colour).toEqual(row.colour)
      // …the rest of the trail particle is type 0x1E's own (setter 0x487043).
      expect(one.kind).toEqual({ ...STREAMER_TRAIL, colour: row.colour })
    }
    // Init's own head, type 6, is retired by the spawner (0x48c50f): none is left.
    expect(effect.jets.every((jet) => streamerMotes(jet).every((one) => one.kind.type !== 6))).toBe(true)
  })
}

test('R1: the trail is laid where the head stood, two puffs a step', { tag: '@nodata' }, () => {
  // exe: effects/streamers.md, § Effect 0x02, one child — the arm runs before the
  // pass (0x48A68F, 0x48A694): the child moves to particle 0, and one puff goes
  // halfway back to where it stood and one where it is, with no speed
  // (0x48A9E3..0x48AAAF). So on the jet's first step both land on the blast.
  const effect = loneEffect(BAZOOKA_EFFECT, HIGH)
  const half = (): number => 0.5
  frames(effect, 3, half)
  const jet = effect.jets[0]
  const first = streamerMotes(jet).filter((one) => one.kind.type === TRAIL_TYPE)
  expect(first).toHaveLength(2)
  for (const one of first) expect(one).toMatchObject({ x: HIGH.x, y: HIGH.y, z: HIGH.z, dx: 0, dy: 0, dz: 0 })
  const stood = { x: jet.lead.x, y: jet.lead.y, z: jet.lead.z }
  frames(effect, 1, half)
  const laid = streamerMotes(jet).filter((one) => one.kind.type === TRAIL_TYPE && one.age === STREAMER_TRAIL.ageStep)
  expect(laid).toHaveLength(2)
  expect(laid[0]).toMatchObject({ x: (HIGH.x + stood.x) / 2, y: (HIGH.y + stood.y) / 2, z: (HIGH.z + stood.z) / 2 })
  expect(laid[1]).toMatchObject(stood)
})

test('a jet costs the stream its Init\'s three draws, its climb and its three sizes', { tag: '@nodata' }, () => {
  // exe: effects/smoke-jets.md, 0x48c466 — the child is built through 0x487AD0,
  // whose Init 0x4882BC rolls dx, dy, dz (effects/streamers.md, 0x4882C1, 0x4882D6,
  // 0x4882EC); then the climb (0x48c5c7) and one size a head particle
  // (0x48c64e..0x48c670). Five jets in row 1.
  let draws = 0
  const counting: Random = () => {
    draws++
    return 0.5
  }
  const [stage] = BAZOOKA_EFFECT.jets ?? []
  expect(stage).toBeDefined()
  spawnJets(stage, AT, counting)
  expect(draws).toBe(5 * (3 + 1 + 3))
})

test('a jet is drawn the exe size: a grey head, a trail in the row colour', { tag: '@nodata' }, () => {
  const effect = loneEffect(BAZOOKA_EFFECT, { x: 1000, y: -200, z: 3000 })
  frames(effect, 3, () => 0.5)
  const one = heads(effect)[0]
  // exe: 0x489D01..0x489D16 — `(a1·10 + a2·age/10) × 6000`, a2 = 0 for a head
  // (0x48c649); library/notes.md, § The SIZE unit — a 480th of a world unit. So 375
  // and 500 units across, round a pig of 320.
  expect(moteWidth({ ...one, kind: { ...one.kind, size: 3 } })).toBe(375)
  expect(moteWidth({ ...one, kind: { ...one.kind, size: 4 } })).toBe(500)
  // exe: 0x489CD7..0x489D90 — each five-bit channel × (a10 × (100 − age) >> 4) / 16:
  // the head's 0x4210 at a10 = 0x10 (0x48c62b) is 100 of 255 at birth, and the
  // trail's (8,8,8) at type 0x1E's brightness 12 (setter 0x487043) is 37.
  expect(particleChannel(16, 0x10, 0)).toBe(100)
  expect(particleChannel(8, 12, 0)).toBe(37)

  const shown = jetSprite(one, effect.at)
  expect(shown.width).toBe(500)
  shown.colour.forEach((channel) => expect(channel).toBeCloseTo(100 / 255, 9))
  // The fade goes onto the opacity, linear over the hundred ticks.
  expect(shown.opacity).toBeCloseTo(0.98, 9)
  // How far it has flown sideways is halved, the remake's own (three/jetSprite.ts,
  // JET_FLIGHT); its height is drawn as it is.
  expect(shown.x).toBeCloseTo(1000 + (one.x - 1000) * JET_FLIGHT, 9)
  expect(shown.z).toBeCloseTo(3000 + (one.z - 3000) * JET_FLIGHT, 9)
  expect(shown.y).toBe(one.y)

  const puff = jetSprite(trail(effect)[0], effect.at)
  puff.colour.forEach((channel) => expect(channel).toBeCloseTo(37 / 255, 9))
  // exe: effects/streamers.md, § The particles — type 0x1E starts at size 4 and
  // grows by 4: 40 in the size law, so 500 across; at age 7, 42, so 525.
  expect(puff.width).toBe(525)
})
