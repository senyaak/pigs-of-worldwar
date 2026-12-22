// PHASE 002 (domain) — the FLOOR under the power gauge, and the charges it
// never reaches. Pure.
//
// Read out of the exe (weapons/fire/gauge.md in the disasm repo, § 2): the
// fire routine 0x493e40 opens with `if (charge < 0x400) charge = 0x400`
// (0x493e58..0x493e6b, unsigned), before any of its arms hands the charge to
// `Pig::Fire`. So a grenade let go the moment its gauge starts still leaves at
// a quarter of its top speed; and the arms that replace the charge with a full
// 0xFFF — the mortars' among them — are not touched by it.
//
// …and the floor stops at `Pig::Fire`: the shot routine's arms for the laid
// charges, 35..38, make their projectile with a literal charge of 0 and a
// pitch of 0 (weapons/laid-charge-rest.md, 0x47B336 and 0x47B3EC), so a MINE,
// an AP MINE, TNT and 38 are born with no speed at all.
//
// Driven through the REAL attack (lib/game/attack.ts): the press, the gauge,
// the release, the fuse, the laying clip and the throw. Only the leaves are
// stubbed, and the throw's and the plant's stubs hand the charge they are
// given to the real constructor line (`lob`, lib/game/grenade.ts). The last
// two cases put a charge down with the real `plant` and `lay`.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { lob } from '../src/lib/game/grenade'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { GAUGE_FULL, GAUGE_STEP, LAID_CHARGE, leavesWith } from '../src/lib/game/gauge'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { createMines } from '../src/lib/game/mines'
import type { Mines } from '../src/lib/game/mines'
import { ObstacleField } from '../src/lib/game/obstacles'
import { SKILL } from '../src/lib/game/skills'
import type { Bullets } from '../src/lib/game/bullets'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import { terrain } from './fixture'
import { pigOf } from './weapons/kit'
import { NO_SHELLS } from './mineWorld'

const GRENADE = 19
const MORTAR = 28
const MINE = 35
const SUPER_TNT = 38
/** A class with nothing to do with the throw: the attack is under test, not
 * the kit (unit/weapons/kit.ts puts the skill in the hand anyway). */
const GRUNT = 0
const AIM = 0x200
/** Where the stubs build their lob from, and where the real `plant` and `lay`
 * find the hand — any point will do, the speed is the subject. */
const HAND = { x: 0, y: -300, z: 0 }

interface Made {
  /** The charge the attack handed the shot, 0..0xFFF. */
  charge: number
  /** The speed the constructor made it with, in exe units a FRAME. */
  perFrame: number
}

interface Fired {
  thrown: Made | null
  planted: Made | null
  /** How many mines the laying clip put down. */
  laid: number
}

const madeWith = (skill: number, aim: number, charge: number): Made => {
  const one = lob(skill, HAND, 0, aim, charge, () => 0)!
  return { charge, perFrame: Math.hypot(one.vx, one.vy, one.vz) * FRAME_SECONDS }
}

/**
 * Press FIRE with `skill` in the trotters, hold it for `frames` exe frames of
 * charging, let go, and run on until the thing leaves the hand — or the
 * laying clip puts it down. The update that sees the button up adds nothing
 * (0x4937b7 → 0x493b46; lib/game/gauge.ts).
 */
function fireAfter(skill: number, frames: number): Fired {
  const fired: Fired = { thrown: null, planted: null, laid: 0 }
  const done = (): boolean => fired.thrown !== null || fired.planted !== null || fired.laid > 0
  const grenades = {
    parked: () => false,
    thrown: () => 0,
    throwOne: (_pig: unknown, aim: number, charge: number) => {
      fired.thrown = madeWith(skill, aim, charge)
      return true
    },
    plant: (_pig: unknown, charge: number) => {
      // `plant` lays it with pitch 0 (lib/game/lobs.ts).
      fired.planted = madeWith(skill, 0, charge)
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
    mines: {
      lay: () => {
        fired.laid++
        return true
      }
    },
    sights: { refuse: () => {}, angle: () => AIM } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    // Every clip as long as the laying one, so a laid charge's clip has an
    // event to reach: clip 77 runs 28 frames (weapons/laid-charge-rest.md
    // § The point). A throw's length does not touch its charge.
    clips: Array.from({ length: 128 }, () => ({ frameCount: 28 })),
    bark: () => {}
  })
  const pig = pigOf(GRUNT)
  pig.holding = skill
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, skill), 'the press is answered').not.toBe('none')
  // The hold, an exe frame an update: the gauge adds `GAUGE_STEP` on each,
  // the press's own first (0x493812..0x493822, 0x493ad8..0x493ae1).
  for (let frame = 0; frame < frames; frame++) attack.update(FRAME_SECONDS, pig, skill)
  attack.hold(false)
  for (let frame = 0; frame < 200 && !done(); frame++) {
    attack.update(FRAME_SECONDS, pig, skill)
  }
  return fired
}

test('R1: a grenade let go after ONE frame of charging leaves at a quarter, 75 a frame', { tag: '@nodata' }, () => {
  const early = fireAfter(GRENADE, 1).thrown
  expect(early, 'the grenade left the hand').not.toBeNull()
  // One frame of charging is 0x50 (0x493812); the fire routine raises it to
  // the floor before the throw's arm hands it on.
  // exe: weapons/fire/gauge.md § 2, 0x493e63 — `if (charge < 0x400) charge = 0x400`
  expect(early!.charge).toBe(0x400)
  // The constructor's `row.speed * charge >> 12` (0x432159) with the
  // grenade's 300: 300 * 0x400 >> 12 = 75 a frame, not 300 * 0x50 >> 12 = 5.
  // exe: weapons/fire/gauge.md § 2, 0x493e63, and § 3, 0x432159
  expect(early!.perFrame).toBeCloseTo(75, 9)
})

test('R1: a grenade let go after 26 frames leaves with its charge unchanged, 0x820', { tag: '@nodata' }, () => {
  const half = fireAfter(GRENADE, 26).thrown
  expect(half, 'the grenade left the hand').not.toBeNull()
  // exe: weapons/fire/gauge.md § 2, 0x493e63 — the floor only raises; the
  // grenades' arm 0x493f0c hands on `[game+0x4e4]` as it stands: 26 frames of
  // 0x50 (0x493812), the release adding nothing (ai/fire.md § 6, 0x4937B7)
  expect(half!.charge).toBe(26 * GAUGE_STEP)
  expect(half!.charge).toBe(0x820)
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
  const shell = fireAfter(MORTAR, 0).thrown
  expect(shell, 'the shell left the tube').not.toBeNull()
  // exe: weapons/fire/gauge.md § 2, arm 0x493f25 for 28, 49 and 50 —
  // `Pig::Fire` is handed 0xFFF, an immediate (0x493f32)
  expect(shell!.charge).toBe(0xfff)
})

for (const [name, skill, arm] of [
  ['TNT', SKILL.TNT, '0x47B3EC'],
  ['skill 38', SUPER_TNT, '0x47B3EC']
] as const) {
  test(`R2: ${name} is laid with a charge of 0 and no speed, not the quarter`, { tag: '@nodata' }, () => {
    const fired = fireAfter(skill, 0)
    expect(fired.thrown, 'nothing is thrown').toBeNull()
    expect(fired.planted, 'the laying clip put it down').not.toBeNull()
    // exe: weapons/laid-charge-rest.md, 0x47B3EC (and 0x47B3F3, the pitch) —
    // the shot arm 0x47B3B1 for 37 and 38 pushes a literal 0 as the
    // constructor's charge, not the floored 0x400 `Pig::Fire` holds
    expect(fired.planted!.charge, `the arm at ${arm}`).toBe(0)
    // exe: weapons/laid-charge-rest.md, 0x432159..0x432173 — `row.speed * 0
    // >> 12` = 0; the quarter would have started it at 50 * 0x400 >> 12 = 12
    expect(fired.planted!.perFrame).toBe(0)
  })
}

test('R2: a MINE is laid, not thrown — nothing hands it a charge', { tag: '@nodata' }, () => {
  const fired = fireAfter(MINE, 0)
  // exe: weapons/laid-charge-rest.md, 0x47B336 — the shot arm 0x47B2C8 for 35
  // and 36 makes the mine with a charge of 0: the floored 0x400 reaches no
  // throw, and the laying clip's event is what puts it down
  expect(fired.thrown, 'nothing is thrown').toBeNull()
  expect(fired.laid).toBe(1)
})

test('R2: the real plant puts TNT down with no speed, and it comes to rest straight below', { tag: '@nodata' }, () => {
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => HAND },
      random: () => 0
    },
    () => undefined
  )
  const pig = pigOf(GRUNT)
  pig.holding = SKILL.TNT
  expect(lobs.plant(pig, LAID_CHARGE)).toBe(true)
  const [charge] = lobs.all()
  // exe: weapons/laid-charge-rest.md, 0x47B3EC and 0x432159..0x432173 — born
  // with a speed of 0; 0x4A9100 sets no velocity (0x4A910B)
  expect(Math.hypot(charge.vx, charge.vy, charge.vz)).toBe(0)
  const born = { x: charge.x, z: charge.z }
  for (let i = 0; i < 10; i++) lobs.update(FRAME_SECONDS)
  expect(charge.resting).toBe(true)
  // exe: weapons/laid-charge-rest.md § What the player sees — it rests directly
  // below the point it appeared at: no distance across the ground
  expect([charge.x, charge.z]).toEqual([born.x, born.z])
})

test('R2: the real lay puts a MINE straight below where it appears', { tag: '@nodata' }, () => {
  const mines: Mines = createMines(
    {
      ...NO_SHELLS,
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      random: () => 0,
      pose: { boneToWorld: () => ({ x: 120, y: -300, z: -40 }) }
    },
    () => undefined
  )
  const pig = pigOf(GRUNT)
  expect(mines.lay(pig, MINE)).toBe(true)
  // exe: weapons/laid-charge-rest.md, 0x47B336 — charge 0 and pitch 0, so the
  // mine drops straight down from where it is made and goes nowhere across
  // the ground
  const [mine] = mines.laid()
  expect([mine.x, mine.z]).toEqual([120, -40])
})
