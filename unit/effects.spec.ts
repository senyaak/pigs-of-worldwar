// PHASE 002 (domain) — the rings a blow throws. Pure, no Electron.
//
// Every number is out of the original's effect table: 143 signed bytes per
// kind at 0x4d61e8, scaled per index by 0x4d6c88, read as twelve timed
// stages. `effects/notes.md`.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { CLOUD_DEAD, CLOUD_STEP, cloudChannel, cloudSize } from '../src/lib/game/cloud'
import { createEffectField } from '../src/lib/game/effectField'
import {
  BAZOOKA_EFFECT,
  BLAST_EFFECT,
  BOMBLET_EFFECT,
  BREAK_EFFECT,
  HEAL_EFFECT,
  MINE_EFFECT,
  RING_DEAD,
  SPLASH_EFFECT,
  TNT_EFFECT,
  hitEffectOf,
  ringBand,
  ringColour
} from '../src/lib/game/effects'
import type { HitEffect } from '../src/lib/game/effects'
import { seeded } from '../src/lib/game/random'
import { carried, loneEffect } from './loneEffect'
import type { LoneEffect } from './loneEffect'

/**
 * Step an effect by whole frames, the way the engine does — at the battle's
 * step, `FRAME_SECONDS`.
 */
const frames = (effect: LoneEffect, n: number): void => {
  for (let i = 0; i < n; i++) effect.step()
}

test('each melee weapon throws its own id and its own row', { tag: '@nodata' }, () => {
  // Not the grouping the impact SOUNDS use — the bayonet shares I_STAB with
  // the knife and the prod, and shares its ring with neither.
  expect(hitEffectOf(1)).toMatchObject({ id: 0x37, kind: 0x0b })
  expect(hitEffectOf(2)).toMatchObject({ id: 0x37, kind: 0x0b })
  expect(hitEffectOf(3)).toMatchObject({ id: 0x36, kind: 0x0a })
  expect(hitEffectOf(4)).toMatchObject({ id: 0x38, kind: 0x0c })
  expect(hitEffectOf(5)).toMatchObject({ id: 0x39, kind: 0x09 })
  // Nothing else is a melee weapon, so nothing else throws one.
  expect(hitEffectOf(6)).toBeNull()
  expect(hitEffectOf(null)).toBeNull()
})

/** A burst stage's `when` byte, and how many it throws. */
interface BurstWhen {
  when: number
  count: number
}

/** The `when` bytes of one row's live stages, as the exe's table holds them. */
interface RowWhens {
  name: string
  effect: HitEffect
  rings: number[]
  clouds: number[]
  bursts: BurstWhen[]
}

/**
 * Out of the table at 0x4D61E8, not out of the remake. Rows 0, 1, 2, 4, 6 and 14 are
 * `effects/rows.md`, and rows 9 to 12 are `effects/melee-and-breaking.md`;
 * `python effects/row4.py <rows>` prints the bytes of any of them.
 */
const ROW_WHENS: RowWhens[] = [
  {
    name: 'row 0, a blast',
    effect: BLAST_EFFECT,
    rings: [],
    clouds: [0, 1], // B, A
    bursts: [
      { when: 1, count: 4 }, // I
      { when: 2, count: 4 }, // J
      { when: 2, count: 6 } // K
    ]
  },
  {
    name: 'row 1, the bazooka',
    effect: BAZOOKA_EFFECT,
    rings: [],
    clouds: [0], // A
    bursts: [
      { when: 2, count: 4 }, // I
      { when: 0, count: 10 } // K
    ]
  },
  {
    name: 'row 2, a splash',
    effect: SPLASH_EFFECT,
    rings: [1, 2, 4], // F, G, H
    clouds: [2], // A
    bursts: [{ when: 2, count: 10 }] // K
  },
  {
    name: 'row 4, the heal',
    effect: HEAL_EFFECT,
    // exe: effects/rows.md, § Row 4, the table at 0x4D6424 — F, K and L, every
    // `when` byte 0, ten particles each burst.
    rings: [0], // F
    clouds: [],
    bursts: [
      { when: 0, count: 10 }, // K
      { when: 0, count: 10 } // L
    ]
  },
  {
    name: 'row 6, a bomblet',
    effect: BOMBLET_EFFECT,
    rings: [],
    clouds: [],
    bursts: [
      { when: 1, count: 6 }, // I
      { when: 2, count: 6 } // K
    ]
  },
  {
    name: 'row 9, the cattle prod',
    effect: hitEffectOf(5)!,
    rings: [0, 3, 5], // F, G, H
    clouds: [],
    // exe: effects/melee-and-breaking.md, row 9's K, the table at 0x4D61E8 —
    // `when` 0 (0x4D6761) and fifteen particles (0x4D6762).
    bursts: [{ when: 0, count: 15 }] // K
  },
  { name: 'row 10, the bayonet', effect: hitEffectOf(3)!, rings: [0, 3], clouds: [], bursts: [] },
  { name: 'row 11, the trotter', effect: hitEffectOf(1)!, rings: [0, 3], clouds: [], bursts: [] },
  { name: 'row 12, the sword', effect: hitEffectOf(4)!, rings: [0, 3, 5], clouds: [], bursts: [] },
  {
    name: 'row 14, a mine',
    effect: MINE_EFFECT,
    rings: [0], // F
    clouds: [0], // A
    bursts: [
      { when: 0, count: 10 }, // I
      { when: 0, count: 8 } // K
    ]
  }
]

for (const row of ROW_WHENS) {
  test(`${row.name}: every stage is born on when + 1`, { tag: '@nodata' }, () => {
    const effect = loneEffect(row.effect, { x: 0, y: 0, z: 0 })
    const last = Math.max(...row.rings, ...row.clouds, ...row.bursts.map((one) => one.when))
    for (let frame = 1; frame <= last + 2; frame++) {
      frames(effect, 1)
      // exe: effects/stages.md, 0x48BC81..0x48BEE3 — all twelve fire where the
      // counter less one equals `when`. effects/fuse.md, 0x48A5D6 — the counter
      // has ticked ahead of them, so it reads 1 on the effect's first step.
      const born = (when: number): boolean => when + 1 <= frame
      expect(effect.rings, `rings on frame ${frame}`).toHaveLength(row.rings.filter(born).length)
      expect(effect.clouds, `clouds on frame ${frame}`).toHaveLength(row.clouds.filter(born).length)
      const puffs = row.bursts.filter((one) => born(one.when)).reduce((n, one) => n + one.count, 0)
      expect(effect.smoke, `puffs on frame ${frame}`).toHaveLength(puffs)
    }
  })
}

test("the prod's burst is row 9's K, and it shivers on the strike point", { tag: '@nodata' }, () => {
  // exe: effects/melee-and-breaking.md, row 9's K, the bytes from 0x4D6762 — fifteen,
  // up 0, out 0, jitter 50, gravity 0, step 6, colour (11,7,15); the order of the
  // twelve is effects/burst.md's for 0x48C860.
  expect(hitEffectOf(5)!.bursts).toEqual([
    { at: 1, count: 15, colour: [11, 7, 15], out: 0, up: 0, jitter: 50, gravity: 0, step: 6, size: 3, growth: -3, brightness: 15 }
  ])
  // Nothing else of the four melee rows has a burst (the same note: "alone of the four").
  for (const skill of [1, 2, 3, 4]) expect(hitEffectOf(skill)!.bursts ?? []).toHaveLength(0)
  const effect = loneEffect(hitEffectOf(5)!, { x: 100, y: -50, z: 200 })
  const random = seeded(9)
  effect.step(random)
  expect(effect.smoke).toHaveLength(15)
  for (let i = 0; i < 5; i++) effect.step(random)
  // Thrown neither up nor out and nothing pulling it down: no velocity at all, so
  // all that moves a particle is its jitter, −50..+49 an axis a frame
  // (effects/system.md, § The particle, 0x48A6D6..0x48A735) — five steps on it is
  // within 5 × 50 of where the blow landed. The first of the six frames only makes them
  // (effects/child-first-update.md, 0x4A896B).
  for (const one of effect.smoke) {
    expect(one.age).toBe(30)
    expect([one.dx, one.dy, one.dz].map(Math.abs)).toEqual([0, 0, 0])
    expect(Math.abs(one.x - 100)).toBeLessThanOrEqual(250)
    expect(Math.abs(one.y + 50)).toBeLessThanOrEqual(250)
    expect(Math.abs(one.z - 200)).toBeLessThanOrEqual(250)
  }
})

test('the bayonet throws two rings and the sword three', { tag: '@nodata' }, () => {
  expect(hitEffectOf(3)!.rings).toHaveLength(2)
  expect(hitEffectOf(4)!.rings).toHaveLength(3)
  expect(hitEffectOf(5)!.rings).toHaveLength(3)
})

test('the second ring is born three frames after the first', { tag: '@nodata' }, () => {
  const effect = loneEffect(hitEffectOf(3)!, { x: 0, y: 0, z: 0 })
  expect(effect.rings).toHaveLength(0)
  frames(effect, 1)
  expect(effect.rings).toHaveLength(1)
  frames(effect, 2)
  expect(effect.rings).toHaveLength(1)
  frames(effect, 1) // frame 4
  expect(effect.rings).toHaveLength(2)
})

test('a bayonet ring grows 25 a frame and lives seven of them', { tag: '@nodata' }, () => {
  const effect = loneEffect(hitEffectOf(3)!, { x: 100, y: -50, z: 200 })
  frames(effect, 1)
  const [first] = effect.rings
  // exe: effects/child-first-update.md, § The two cases — a `when`-0 ring whose
  // parent is the last object of the list (0x4A896B saves no next) is drawn
  // first at its birth values, radius 0, width 0, age 0 (0x488E2D)…
  expect(first).toMatchObject({ x: 100, y: -50, z: 200, radius: 0, width: 0, age: 0 })
  frames(effect, 1)
  // …and stepped one frame later: 25, 5, 14 (0x48A840..0x48A882).
  expect(first).toMatchObject({ radius: 25, width: 5, age: 14 })
  frames(effect, 3)
  expect(effect.rings[0].radius).toBe(100)
  expect(effect.rings[0].age).toBe(56)
  // 100/14 is 7.14, so the seventh step is the last one under 100.
  frames(effect, 3)
  expect(effect.rings[0].age).toBe(98)
  frames(effect, 1)
  expect(effect.rings.map((one) => one.age)).not.toContain(112)
})

test('a ring born to a parent with a next object is stepped on its birth frame', { tag: '@nodata' }, () => {
  // exe: effects/child-first-update.md, § The two cases — when the parent had a
  // next when its update began, the walk reaches the newborn the same step.
  // Something built after it in the world:
  const field = createEffectField(() => 0)
  field.hit(3, { x: 0, y: 0, z: 0 })
  field.broke({ x: 500, y: 0, z: 0 })
  field.update(FRAME_SECONDS)
  expect(carried(field.all()).rings[0]).toMatchObject({ radius: 25, width: 5, age: 14 })
  // …or its own earlier ring still alive: the bayonet's stage G on frame 4 finds
  // stage F's ring after its parent (the note's bayonet example).
  const effect = loneEffect(hitEffectOf(3)!, { x: 0, y: 0, z: 0 })
  frames(effect, 4)
  expect(effect.rings.map((one) => [one.radius, one.width, one.age])).toEqual([
    [75, 15, 42], // F, born on frame 1 and stepped on 2, 3 and 4
    [25, 5, 14] // G, stepped on its birth frame
  ])
})

test("the sword's big rings SLOW as they go out — the only negative drift", { tag: '@nodata' }, () => {
  const effect = loneEffect(hitEffectOf(4)!, { x: 0, y: 0, z: 0 })
  frames(effect, 1)
  const one = effect.rings[0]
  // exe: effects/child-first-update.md — drawn first unstepped, at the row's 50.
  expect(one.growth).toBe(50)
  frames(effect, 1)
  expect(one.growth).toBe(48) // 50, less the drift, once
  frames(effect, 9)
  expect(one.growth).toBe(30)
  // It is still going: an age step of 4 is twenty-five frames.
  expect(one.age).toBeLessThan(RING_DEAD)
})

test("the sword's second ring closes its hole and opens out on the far side", { tag: '@nodata' }, () => {
  const effect = loneEffect(hitEffectOf(4)!, { x: 0, y: 0, z: 0 })
  frames(effect, 4)
  const two = effect.rings[1]
  // exe: effects/melee-and-breaking.md, row 0x0C — growth 50, drift −6, spread 20, age step
  // 2; born behind the first ring, it takes its first step on its birth frame.
  expect(two).toMatchObject({ radius: 50, width: 20, age: 2 })
  frames(effect, 8)
  expect(ringBand(two)).toEqual({ outer: 234, inner: 234 - 180 })
  // exe: effects/ring.md, 0x48A0DE and 0x48A250..0x48A2F9 — both are signed, and a negative
  // one goes the other way along its angle. The hole closes on its 11th frame…
  frames(effect, 2)
  expect(ringBand(two)).toEqual({ outer: 220, inner: 0 })
  // …the band reaches least far on its 14th…
  frames(effect, 3)
  expect(ringBand(two)).toEqual({ outer: 154, inner: -126 })
  // …and is out on the far side by the time the radius goes below 0.
  frames(effect, 3)
  expect(ringBand(two)).toEqual({ outer: 34, inner: -306 })
  frames(effect, 1)
  expect(ringBand(two)).toEqual({ outer: -18, inner: -18 - 360 })
  frames(effect, 31)
  expect(ringBand(two)).toEqual({ outer: -4606, inner: -4606 - 980 })
})

/** A ring's colour as the card is handed it, a byte a channel. */
const bytes = (one: Parameters<typeof ringColour>[0]): number[] => ringColour(one).map((channel) => channel * 255)

test("R1 (#1731): a ring's colour past 255 wraps, and spills into the channel above", { tag: '@nodata' }, () => {
  const sword = loneEffect(hitEffectOf(4)!, { x: 0, y: 0, z: 0 })
  frames(sword, 4)
  const [, second] = sword.rings
  // exe: effects/ring.md § Over 255 a channel wraps, 0x48A134..0x48A179 and _d3d.dll
  // 0x10003E9D..0x10003EB6 — (11, 6, 15) at an age of 2 asks for 1466, 800 and 2000, in
  // hexadecimal 5BA, 320 and 7D0: D0 of blue, 20 | 7 of green, BA | 3 of red.
  expect(second).toMatchObject({ colour: [11, 6, 15], age: 2 })
  expect(bytes(second)).toEqual([187, 39, 208])
  // …at 4 for 370, 1E0 and 4B0, and at 8 for 1E8, 10A and 29A.
  frames(sword, 1)
  expect(second.age).toBe(4)
  expect(bytes(second)).toEqual([113, 228, 176])
  frames(sword, 2)
  expect(second.age).toBe(8)
  expect(bytes(second)).toEqual([233, 10, 154])

  // exe: effects/self-destroy.md § The child reads row −1, stage H — the ring that never
  // ages asks for 1200, 2400 and 3200 every frame: 4B0, 960 and C80.
  expect(bytes({ colour: [3, 6, 8], age: 0 })).toEqual([185, 108, 128])
})

test("R1 (#1731): from where all three are within 255 a ring thins in its row's own colour", { tag: '@nodata' }, () => {
  // exe: effects/ring.md, the table — the sword's second at 24 is drawn as asked, 176, 96
  // and 240, and so is every frame after it; effects/ring-frames.py, row 12 stage G.
  expect(bytes({ colour: [11, 6, 15], age: 24 })).toEqual([176, 96, 240])
  expect(bytes({ colour: [11, 6, 15], age: 36 })).toEqual([118, 64, 162])
  expect(bytes({ colour: [11, 6, 15], age: 98 })).toEqual([44, 24, 60])
})

test("R3 (#1731): a splash's three rings lie 500 under the water, and every other row's lift is up", { tag: '@nodata' }, () => {
  const WATER = -200
  const effect = loneEffect(SPLASH_EFFECT, { x: 0, y: WATER, z: 0 })
  frames(effect, 5)
  // exe: 0x48C71E adds the row's −500 to the y the splash's Init took from the water
  // (0x488C22), +y up; game space is Y-down.
  expect(effect.rings.map(({ y }) => y)).toEqual([WATER + 500, WATER + 500, WATER + 500])
  // exe: effects/rows.md, `param(b+9)` of rows 4, 14 and 15 — +100, +100, and +100, +300
  // and +600.
  expect(HEAL_EFFECT.rings.map(({ lift }) => lift)).toEqual([-100])
  expect(MINE_EFFECT.rings.map(({ lift }) => lift)).toEqual([-100])
  expect(TNT_EFFECT.rings.map(({ lift }) => lift)).toEqual([-100, -300, -600])
})

test('an effect is spent once its last ring has gone', { tag: '@nodata' }, () => {
  const effect = loneEffect(hitEffectOf(3)!, { x: 0, y: 0, z: 0 })
  expect(effect.over()).toBe(false)
  frames(effect, 30)
  expect(effect.rings).toHaveLength(0)
  expect(effect.over()).toBe(true)
})

test('a BLAST and a BREAKING are the same parameter row', { tag: '@nodata' }, () => {
  // Both ids land on the same init arm — 0x488f80, `push 0; call 0x48ccc0` —
  // so what separates them is the id and nothing about the look.
  expect(BREAK_EFFECT.id).toBe(0x3e)
  expect(BLAST_EFFECT.id).toBe(0x54)
  expect(BREAK_EFFECT.kind).toBe(0)
  expect(BLAST_EFFECT.kind).toBe(0)
  expect(BLAST_EFFECT.clouds).toEqual(BREAK_EFFECT.clouds)
  expect(BLAST_EFFECT.bursts).toEqual(BREAK_EFFECT.bursts)
})

test('row 0 has no ring in it, and five stages that are not rings', { tag: '@nodata' }, () => {
  // F, G and H are off, which is why a hit and a blast look nothing alike.
  expect(BREAK_EFFECT.rings).toHaveLength(0)
  expect(BREAK_EFFECT.clouds).toHaveLength(2)
  expect(BREAK_EFFECT.bursts).toHaveLength(3)
})

test('the fireball is a hundred and forty sprites, and it comes first', { tag: '@nodata' }, () => {
  const effect = loneEffect(BLAST_EFFECT, { x: 0, y: -100, z: 0 })
  frames(effect, 1)
  // Stage B on frame 1: seventy sprites, dark red.
  expect(effect.clouds).toHaveLength(1)
  expect(effect.clouds[0].blobs).toHaveLength(70)
  expect(effect.clouds[0].colour).toEqual([16, 0, 0])
  frames(effect, 1)
  // …and stage A on frame 2, seventy more.
  expect(effect.clouds).toHaveLength(2)
  expect(effect.clouds[0].blobs.length + effect.clouds[1].blobs.length).toBe(140)
})

test('the fireball goes UP, and gravity brings it back', { tag: '@nodata' }, () => {
  // The engine's world has +y up — all three of its force generators point
  // (0,-1,0) — so the byte it subtracts from the vertical is gravity. Game
  // space is Y-down, so a rising sprite has a NEGATIVE y velocity here.
  const effect = loneEffect(BLAST_EFFECT, { x: 0, y: 0, z: 0 })
  frames(effect, 1)
  const cloud = effect.clouds[0]
  expect(cloud.blobs.every((blob) => blob.dy < 0)).toBe(true)
  const before = cloud.blobs[0].dy
  frames(effect, 1)
  // Gravity is 20 a frame and it takes the climb off, so dy moves toward zero.
  expect(cloud.blobs[0].dy).toBe(before + 20)
  // …and out along its own bearing at the same time — but NOT every one of them,
  // and that is the engine's own arithmetic rather than a flake. The in-plane
  // speed is `((trig * sinPitch) >> 11) * out * spread >> 7` with `trig` at most
  // 256 and `sinPitch` at most 178, so a sprite whose pitch rolls under about
  // 2.5° has BOTH its horizontal components truncate to exactly zero and goes
  // straight up. The cone is 44° wide out of a `rand() % 0xc9`, which puts that
  // at roughly one sprite in sixteen — so asserting it on blob 0 alone failed
  // about that often, and the claim belongs to the population.
  const moved = cloud.blobs.filter((blob) => Math.hypot(blob.x, blob.z) > 0)
  expect(moved.length / cloud.blobs.length, 'the fireball did not spread').toBeGreaterThan(0.8)
  // …and the ones that did not are exactly the ones with nothing sideways to
  // move along: nothing else can hold a sprite still.
  for (const blob of cloud.blobs) {
    if (Math.hypot(blob.x, blob.z) > 0) continue
    expect(blob.dx, 'a sprite stood still with a sideways speed').toBe(0)
    expect(blob.dz, 'a sprite stood still with a sideways speed').toBe(0)
  }
})

test('a fireball SHRINKS over twenty frames and then is gone', { tag: '@nodata' }, () => {
  const effect = loneEffect(BLAST_EFFECT, { x: 0, y: 0, z: 0 })
  frames(effect, 1)
  const cloud = effect.clouds[0]
  const born = cloudSize(cloud)
  frames(effect, 1)
  expect(cloudSize(cloud)).toBeLessThan(born)
  // The age steps 5 a frame and dies at 100: twenty steps. The first cloud is made by
  // the last object of the list and stepped from frame 2; the second is made on frame 2
  // with the first behind its parent, and stepped in it (effects/child-first-update.md,
  // 0x4A896B): they go together, on frame 21.
  expect(CLOUD_DEAD / CLOUD_STEP).toBe(20)
  frames(effect, 18) // frame 20
  expect(effect.clouds).toHaveLength(2)
  frames(effect, 1)
  expect(effect.clouds).toHaveLength(0)
})

test('a cloud does not flash the way a ring does', { tag: '@nodata' }, () => {
  // A ring divides its colour by its age and so asks for thousands on frame one,
  // and wraps; a cloud's law is flat, `c * 400 >> 6`, so the most it asks for
  // is 193.
  expect(cloudChannel(16)).toBe(100)
  expect(cloudChannel(0)).toBe(0)
  expect(cloudChannel(31)).toBe(193)
})

test('the smoke bursts come after the fireball, and none of them falls', { tag: '@nodata' }, () => {
  const effect = loneEffect(BREAK_EFFECT, { x: 0, y: 0, z: 0 })
  frames(effect, 1)
  expect(effect.smoke).toHaveLength(0)
  frames(effect, 1) // stage I on frame 2
  expect(effect.smoke).toHaveLength(4)
  frames(effect, 1) // stages J and K on frame 3
  expect(effect.smoke).toHaveLength(14)
  // Row 0's bursts all carry a gravity of 0, so a puff drifts and never falls.
  expect(effect.smoke.every((one) => one.kind.gravity === 0)).toBe(true)
})

test('the smoke goes out, and the effect with it', { tag: '@nodata' }, () => {
  const effect = loneEffect(BREAK_EFFECT, { x: 0, y: 0, z: 0 })
  frames(effect, 3)
  expect(effect.over()).toBe(false)
  // The longest-lived stage is K, at an age step of 3: thirty-four frames from
  // the frame it appeared.
  frames(effect, 34)
  expect(effect.smoke).toHaveLength(0)
  expect(effect.over()).toBe(true)
})

test('a long frame does not let a stage go by unfired', { tag: '@nodata' }, () => {
  // The engine counts FRAMES; a renderer that stalls hands back a delta worth
  // several, and both rings must still be born.
  const effect = loneEffect(hitEffectOf(4)!, { x: 0, y: 0, z: 0 })
  effect.step(undefined, 6)
  expect(effect.rings).toHaveLength(3)
})
