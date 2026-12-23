// PHASE 002 (domain) — the HAND-DETONATE: which shots a second FIRE press sets
// off where they fly. Pure.
//
// Read out of the exe (weapons/missiles.md in the disasm repo, § The
// HAND-DETONATE, 0x435B90): the battle input handler, on a fresh FIRE press,
// hands the shot the fire arm parked to 0x435B90 when its `[+0xA3]` is 1
// (0x494839), and that routine finishes it this frame. `[+0xA3]` is the row's
// +0x1D, copied by the constructor (0x4320CB). It is its own byte, not the
// contact class: the two AIRBURSTS are contact shells and carry it, the
// bazooka's rocket and the mortar's shell are contact shells and do not.
//
// WHICH shots it reaches is § Which shots one press reaches, beside it: the
// pig's own parked shot `[pig+0x16C]` (0x494829) and every shot chained behind
// it that passes 0x435B90's entry (the recursion at 0x435E6F). A burst chains
// its children behind itself, and the destructor's tail hands the pointer to
// the ended shot's previous, else its next — or to nobody after the arms that
// clear its flag, the AIRBURST's and the SUPER GRENADE's among them (0x4357F4,
// 0x43588F..0x4358EE).

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { CLEARS_SEAT, createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { BOMBLET, lobOf } from '../src/lib/game/grenade'
import { fromExeFrames } from '../src/lib/game/ballistics'
import { SKILL } from '../src/lib/game/skills'
import { LAID_CHARGE } from '../src/lib/game/gauge'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Bullets } from '../src/lib/game/bullets'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import type { Target } from '../src/lib/game/targets'
import { terrain } from './fixture'
import { pigOf } from './weapons/kit'
import { standInBox } from './standInBox'

const AIRBURST = 31
const SUPER = 32
const BAZOOKA = 29
const MORTAR = 28
const GRENADE = 19
const CLUSTER = 20
const PYROTECH = 3
const STEP = 1 / 60
/** Frames the gauge is held before the release throws: a short lob, long
 * enough in the air for a press to land well before it comes down. */
const HELD_FRAMES = 30
/** Frames after the shot leaves that the second press comes. */
const PRESS_AFTER = 10
const AIM = 0x300
/** Steep enough for a mortar's shell to come down inside the map's edge, past which it is
 * over in the air (0x436044). */
const MORTAR_AIM = 0x380
/**
 * Past a grenade's arming frames, so a press reaches it: the hand-detonate
 * turns away a shot still in state 0 (0x435BB3..0x435BC0, `weapons/missiles.md`
 * § The HAND-DETONATE), and the grenade family's row +0x14 is three frames
 * (`weapons/fire/grenade-state-machine.md`, 0x432066). These presses are about
 * which shots a press reaches, not about when, so they come once it is armed.
 */
const pastArming = (lobs: Lobs): void => lobs.update(fromExeFrames(3))

test('every row here carries the exe row +0x1D, the hand-detonate flag', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md, 0x435B90 — row +0x1D, read off 0x4C2030 +
  // kind·40 + 0x1D for each kind below: 1 on the AIRBURSTS (0, 1), the grenade
  // family 24..34, kind 37 and the tank's airburst (48); 0 on the rocket (10),
  // its sub-shell row (11), the mortar (42), the tank's bazooka and mortar
  // (49, 51) and both TNTs (52, 53)
  const flag: [kind: number, set: boolean][] = [
    [0, true],
    [1, true],
    [10, false],
    [11, false],
    [24, true],
    [25, true],
    [26, true],
    [27, true],
    [28, true],
    [29, true],
    [30, true],
    [31, true],
    [32, true],
    [33, true],
    [37, true],
    [42, false],
    [48, true],
    [49, false],
    [51, false],
    [52, false],
    [53, false]
  ]
  const keys = [19, 20, 21, 22, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 37, 38, 47, 48, 49, 0x100, 0x101]
  for (const key of keys) {
    const row = lobOf(key)
    expect(row, `skill ${key} has a row`).not.toBeNull()
    if (row === null) continue
    const read = flag.find(([kind]) => kind === row.kind)
    expect(read, `kind ${row.kind} was read`).toBeDefined()
    if (read === undefined) continue
    expect(row.handDetonate, `skill ${key}, kind ${row.kind}`).toBe(read[1])
  }
})

interface Burst {
  effect: number
  /** Frames after the shot left. */
  after: number
  y: number
  /** What a body stood at its core took. */
  core: number
}

/**
 * A PYROTECH on flat ground at zero firing `skill` through the REAL attack and
 * the REAL lobs, pressing again `presses` frames after it leaves; a body is
 * stood at the core of every burst the moment it is announced. `second` is
 * what the first of those presses answered. `toChain` sends the presses after
 * it straight to the pig's shot chain (`detonateNow`) rather than through the
 * attack, whose answer with nothing parked is the pig's own hand
 * (unit/pressNoShotParked.spec.ts).
 */
/**
 * Whether a box round of sides `a` across and `b` along went off ON the flat
 * ground at 0 here, at height `y`: where the step's lift left its box, its
 * centre (a/2)·cos φ + (b/2)·sin φ less 1 to 2 over the ground for an arrival
 * at φ (`weapons/fire/box-burst-height.md` § The lift, 0x40E875..0x40E8C2) —
 * so between a/2 − 2 and √((a/2)² + (b/2)²) − 1.
 */
const onTheGround = (y: number, a: number, b: number): boolean => {
  const over = -y
  return over >= a / 2 - 2 && over <= Math.hypot(a / 2, b / 2) - 1
}

function fireAndPress(
  skill: number,
  presses: number[] = [PRESS_AFTER],
  toChain = false,
  aim = AIM
): { second: string; bursts: Burst[] } {
  const bursts: Burst[] = []
  const body: Target = { id: 1000, x: 0, y: 0, z: 0, health: 100000, fixed: false, atRest: true, healBack: null, structure: false, metal: false, bog: false, bodiless: false, bladed: false, box: null }
  const targets: Target[] = [body]
  let leftAt: number | null = null
  let frame = 0
  const lobs: Lobs = createLobs(
    {
      pigs: () => [],
      targets,
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => 0
    },
    (event) => {
      if (event.kind === 'fired' && leftAt === null) leftAt = frame
      if (event.kind === 'blasted') {
        // Announced before it is dealt (lib/game/blast.ts `burst`): the body
        // stood at the core now is what this blast hits.
        body.x = event.at.x
        body.y = event.at.y
        body.z = event.at.z
        body.box = standInBox(event.at)
        bursts.push({ effect: event.effect, after: frame - (leftAt ?? frame), y: event.at.y, core: 0 })
      }
      if (event.kind === 'damaged' && event.at === body && bursts.length > 0) {
        bursts[bursts.length - 1].core += event.amount
      }
    }
  )
  const attack = createAttack({
    shots: { live: () => [], busy: () => false, bursting: () => false } as unknown as Bullets,
    grenades: lobs,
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
    sights: { refuse: () => {}, angle: () => aim } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  const pig = pigOf(PYROTECH)
  pig.holding = skill
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, skill), 'the press is answered').not.toBe('none')
  let second = 'not pressed'
  let settled = false
  for (; frame < 2400 && !settled; frame++) {
    if (frame === HELD_FRAMES) attack.hold(false)
    if (leftAt !== null && presses.includes(frame - leftAt)) {
      if (toChain && second !== 'not pressed') lobs.detonateNow(pig.id)
      else {
        attack.press()
        const answer = attack.begin(pig, skill)
        if (second === 'not pressed') second = answer
      }
    }
    attack.update(STEP, pig, skill)
    lobs.update(STEP)
    settled = attack.settled()
  }
  return { second, bursts }
}

test('R1: a second FIRE press bursts a 31 AIRBURST where it flies, for its 40 and five sub-shells', { tag: '@nodata' }, () => {
  const { second, bursts } = fireAndPress(AIRBURST)
  // The press is the hand-detonator's, not a fresh use of anything.
  expect(second).toBe('none')
  // exe: weapons/missiles.md, 0x494839 → 0x435B90 — row 0 (0x4C2030) +0x1D is
  // 1, so the press finishes the shell this frame (weapons/cluster.md: "a
  // second FIRE press bursts an airburst in the air")
  expect(bursts[0].effect).toBe(0x5a)
  expect(bursts[0].after).toBe(PRESS_AFTER)
  // In the air (-y is up, the ground is at 0), not on the landscape.
  expect(bursts[0].y).toBeLessThan(-100)
  // exe: weapons/cluster.md, row 0 damage 5120 = 40 points at the core
  expect(bursts[0].core).toBe(40)
  // exe: weapons/cluster.md, 0x4333DC — then its five kind-11 sub-shells, 0x4A,
  // twenty points apiece (row 11 damage 2560)
  expect(bursts.slice(1).map((one) => one.effect)).toEqual([0x4a, 0x4a, 0x4a, 0x4a, 0x4a])
  expect(bursts.slice(1).map((one) => one.core)).toEqual([20, 20, 20, 20, 20])
})

test('R1: …and a 32 SUPER AIRBURST the same, for its fifty', { tag: '@nodata' }, () => {
  const { second, bursts } = fireAndPress(SUPER)
  expect(second).toBe('none')
  // exe: weapons/cluster.md, row 1 (0x4C2058) carries the same +0x1D = 1
  // (weapons/missiles.md, 0x435B90), and its destructor draws 0x5A (0x433763)
  expect(bursts[0].effect).toBe(0x5a)
  expect(bursts[0].after).toBe(PRESS_AFTER)
  expect(bursts[0].y).toBeLessThan(-100)
  // exe: weapons/cluster.md, row 1 damage 6400 = 50 points at the core
  expect(bursts[0].core).toBe(50)
  // …and its two airburst children still go (0x433986): 0x53 on the mark.
  expect(bursts.filter((one) => one.effect === 0x53)).toHaveLength(2)
})

test('a press after a 32 SUPER AIRBURST has burst bursts both its airbursts where they fly', { tag: '@nodata' }, () => {
  const AGAIN = PRESS_AFTER + 10
  const { bursts } = fireAndPress(SUPER, [PRESS_AFTER, AGAIN])
  expect(bursts[0].effect).toBe(0x5a)
  expect(bursts[0].after).toBe(PRESS_AFTER)
  // exe: weapons/missiles.md § Which shots one press reaches — the super's arm
  // chains its two airbursts behind itself and reaches the tail with its flag
  // set (0x433995..0x4339A1), so the tail parks the FIRST on the pig
  // (0x4358CA..0x4358D9); the press goes to it, and 0x435B90 recurses into the
  // second (0x435E6F). Both rows carry +0x1D = 1 and both start in state 2.
  // So both go off at that press, in the air, each on the mark (0x53, 0x4333DC)
  const second = bursts.filter((one) => one.after === AGAIN)
  expect(second.map((one) => one.effect)).toEqual([0x53, 0x53])
  for (const one of second) expect(one.y).toBeLessThan(-100)
  // …and each lets its five sub-shells go (0x4333DC): ten 0x4A after them.
  expect(bursts.filter((one) => one.effect === 0x4a)).toHaveLength(10)
})

test('a press after a 31 AIRBURST has burst reaches none of its sub-shells', { tag: '@nodata' }, () => {
  const AGAIN = PRESS_AFTER + 10
  // The second press to the chain itself: through the attack, with nothing
  // parked, it is the pig's own and would throw again
  // (unit/pressNoShotParked.spec.ts).
  const { bursts } = fireAndPress(AIRBURST, [PRESS_AFTER, AGAIN], true)
  expect(bursts[0].after).toBe(PRESS_AFTER)
  // exe: weapons/missiles.md § Which shots one press reaches — the AIRBURST's
  // arm ends at 0x4357F4 (0x433755, 0x43375E), which clears the tail's flag, so
  // its end leaves the pig's pointer nil (0x4358BB): the second press reaches
  // no shot, and the five sub-shells (row 11, +0x1D = 0) fly on to the ground
  expect(bursts.filter((one) => one.after === AGAIN)).toHaveLength(0)
  const shells = bursts.slice(1)
  expect(shells.map((one) => one.effect)).toEqual([0x4a, 0x4a, 0x4a, 0x4a, 0x4a])
  for (const one of shells) {
    expect(one.after).toBeGreaterThan(AGAIN)
    // On the ground, where the lift left a box of 64 (box-burst-height.md).
    expect(onTheGround(one.y, 64, 64)).toBe(true)
  }
})

test('a 27 SUPER GRENADE that ends leaves the pig with no shot to press, as the exe’s ten kinds do', { tag: '@nodata' }, () => {
  // exe: weapons/missiles.md § Which shots one press reaches — the destructor's
  // switch (0x4328DE, 55 arms in the table at 0x435A6C), each arm walked to the
  // tail: ten reach 0x4357F4 only, which clears the tail's flag (0x4357F4), so
  // the shot's end leaves its owner's pointer nil (0x4358BB) instead of handing
  // it to a chain neighbour. Kind 32 (row 27, the SUPER GRENADE, id 420 =
  // 388 + 32) leaves its arm at 0x433033 into the airburst's after-loop stores,
  // both ways on to 0x4357F4 (0x433755, 0x43375E); kind 3 leaves at 0x4344EF,
  // both ways on to it (0x43485A, 0x434860 by 0x4357F1). Every other arm hands on.
  const clears = [0, 3, 5, 7, 32, 39, 41, 42, 48, 51]
  for (let kind = 0; kind <= 54; kind++) {
    expect(CLEARS_SEAT.has(kind), `kind ${kind}`).toBe(clears.includes(kind))
  }
  const row = lobOf(27)
  expect(row).not.toBeNull()
  if (row === null) return
  // exe: objects/name-table.md — 27 SUPER GRENADE is id 420, `WE_GRE2`
  expect(row.id - 388).toBe(32)
  expect(CLEARS_SEAT.has(row.kind)).toBe(true)
})

/** Bare lobs on flat ground with a scripted random stream, the press driven by
 * hand: `rolls` are handed out first, then 0.99 for ever. */
function bareLobs(rolls: number[] = []): { lobs: Lobs; blasts: number[] } {
  const blasts: number[] = []
  const queue = [...rolls]
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: 0 }) },
      random: () => queue.shift() ?? 0.99
    },
    (event) => {
      if (event.kind === 'blasted') blasts.push(event.effect)
    }
  )
  return { lobs, blasts }
}

test('a bomblet that goes off on its own moves the press to the one made before it', { tag: '@nodata' }, () => {
  // The canister's fuse roll, then the five bomblets' in the order they are made
  // (0x432080 in each one's constructor) — the four of the ring, then the vertical
  // (0x4329B0). The ring's THIRD rolls 0
  // and the rest 0.99: seven frames of fuse fewer (grenade.ts, `FUSE_JITTER`),
  // so it goes first.
  const { lobs, blasts } = bareLobs([0, 0.99, 0.99, 0, 0.99, 0.99])
  const pig = pigOf(PYROTECH)
  pig.holding = CLUSTER
  expect(lobs.throwOne(pig, AIM, 0x800)).toBe(true)
  pastArming(lobs)
  lobs.detonateNow(pig.id)
  const [vertical, ring1, ring2, ring3, ring4] = lobs.all()
  expect(lobs.all().every((one) => one.skill === BOMBLET)).toBe(true)
  for (let frame = 0; frame < 2400 && lobs.all().length === 5; frame++) lobs.update(STEP)
  expect(lobs.all()).not.toContain(ring3)
  blasts.length = 0
  lobs.detonateNow(pig.id)
  // exe: weapons/missiles.md § Which shots one press reaches — the cluster
  // makes the ring first and the vertical last (0x4329B0) and chains them in
  // that order behind the canister (0x43290E); a bomblet's end (kind 33's arm,
  // its flag set) cuts it out and parks the one BEFORE it (0x4358C3..0x4358D9).
  // So the press goes to the ring's second and runs on through the fourth and
  // the vertical (0x435E6F); the ring's first, before it, is not reached
  expect(blasts).toEqual([0x47, 0x47, 0x47])
  expect(lobs.all()).toEqual([ring1])
  for (const gone of [vertical, ring2, ring4]) expect(lobs.all()).not.toContain(gone)
})

test("a press reaches only the pressing pig's own shot", { tag: '@nodata' }, () => {
  const { lobs, blasts } = bareLobs()
  const thrower = pigOf(PYROTECH)
  const other = pigOf(PYROTECH)
  other.id = thrower.id + 1
  thrower.holding = GRENADE
  expect(lobs.throwOne(thrower, AIM, 0x800)).toBe(true)
  pastArming(lobs)
  // exe: weapons/missiles.md, 0x494829 — the press goes to the pressing pig's
  // own `[pig+0x16C]`, and nothing is parked on this one
  lobs.detonateNow(other.id)
  expect(blasts).toEqual([])
  lobs.detonateNow(thrower.id)
  expect(blasts).toEqual([0x54])
})

test('UNCHANGED: a 29 BAZOOKA rocket flies on to the ground through a second press', { tag: '@nodata' }, () => {
  const { second, bursts } = fireAndPress(BAZOOKA)
  expect(second).toBe('none')
  // exe: weapons/missiles.md, 0x435B90 — row 10 (the rocket) has +0x1D = 0, so
  // the press does nothing to it; it goes off on the landscape (0x437F2C)
  expect(bursts).toHaveLength(1)
  expect(bursts[0].after).toBeGreaterThan(PRESS_AFTER)
  expect(onTheGround(bursts[0].y, 64, 128)).toBe(true)
})

test('UNCHANGED: a 28 MORTAR shell flies on to the ground through a second press', { tag: '@nodata' }, () => {
  const { second, bursts } = fireAndPress(MORTAR, [PRESS_AFTER], false, MORTAR_AIM)
  expect(second).toBe('none')
  // exe: weapons/missiles.md, 0x435B90 — row 42 (the mortar) has +0x1D = 0; it
  // goes off where it lands (weapons/cluster.md, kind 42 a contact shell)
  expect(bursts[0].effect).toBe(0x58)
  expect(bursts[0].after).toBeGreaterThan(PRESS_AFTER)
  expect(onTheGround(bursts[0].y, 64, 128)).toBe(true)
})

test('a planted TNT lying beside a thrown grenade is not set off by the press', { tag: '@nodata' }, () => {
  const { lobs, blasts } = bareLobs()
  const pig = pigOf(PYROTECH)
  pig.holding = SKILL.TNT
  expect(lobs.plant(pig, LAID_CHARGE)).toBe(true)
  pig.holding = GRENADE
  expect(lobs.throwOne(pig, AIM, 0x800)).toBe(true)
  pastArming(lobs)
  lobs.detonateNow(pig.id)
  // exe: weapons/missiles.md, 0x435B90 — the throw parks the grenade on the pig
  // over the charge (0x494829), row 24 (the grenade) has +0x1D = 1 and nothing
  // is chained behind it: the grenade's 0x54 goes, the charge stays where it lies
  expect(blasts).toEqual([0x54])
  expect(lobs.all().map((one) => one.skill)).toEqual([SKILL.TNT])
})
