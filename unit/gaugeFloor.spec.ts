// PHASE 002 (domain) — the FLOOR under the power gauge. Pure.
//
// Read out of the exe (weapons/fire/gauge.md in the disasm repo, § 2): the
// fire routine 0x493e40 opens with `if (charge < 0x400) charge = 0x400`
// (0x493e58..0x493e6b, unsigned), before any of its arms hands the charge to
// `Pig::Fire`. So a grenade let go the moment its gauge starts still leaves at
// a quarter of its top speed; and the arms that replace the charge with a full
// 0xFFF — the mortars' among them — are not touched by it.
//
// Driven through the REAL attack (lib/game/attack.ts): the press, the gauge,
// the release, the fuse and the throw. Only the leaves are stubbed, and the
// throw's stub hands the charge it is given to the real constructor line
// (`lob`, lib/game/grenade.ts).

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { lob } from '../src/lib/game/grenade'
import { EXE_FRAME_SECONDS, FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GAUGE_FULL, GAUGE_STEP, leavesWith } from '../src/lib/game/gauge'
import type { Lobs } from '../src/lib/game/lobs'
import type { Bullets } from '../src/lib/game/bullets'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import { pigOf } from './weapons/kit'

const GRENADE = 19
const MORTAR = 28
/** A class with nothing to do with the throw: the attack is under test, not
 * the kit (unit/weapons/kit.ts puts the skill in the hand anyway). */
const GRUNT = 0
const AIM = 0x200
/** Where the throw's stub builds its lob from — any point will do, the speed
 * is the subject. */
const HAND = { x: 0, y: -300, z: 0 }

interface Thrown {
  /** The charge the attack handed the throw, 0..0xFFF. */
  charge: number
  /** The speed the constructor launched it at, in exe units a FRAME. */
  perFrame: number
}

/**
 * Press FIRE with `skill` in the trotters, hold it for `frames` engine frames
 * of charging (the update that sees the button up charges too, so the release
 * comes on the last of them), and run on until the thing leaves the hand.
 */
function throwAfter(skill: number, frames: number): Thrown | null {
  let thrown: Thrown | null = null
  const grenades = {
    thrown: () => 0,
    throwOne: (_pig: unknown, aim: number, charge: number) => {
      const one = lob(skill, HAND, 0, aim, charge, () => 0)!
      thrown = { charge, perFrame: Math.hypot(one.vx, one.vy, one.vz) * FRAME_SECONDS }
      return true
    }
  } as unknown as Lobs
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades,
    swings: { begin: () => false } as unknown as Strikes,
    heals: { begin: () => false } as unknown as Heals,
    pockets: { begin: () => false },
    hides: { begin: () => false },
    sacrifice: { begin: () => false },
    firstAid: { begin: () => false },
    shockwave: { begin: () => false },
    jetpack: { begin: () => false, bailable: () => false, bail: () => false, live: () => false },
    guided: { launch: () => false, detonate: () => false, live: () => false },
    mines: { lay: () => false },
    sights: { refuse: () => {}, angle: () => AIM } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  const pig = pigOf(GRUNT)
  pig.holding = skill
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, skill)).toBe('used')
  // The whole hold in one update, with the button already up: the gauge adds
  // `GAUGE_STEP` an engine frame and lets go on that same update.
  attack.hold(false)
  attack.update(frames * EXE_FRAME_SECONDS, pig, skill)
  for (let frame = 0; frame < 200 && thrown === null; frame++) {
    attack.update(EXE_FRAME_SECONDS, pig, skill)
  }
  return thrown
}

test('R1: a grenade let go after ONE frame of charging leaves at a quarter, 75 a frame', { tag: '@nodata' }, () => {
  const early = throwAfter(GRENADE, 1)
  expect(early, 'the grenade left the hand').not.toBeNull()
  // One frame of charging is 0x50 (0x493812); the fire routine raises it to
  // the floor before the throw's arm hands it on.
  // exe: weapons/fire/gauge.md § 2, 0x493e63 — `if (charge < 0x400) charge = 0x400`
  expect(early!.charge).toBe(0x400)
  // The constructor's `row.speed * charge >> 12` (0x432159) with the
  // grenade's 300: 300 * 0x400 >> 12 = 75 a frame, not 300 * 0x50 >> 12 = 5.
  // exe: weapons/fire/gauge.md § 2, 0x493e63, and § 3, 0x432159
  // (to a tenth: the remake divides by 0xFFF where the exe shifts by 12).
  expect(early!.perFrame).toBeCloseTo(75, 1)
})

test('R1: a grenade let go at 0x800 leaves with its charge unchanged', { tag: '@nodata' }, () => {
  const half = throwAfter(GRENADE, 0x800 / GAUGE_STEP)
  expect(half, 'the grenade left the hand').not.toBeNull()
  // exe: weapons/fire/gauge.md § 2, 0x493e63 — the floor only raises; the
  // grenades' arm 0x493f0c hands on `[game+0x4e4]` as it stands
  expect(half!.charge).toBeCloseTo(0x800, 6)
})

test('R1: the floor is a quarter and only raises', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md § 2, 0x493e58..0x493e6b — `eax = 0x400`, an
  // unsigned `jae` past the write when the charge is at or above it
  expect(leavesWith(0)).toBe(0x400)
  expect(leavesWith(0x3ff)).toBe(0x400)
  expect(leavesWith(0x400)).toBe(0x400)
  expect(leavesWith(0x401)).toBe(0x401)
  expect(leavesWith(GAUGE_FULL)).toBe(0xfff)
})

test('R2 UNCHANGED: the mortar has no gauge and still leaves at full charge', { tag: '@nodata' }, () => {
  const shell = throwAfter(MORTAR, 0)
  expect(shell, 'the shell left the tube').not.toBeNull()
  // exe: weapons/fire/gauge.md § 2, arm 0x493f25 for 28, 49 and 50 —
  // `Pig::Fire` is handed 0xFFF, an immediate (0x493f32)
  expect(shell!.charge).toBe(0xfff)
})
