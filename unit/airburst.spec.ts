// PHASE 002 (domain) — the AIRBURST, skill 31, the PYROTECH's. Pure.
//
// Read out of the exe (weapons/cluster.md in the disasm repo, "31 AIRBURST
// and 32 SUPER"): record +0x10 is 388, so it is kind 0, the first row of the
// table at 0x4C2030 — speed 500, a blast field of 1536, force 2600, forty
// points. Arming 0 with a2 0 is state 2, so it is a CONTACT shell, and the
// fuse of 125 in its row has no reader (0x43200C). Its destructor (0x4333DC)
// draws effect 0x5A and throws FIVE sub-shells: four at 0x3B6 a quarter turn
// apart off the shell's own yaw, then one dead vertical, heights 200 apart,
// every one the mortar's id 399, kind 11 — twenty points over 1024, bursting
// as effect 0x4A.
//
// And unlike the mortar its record's +0x14 is 1: the press fills a gauge and
// the release (or the top) throws it.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { createLobs } from '../src/lib/game/lobs'
import { SUB_SHELL, lobOf, shardsOf } from '../src/lib/game/grenade'
import { AIM_UNITS } from '../src/lib/game/aim'
import { weaponOf } from '../src/lib/game/weapons'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Bullets } from '../src/lib/game/bullets'
import type { Strikes } from '../src/lib/game/strikes'
import type { Heals } from '../src/lib/game/healing'
import type { Sights } from '../src/lib/game/sights'
import type { Anim } from '../src/lib/game/anim'
import type { Target } from '../src/lib/game/targets'
import type { BattleEvent } from '../src/lib/game/events'
import { toExeY } from '../src/lib/game/terrain'
import { terrain } from './fixture'
import { pigOf } from './weapons/kit'
import { standInBox } from './standInBox'

const AIRBURST = 31
const PYROTECH = 3
/** How far inside the rim the rim dummy stands: far over a float's rounding
 * at map scale, far under what moves its quarter of the core off the unit. */
const RIM_INSIDE = 1e-6

test('the airburst row is the read: kind 0, forty over 1536, on CONTACT', { tag: '@nodata' }, () => {
  const row = lobOf(AIRBURST)!
  // exe: weapons/cluster.md, record 0x4D7300 + 31·80, +0x10 = 0x184 — id 388, kind 0
  expect(row.id).toBe(388)
  expect(row.kind).toBe(0)
  // exe: weapons/cluster.md, row 0 at 0x4C2030 — speed 500, range 1536, 2600, 5120
  expect(row.speed).toBe(500)
  expect(row.blast).toBe(1536)
  expect(row.force).toBe(2600)
  expect(row.damage).toBe(40 * DAMAGE_UNIT)
  // exe: weapons/cluster.md, 0x43200C — row+0x14 nil and a2 nil start it in
  // state 2, the contact class; the fuse of 125 has no reader
  expect(row.arming).toBe(0)
  expect(row.contact).toBe(true)
  // exe: weapons/cluster.md, 0x4333DC — `[0x51BAB8]` nil draws effect 0x5A
  expect(row.effect).toBe(0x5a)
})

test('IT HAS THE GAUGE — record +0x14 is 1, where the mortar has none', { tag: '@nodata' }, () => {
  // exe: weapons/fire/gauge.md, 0x4D7300 + 31·80 + 0x14 — 31 is in the gauge
  // list (29–34) and 28 is not
  expect(weaponOf(AIRBURST).power).toBe(true)
  expect(weaponOf(28).power).toBe(false)
})

test('five sub-shells: the vertical one first, then four a quarter turn apart off the shell', { tag: '@nodata' }, () => {
  const row = lobOf(AIRBURST)!
  const heading = Math.PI / 3
  const shards = shardsOf(row, heading)!
  expect(shards).toHaveLength(5)
  // exe: weapons/cluster.md, 0x4335D4 and 0x4336B9 — every child is id 0x18F
  expect(shards.every((one) => one.skill === SUB_SHELL)).toBe(true)
  // exe: weapons/cluster.md, 0x433646/0x43364B — the fifth, the camera's
  // (0x433709), is yaw 0 at aim 0x400, born 4 × 200 above the burst, at
  // full charge 0xFFF (0x43363D)
  expect(shards[0]).toEqual({ skill: SUB_SHELL, heading: 0, aim: 0x400, rise: 800, charge: 0xfff })
  // exe: weapons/cluster.md, 0x433531 — the ring at full charge too
  expect(shards.slice(1).every((one) => one.charge === 0xfff)).toBe(true)
  // exe: weapons/cluster.md, 0x43359D — the ring at aim 0x3B6
  expect(shards.slice(1).every((one) => one.aim === 0x3b6)).toBe(true)
  // exe: weapons/cluster.md, 0x43356F + 0x433589 — the yaw is the shell's own
  // `[proj+0x94]` plus 0x400 a child
  const quarter = (0x400 / AIM_UNITS) * 2 * Math.PI
  const offsets = shards.slice(1).map((one) => one.heading - heading)
  ;[0, quarter, 2 * quarter, 3 * quarter].forEach((want, i) => expect(offsets[i]).toBeCloseTo(want, 9))
  // exe: weapons/cluster.md, 0x4335AF..0x4335C1 — y + 200 per child
  expect(shards.slice(1).map((one) => one.rise)).toEqual([0, 200, 400, 600])
})

/**
 * A PYROTECH on flat ground firing its airburst through the REAL attack and
 * the REAL lobs, with a dummy stood at every burst the moment it goes off:
 * one at its core, one at the very rim of its reach, one just past it.
 */
function fireOne(aim: number): {
  blasts: { effect: number; at: { x: number; y: number; z: number }; core: number; rim: number; past: number }[]
  gaugeBefore: number | null
  gaugeAtPress: number | null
  settled: boolean
  fired: number[]
} {
  const events: BattleEvent[] = []
  const targets: Target[] = []
  const blasts: ReturnType<typeof fireOne>['blasts'] = []
  let named = 1000
  const dummy = (x: number, y: number, z: number): Target => ({
    id: named++,
    x,
    y,
    z,
    health: 100000,
    fixed: false,
    atRest: true,
    healBack: null,
    structure: false,
    metal: false,
    bog: false,
    bodiless: false,
    bladed: false,
    box: standInBox({ x, y, z })
  })
  let stood: { core: Target; rim: Target; past: Target } | null = null
  const lobs = createLobs(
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
      events.push(event)
      if (event.kind === 'blasted') {
        // The blast is announced before it is dealt (lib/game/blast.ts
        // `burst`), so the dummies stood here now are what it hits.
        const row = lobOf(event.effect === 0x5a ? AIRBURST : SUB_SHELL)!
        // exe: movement/box-sphere.md § When it hits, 0x404200 — straight out from
        // a face the box is caught nearer than the radius past it: the row's, and 80.
        const rim = row.blast + 80
        const { x, y, z } = event.at
        // The rim dummy stands a hair INSIDE the rim: where a burst goes off
        // off the axis (a child at x 1457), `x + rim` rounds to a point
        // 2·10⁻¹³ past it, and the rim itself is nothing (lib/game/blastCatch.ts).
        stood = { core: dummy(x, y, z), rim: dummy(x + rim - RIM_INSIDE, y, z), past: dummy(x + rim + 8, y, z) }
        targets.length = 0
        targets.push(stood.core, stood.rim, stood.past)
        blasts.push({ effect: event.effect, at: event.at, core: 0, rim: 0, past: 0 })
      }
      if (event.kind === 'damaged' && stood && blasts.length > 0) {
        const last = blasts[blasts.length - 1]
        if (event.at === stood.core) last.core = event.amount
        if (event.at === stood.rim) last.rim = event.amount
        if (event.at === stood.past) last.past = event.amount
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
  pig.holding = AIRBURST
  const gaugeBefore = attack.gauge(AIRBURST)
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, AIRBURST)).toBe('charging')
  const gaugeAtPress = attack.gauge(AIRBURST)
  expect(attack.charging()).toBe(true)
  // Held down the whole way: the gauge tops out and throws by itself, so
  // the press cannot hang on a gauge that never fills.
  let settled = false
  for (let i = 0; i < 1200 && !settled; i++) {
    attack.update(1 / 60, pig, AIRBURST)
    lobs.update(1 / 60)
    settled = attack.settled()
  }
  const fired = events.flatMap((event) => (event.kind === 'fired' ? [event.skill] : []))
  return { blasts, gaugeBefore, gaugeAtPress, settled, fired }
}

test('fired through the real attack, it bursts on CONTACT for 40 and its five children for 20 each', { tag: '@nodata' }, () => {
  // Steep, so that it all comes down on the map: a blast off the grid's 0x4000
  // finds nothing at all (exe: movement/sweep.md, 0x4A75B0, 0x406B01).
  const { blasts, gaugeBefore, gaugeAtPress, settled } = fireOne(0x380)
  // The gauge is shown empty in the hand and fills from the press on.
  expect(gaugeBefore).toBe(0)
  expect(gaugeAtPress).toBe(0)
  // exe: weapons/cluster.md, 0x4333DC — the shell's own 0x5A, then five 0x4A
  // cracks of the kind-11 sub-shell (0x433249)
  expect(blasts.map((one) => one.effect)).toEqual([0x5a, 0x4a, 0x4a, 0x4a, 0x4a, 0x4a])
  // exe: weapons/cluster.md, 0x437F2C — state 2 turns to 6 on the landscape:
  // it went off on the ground (y 0 here), not in the air — where the step's
  // lift left its box of 64 × 256 × 64 (weapons/fire/box-burst-height.md): its
  // centre (a/2)·cos φ + (b/2)·sin φ less 1 to 2 over the ground, 30 to 130.9
  // in the exe's units whatever its angle φ
  const over = toExeY(-blasts[0].at.y)
  expect(over).toBeGreaterThanOrEqual(30)
  expect(over).toBeLessThanOrEqual(Math.hypot(32, 128) - 1)
  // exe: weapons/cluster.md, row 0 damage 5120 = 40, row 11 damage 2560 = 20
  expect(blasts.map((one) => one.core)).toEqual([40, 20, 20, 20, 20, 20])
  // exe: weapons/fire/blast-range-and-rim.md, 0x48CC4F, 0x477C4A — a hair inside the
  // edge, over the row's own divisor, the points cut: 12.91 for the shell
  // (1536, so 1219), 7.44 for a child (1024, so 707)…
  expect(blasts.map((one) => one.rim)).toEqual([12, 7, 7, 7, 7, 7])
  // …and nothing past it
  expect(blasts.map((one) => one.past)).toEqual([0, 0, 0, 0, 0, 0])
  // The sequence ends once the last child is down.
  expect(settled).toBe(true)
})

test('R1 the throw is heard once, as skill 31 — the sub-shells make no report', { tag: '@nodata' }, () => {
  const { fired } = fireOne(0x300)
  // exe: weapons/cluster.md, the fire arm 0x47AF2A plays L_MORT at 100/95 once
  // a throw (BARREL_SOUND[31], unit/barrelSounds.spec.ts); the five sub-shells
  // are made by the destructor 0x4333DC, not by a fire arm, and the
  // constructor 0x431F00 plays nothing for them (weapons/fire/throw-sounds.md)
  expect(fired).toEqual([31])
})

