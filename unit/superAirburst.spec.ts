// PHASE 002 (domain) — the SUPER AIRBURST, skill 32. Pure.
//
// Read out of the exe (weapons/cluster.md in the disasm repo, "31 AIRBURST
// and 32 SUPER"): record 0x4D7D00 has +0x10 = 0x185, so it is id 389, kind 1,
// the row after the airburst's (0x4C2058) — the airburst's row with a blast
// field of 1024 and fifty points. Its destructor (0x433763) bursts for its
// own fifty as effect 0x5A, sets the mark `[0x51BAB8]` to 2, and lets go TWO
// WHOLE AIRBURST SHELLS (id 0x184 = 388) half a turn apart off its own yaw,
// at aim 0x3E8 and charge 0x9C4, heights 40 apart, the camera on the second.
// Each of those is a 31 AIRBURST from then on: forty points and five
// twenty-point sub-shells, drawing 0x53 instead of 0x5A while the mark lasts.
//
// One blast and twelve after it: 50 + 2 × (40 + 5 × 20) = 330.

import { test, expect } from '@playwright/test'

import { createAttack } from '../src/lib/game/attack'
import { createLobs } from '../src/lib/game/lobs'
import { lobOf, shardsOf } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import { fromExeSpeed } from '../src/lib/game/ballistics'
import { weaponOf } from '../src/lib/game/weapons'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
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

const SUPER = 32
const AIRBURST = 31
const PYROTECH = 3

test('the super airburst row is the read: kind 1, fifty over 1024, on CONTACT', { tag: '@nodata' }, () => {
  const row = lobOf(SUPER)!
  // exe: weapons/cluster.md, record 0x4D7D00 +0x10 = 0x185 — id 389, kind 1
  expect(row.id).toBe(389)
  expect(row.kind).toBe(1)
  // exe: weapons/cluster.md, row 1 at 0x4C2058 — speed 500, range 1024, 2600, 6400
  expect(row.speed).toBe(500)
  expect(row.blast).toBe(1024)
  expect(row.force).toBe(2600)
  expect(row.damage).toBe(50 * DAMAGE_UNIT)
  // exe: weapons/cluster.md, 0x43200C — row+0x14 nil and a2 nil: state 2,
  // contact
  expect(row.arming).toBe(0)
  expect(row.contact).toBe(true)
  // exe: weapons/cluster.md, 0x4337AF — its own blast is 0x5A, no test of
  // the mark; 0x4337FF sets the mark to 2
  expect(row.effect).toBe(0x5a)
  expect(row.marks).toBe(2)
  // exe: weapons/cluster.md, 0x433431 — an airburst on the mark draws 0x53
  expect(lobOf(AIRBURST)!.marked).toBe(0x53)
  // exe: weapons/fire/gauge.md — record +0x14 low byte 1 (0x4D7D14), and 32
  // is in the gauge list 29–34 at 0x493796
  expect(weaponOf(SUPER).power).toBe(true)
})

test('two whole airbursts, half a turn apart off the shell, the second first', { tag: '@nodata' }, () => {
  const heading = Math.PI / 5
  const shards = shardsOf(lobOf(SUPER)!, heading)!
  // exe: weapons/cluster.md, 0x433986 — the loop runs twice
  expect(shards).toHaveLength(2)
  // exe: weapons/cluster.md, 0x4338F3 — each child is id 0x184, the airburst
  // shell itself; aim 0x3E8 (0x4338BF), charge 0x9C4 (0x43384E)
  for (const one of shards) {
    expect(one.skill).toBe(AIRBURST)
    expect(one.aim).toBe(0x3e8)
    expect(one.charge).toBe(0x9c4)
  }
  // exe: weapons/cluster.md, 0x433907..0x43394C — the camera re-seats on the
  // SECOND child, so it heads the list; 0x4338A6..0x4338B8 — its yaw is the
  // shell's own less 0x800, half a turn
  expect(Math.cos(shards[0].heading - heading)).toBeCloseTo(-1, 9)
  expect(Math.cos(shards[1].heading - heading)).toBeCloseTo(1, 9)
  // exe: weapons/cluster.md, 0x4338D1..0x4338E0 — y + 40 a child
  expect(shards.map((one) => one.rise)).toEqual([40, 0])
})

/**
 * A PYROTECH on flat ground firing the super through the REAL attack and the
 * REAL lobs. ONE body is stood at the core of every burst the moment it is
 * announced, so it is caught by every detonation there is.
 */
function fireSuper(): {
  effects: number[]
  taken: number
  children: Lobbed[]
  head: Lobbed | null
  heading: number
  settled: boolean
  after: (skill: number) => number[]
  fired: number[]
} {
  const effects: number[] = []
  const fired: number[] = []
  const body: Target = { id: 1000, x: 0, y: 0, z: 0, health: 100000, fixed: false, atRest: true, healBack: null, structure: false, metal: false, bog: false, bodiless: false, bladed: false, box: null }
  const targets: Target[] = [body]
  let taken = 0
  let children: Lobbed[] = []
  let head: Lobbed | null = null
  const lobs = createLobs(
    {
      pigs: () => [],
      targets,
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      // From the map's near end, so that all of it bursts on the map: a blast off the
      // grid's 0x4000 finds nothing (exe: movement/sweep.md, 0x4A75B0, 0x406B01).
      pose: { boneToWorld: () => ({ x: 0, y: -300, z: -12000 }) },
      random: () => 0
    },
    (event) => {
      if (event.kind === 'fired') fired.push(event.skill)
      if (event.kind === 'blasted') {
        // Announced before it is dealt (lib/game/blast.ts `burst`): the body
        // stood at the core now is what this blast hits.
        body.x = event.at.x
        body.y = event.at.y
        body.z = event.at.z
        body.box = standInBox(event.at)
        effects.push(event.effect)
        // The super's own blast: its children are born, and copied as they
        // leave, before a frame of flight moves them.
        if (effects.length === 1) {
          children = lobs.all().filter((one) => one.skill === AIRBURST).map((one) => ({ ...one }))
        }
      }
      if (event.kind === 'damaged' && event.at === body) taken += event.amount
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
    sights: { refuse: () => {}, angle: () => 0x300 } as unknown as Sights,
    anim: { playOnce: () => {} } as unknown as Anim,
    clips: [],
    bark: () => {}
  })
  const pig = pigOf(PYROTECH)
  pig.holding = SUPER
  attack.press()
  attack.hold(true)
  expect(attack.begin(pig, SUPER)).toBe('charging')
  // Held the whole way: the gauge tops out and throws by itself.
  let settled = false
  let thrown: Lobbed | null = null
  for (let i = 0; i < 2400 && !settled; i++) {
    attack.update(1 / 60, pig, SUPER)
    lobs.update(1 / 60)
    // The frame the super went off in: who the camera rides now.
    thrown ??= lobs.all()[0] ?? null
    if (effects.length === 1 && head === null && thrown !== null) head = lobs.heir(thrown)
    settled = attack.settled()
  }
  /** Then a plain throw of `skill` from the same pig, and the effects of every
   * blast it makes. */
  const after = (skill: number): number[] => {
    const from = effects.length
    pig.holding = skill
    expect(lobs.throwOne(pig, 0x300, GAUGE_FULL)).toBe(true)
    for (let i = 0; i < 2400 && lobs.live() > 0; i++) lobs.update(1 / 60)
    return effects.slice(from)
  }
  return { effects, taken, children, head, heading: pig.heading, settled, after, fired }
}

test('it bursts for fifty, then twelve more follow from it: 330 on one body', { tag: '@nodata' }, () => {
  const { effects, taken, settled } = fireSuper()
  // exe: weapons/cluster.md, 0x433763 — its own 0x5A first…
  expect(effects[0]).toBe(0x5a)
  // …then TWELVE: the two airburst shells (0x433986, each drawing 0x53 on the
  // mark, 0x433431) and their five sub-shells apiece, 0x4A (0x4333DC, 0x433249)
  const following = effects.slice(1)
  expect(following).toHaveLength(12)
  expect(following.filter((one) => one === 0x53)).toHaveLength(2)
  expect(following.filter((one) => one === 0x4a)).toHaveLength(10)
  // exe: weapons/cluster.md, rows 1, 0 and 11 — 6400, 5120 and 2560 at the
  // core: 50 + 2 × (40 + 5 × 20)
  expect(taken).toBe(330)
  // The sequence ends once the last sub-shell is down.
  expect(settled).toBe(true)
})

test('R1 the throw is heard once, as skill 32 — its two airbursts make no report', { tag: '@nodata' }, () => {
  const { fired, settled } = fireSuper()
  expect(settled).toBe(true)
  // exe: weapons/cluster.md, 32 shares 31's fire arm 0x47AF2A, L_MORT at
  // 100/95 once a throw (BARREL_SOUND[32], unit/barrelSounds.spec.ts); its two
  // airburst children are made by its destructor 0x433763 (read whole: sound
  // 12 is its one play), not by the fire arm, and the constructor 0x431F00
  // plays nothing for them (weapons/fire/throw-sounds.md)
  expect(fired).toEqual([32])
})

test('its two children leave at charge 0x9C4, half a turn apart, the camera on the second', { tag: '@nodata' }, () => {
  const { children, head, heading } = fireSuper()
  expect(children).toHaveLength(2)
  // exe: weapons/cluster.md, 0x43384E — charge 0x9C4 on a speed-500 row
  // (0x4C2030), through the constructor's `speed * charge >> 12`
  // (weapons/fire/gauge.md § 3, 0x432159): 500 * 0x9C4 >> 12 = 305 a frame
  const speed = fromExeSpeed(305)
  for (const one of children) {
    expect(Math.hypot(one.vx, one.vy, one.vz)).toBeCloseTo(speed, 6)
    // Up: -y is up, and aim 0x3E8 is a few degrees off the vertical.
    expect(one.vy).toBeLessThan(0)
  }
  // exe: weapons/cluster.md, 0x4338A6..0x4338B8 — the shell's yaw, and that
  // less half a turn: they fly OPPOSITE ways
  const [a, b] = children.map((one) => Math.atan2(one.vx, one.vz))
  expect(Math.cos(a - b)).toBeCloseTo(-1, 6)
  // exe: weapons/cluster.md, 0x433907..0x43394C — the camera rides the second
  expect(head).not.toBeNull()
  expect(head!.skill).toBe(AIRBURST)
  expect(Math.cos(head!.heading - heading)).toBeCloseTo(-1, 9)
})

test('the mark is spent by its two children: the next airburst draws its own 0x5A', { tag: '@nodata' }, () => {
  const { after } = fireSuper()
  // exe: weapons/cluster.md, 0x4333DC — the mark of 2 counted down to nil by
  // the two children, so a plain airburst after them reads 0x5A again, and its
  // five sub-shells their 0x4A
  expect(after(AIRBURST)).toEqual([0x5a, 0x4a, 0x4a, 0x4a, 0x4a, 0x4a])
})
