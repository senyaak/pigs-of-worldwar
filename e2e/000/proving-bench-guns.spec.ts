// PHASE 000 (continued) — THE GUN BENCH: every gun in 6..14 and 18 fired down the
// proving ground at a dummy through the real attack (e2e/bench.ts), its damage,
// reach and knock against the numbers read from the exe.
//
// Three things every case asserts, and where each is read:
//
// - **Reach**: the row's speed (0x4C2030 + kind × 40) times the lifetime the switch
//   at 0x4320D5 gives the kind, weapons/fire/projectile-class.md: how far the round
//   flies straight, before it falls (weapons/fire/past-its-life.md). The kind comes
//   off the weapon's record, field +0x10.
// - **Damage**: the row's +0x0C (weapons/fire/damage.md) times the hit handler's
//   `edi` (0x478796, 0x47878F, weapons/fire/hit-by-projectile.md).
// - **Knock**: the literal at 0x478A99/0x478A9D, 0x30 for every kind but 0x12, in
//   exe units a frame, which 0x4A9260 ADDS to the speed the body has when the round
//   lands: `knock` is what each round added. That is the SPEED; its line, the
//   projectile's own launch pitch and bearing (0x478AA1), is unit/bullets.spec.ts's
//   (`SHOT_SHOVE`, lib/game/bullets.ts). Every round here flies level, so every add
//   is level and the dummy skims along the strip.
//
// **A case that says KNOWN SHORT pins what the remake does today, with what the exe
// does beside it and the issue that owns the gap.** When that issue lands the case
// goes red, and whoever landed it writes the exe's number in.
//
// Run with `npm run e2e:locked -- e2e/000/proving-bench-guns.spec.ts`: it needs the
// installed game and no window.

import { expect, test } from '@playwright/test'

import { benchInstalled, fireAtDummy } from '../bench'
import { GAME_DIR } from '../launch'

const PISTOL = 6
const RIFLE = 7
const RIFLE_BURST = 8
const MACHINE_GUN = 9
const HEAVY_M_GUN = 10
const SNIPER_RIFLE = 11
const SHOTGUN = 12
const SUPER_SHOTGUN = 13
const FLAME_THROWER = 14
const TRANQUILLISER_DART = 18

/** Each throw of the dummy against the exe's: the speeds are floats off a vector sum. */
const expectKnock = (knock: number[], exe: number[]): void => {
  expect(knock.map((speed) => Math.round(speed * 1000) / 1000)).toEqual(exe)
}

test.beforeEach(() => {
  test.skip(!benchInstalled(), `no game install at ${GAME_DIR}`)
})

test('6 PISTOL: one round, 6000 of reach, 20 points and a knock of 48', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(PISTOL)
  // exe: weapons/fire/shot-and-muzzle.md, 0x47A298: the common shape, one projectile.
  expect(rounds).toBe(1)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 12, speed 300 for 20 frames.
  expect(reach).toBeCloseTo(300 * 20, 3)
  // exe: weapons/fire/damage.md: row +0x0C 2560; 0x478796: kind 0x0C has `edi` 1.
  expect(damage).toEqual([20])
  expect(lost).toBe(20)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30.
  expectKnock(knock, [48])
})

test('7 RIFLE: one round, 9000 of reach, 20 points and a knock of 48', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(RIFLE)
  // exe: weapons/fire/shot-and-muzzle.md, 0x47A298: the common shape, one projectile.
  expect(rounds).toBe(1)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 13, speed 300 for 30 frames.
  expect(reach).toBeCloseTo(300 * 30, 3)
  // exe: weapons/fire/damage.md: row +0x0C 2560; 0x478796: kind 0x0D has `edi` 1.
  expect(damage).toEqual([20])
  expect(lost).toBe(20)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30.
  expectKnock(knock, [48])
})

test('8 RIFLE BURST: three rounds, 9000 of reach, 15 points a round and each round adding 48', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(RIFLE_BURST)
  // exe: weapons/fire/burst.md, 0x479C97: three rounds a press, at frames 0, 10 and
  // 20, each a whole call of the fire routine.
  expect(rounds).toBe(3)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 14, speed 300 for 30 frames.
  expect(reach).toBeCloseTo(300 * 30, 3)
  // exe: weapons/fire/damage.md: row +0x0C 1920; 0x478796: kind 0x0E has `edi` 1,
  // so each round that lands pays its own 15 — and all three land here.
  expect(damage).toEqual([15, 15, 15])
  expect(lost).toBe(45)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30 a round, and
  // 0x4A9260 ADDS it to the speed the body has by then, ten frames on.
  expectKnock(knock, [48, 48, 48])
})

test('9 MACHINE GUN: eleven rounds, 7500 of reach, the first round ×5 and the whole burst landing', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(MACHINE_GUN)
  // exe: weapons/fire/burst.md, 0x479CC7: eleven rounds a press, frames 20 to 60
  // every 4, each a whole call of the fire routine.
  expect(rounds).toBe(11)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 16, speed 300 for 25 frames.
  expect(reach).toBeCloseTo(300 * 25, 3)
  // exe: weapons/fire/damage.md: row +0x0C 512; weapons/fire/hit-by-projectile.md,
  // 0x47878F: kind 0x10 has `edi` 5, so the first round is 20, the next four are
  // absorbed and the six after pay 4 each. All eleven land here (the knocks below),
  // so the dummy takes the whole burst's 44 (weapons/fire/burst.md, "One burst, one
  // hit counter").
  expect(damage).toEqual([20, 4, 4, 4, 4, 4, 4])
  expect(lost).toBe(44)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30 a round, and
  // 0x4A9260 ADDS it to the speed the body has by then, four frames on.
  expectKnock(knock, Array<number>(11).fill(48))
})

test('10 HEAVY M-GUN: eleven rounds, 7500 of reach, the first round ×5, the dummy killed on the third that pays', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(HEAVY_M_GUN)
  // exe: weapons/fire/burst.md, 0x479CC7: eleven rounds a press, frames 20 to 60
  // every 4 (9's set-up arm 0x479C09), each one projectile (fire arm 0x47A67D).
  expect(rounds).toBe(11)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 17, speed 300 for 25 frames.
  expect(reach).toBeCloseTo(300 * 25, 3)
  // exe: weapons/fire/damage.md: row +0x0C 1024; weapons/fire/hit-by-projectile.md,
  // 0x47878F: kind 0x11 has `edi` 5, so the first round is 40, the next four are
  // absorbed and the sixth and seventh pay 8 each. Seven land here (the knocks
  // below), and the seventh finds 2 of the grunt's 50 left (CLASS_HEALTH,
  // lib/game/health.ts): the dummy is dead, and the rounds after it only knock.
  expect(damage).toEqual([40, 8, 8])
  expect(lost).toBe(50)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30 a round, and
  // 0x4A9260 ADDS it to the speed the body has by then, four frames on; 0x4789EF
  // throws a fresh corpse as happily as a live pig.
  expectKnock(knock, Array<number>(7).fill(48))
})

test('11 SNIPER RIFLE: one round, straight to the map\'s edge, 40 points and a knock of 48', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(SNIPER_RIFLE)
  // exe: weapons/fire/shot-and-muzzle.md, 0x47A298: the common shape, one projectile.
  expect(rounds).toBe(1)
  // exe: weapons/fire/past-its-life.md, 0x436044..0x43614C: a round is over at the
  // map's edge, x past 15871, which is nearer the muzzle here than the 90 frames of
  // kind 15 (0x4320D5) carry it. It gets there straight, long past where a rifle's
  // would fall; the 90 are unit/roundFlight.spec.ts's.
  expect(reach).toBeGreaterThan(300 * 50)
  expect(reach).toBeLessThan(300 * 90)
  // exe: weapons/fire/damage.md: row +0x0C 5120; 0x478796: kind 0x0F has `edi` 1.
  expect(damage).toEqual([40])
  expect(lost).toBe(40)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30.
  expectKnock(knock, [48])
})

test('12 SHOTGUN: ten pellets, 4500 of reach, 30 points and a knock climbing by 6 to 60', async () => {
  const { rounds, reach, damage, lost, knock, thrown } = await fireAtDummy(SHOTGUN)
  // exe: weapons/fire/shotgun.md, 0x47A7B0: a loop of ten projectiles a press.
  expect(rounds).toBe(10)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 18, speed 300 for 15 frames.
  expect(reach).toBeCloseTo(300 * 15, 3)
  // exe: weapons/fire/damage.md: row +0x0C 384; weapons/fire/hit-by-projectile.md,
  // 0x47878F: kind 0x12 has `edi` 5: the first pellet 15, four absorbed, five at 3.
  expect(damage).toEqual([15, 3, 3, 3, 3, 3])
  expect(lost).toBe(30)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A99: 6 a pellet for kind 0x12 alone,
  // and 0x4A9260 is an ADD, so ten pellets landing with no frame between them stack
  // to 60 — a hair under, the vectors' sum, for the pellets' lines part by up to
  // ±16 of 4096 (weapons/fire/shotgun.md).
  expectKnock(knock, Array<number>(10).fill(6))
  expect(thrown[9]).toBeCloseTo(60, 1)
})

test('13 SUPER SHOTGUN: ten pellets, 4500 of reach, 30 points and a knock climbing by 48 to 480', async () => {
  const { rounds, reach, damage, lost, knock, thrown } = await fireAtDummy(SUPER_SHOTGUN)
  // exe: weapons/fire/shotgun.md, 0x47A7B0: the one arm of 12 and 13, ten projectiles.
  expect(rounds).toBe(10)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 19, speed 300 for 15 frames.
  expect(reach).toBeCloseTo(300 * 15, 3)
  // exe: weapons/fire/damage.md: row +0x0C 384; weapons/fire/hit-by-projectile.md,
  // 0x47878F: kind 0x13 has `edi` 5: the first pellet 15, four absorbed, five at 3.
  // Then the ground: the knock leaves the dummy FLYING at 480 a frame, level, and
  // its first contact is over the landscape's 200, so it takes the fall arm's flat
  // 508/128 (movement/falling.md, 0x477282; FALL_POINTS, lib/game/falling.ts),
  // shown rounded as 4.
  expect(damage).toEqual([15, 3, 3, 3, 3, 3, 4])
  expect(lost).toBeCloseTo(30 + 508 / 128, 5)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A92: the 6 is for kind 0x12 ALONE;
  // this is kind 0x13, so each pellet adds the literal 0x30 (0x478A9D), and
  // 0x4A9260 is an ADD, so ten pellets stack to 480, a hair under for their lines'
  // jitter.
  expectKnock(knock, Array<number>(10).fill(48))
  expect(thrown[9]).toBeCloseTo(480, 0)
})

test('14 FLAME THROWER: seventeen rounds, 3000 of reach, the first round ×5 and each round adding 48', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(FLAME_THROWER)
  // exe: weapons/fire/burst.md, 0x479CC7: seventeen rounds a press, frames 20 to 100
  // every 5 (set-up arm 0x479C26), each one projectile (fire arm 0x47A951).
  expect(rounds).toBe(17)
  // exe: weapons/fire/projectile-class.md, 0x4320D5: kind 23, speed 150 for 20 frames.
  expect(reach).toBeCloseTo(150 * 20, 3)
  // exe: weapons/fire/damage.md: row +0x0C 768; weapons/fire/hit-by-projectile.md,
  // 0x478788: kind 0x17 has `edi` 5, so the first round is 30 and the next four are
  // absorbed. Four land here (the knocks below): the throws take the dummy off the
  // rounds' path after the fourth, so the sixth, which would pay 6, never lands and
  // the 30 is all it takes.
  expect(damage).toEqual([30])
  expect(lost).toBe(30)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30 a round, and
  // 0x4A9260 ADDS it to the speed the body has by then, five frames on.
  expectKnock(knock, [48, 48, 48, 48])
})

test('18 TRANQUILLISER DART: one round, 9000 of reach, 20 points and a knock of 48, its status not built (#49)', async () => {
  const { rounds, reach, damage, lost, knock } = await fireAtDummy(TRANQUILLISER_DART)
  // exe: weapons/fire/shot-and-muzzle.md, 0x47A298: the common shape, one projectile.
  expect(rounds).toBe(1)
  // exe: 0x4320D5, byte map 0x4325E0 to arm 0x4320EE: kind 54 lives 30 frames, at the
  // row's speed 300 (0x4C2030 + 54 × 40), weapons/fire/projectile-class.md.
  expect(reach).toBeCloseTo(300 * 30, 3)
  // exe: weapons/fire/damage.md: row +0x0C 2560; 0x478796: kind 0x36 is past the byte
  // map's bound, so `edi` is 1. Its status (0x47893E) is not asserted: #49 builds it.
  expect(damage).toEqual([20])
  expect(lost).toBe(20)
  // exe: weapons/fire/hit-by-projectile.md, 0x478A9D: the literal 0x30.
  expectKnock(knock, [48])
})
