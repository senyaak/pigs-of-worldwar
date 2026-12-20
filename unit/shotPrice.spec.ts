// PHASE 002 (domain) — the price of a shot, the scorer's kind 1
// (lib/game/shotPrice.ts). Pure, no Electron.
//
// The worked prices are the exe's: `ai/scorer-shot.py` prices each computer
// pig's kind-1 records on a map's opening term by term, every term at its
// address (`ai/scorer.md` § What the player sees). The terms the openings
// never show are each checked against the line of `ai/scorer.md` § Kind 1
// that adds them.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { ONE_PLAYER, recordFor } from '../src/lib/game/classRecords'
import { maxHealthFor } from '../src/lib/game/health'
import { SKILL } from '../src/lib/game/skills'
import { BIG_GUN, isLobbedShot, priceShot, rowDamage } from '../src/lib/game/shotPrice'
import type { ShotAsk } from '../src/lib/game/shotPrice'
import { PILLBOX } from '../src/lib/game/targetPick'
import { fromExeY } from '../src/lib/game/terrain'

/** A pig on the field: a GRUNT on foot at full health unless told. Heights
 * are given in the exe's own units, as the markers are. */
const pig = (over: Partial<FieldPig> & { id: number; side: number }, exeY = 0): FieldPig => {
  const rank = over.rank ?? 0
  const max = maxHealthFor(recordFor(rank, ONE_PLAYER))
  return {
    x: 0,
    z: 0,
    nation: over.side,
    rank,
    health: max,
    maxHealth: max,
    inside: null,
    hidden: false,
    poisoned: false,
    frozen: false,
    mad: false,
    feetDown: true,
    swimming: false,
    kills: 0,
    dealt: 0,
    ...over,
    // The remake counts heights down (lib/game/terrain.ts, `fromExeY`).
    y: -fromExeY(exeY)
  }
}

/** The price of `skill` from `me` at `target` on a field of the two, the
 * opening's assumptions (`ai/scorer-shot.py`: round and turn counter 0,
 * nothing just picked up, the probe's tile plain). */
const price = (
  skill: number,
  me: FieldPig,
  target: FieldPig,
  over: Partial<ShotAsk> = {}
): number =>
  priceShot({
    skill,
    me,
    inside: null,
    target,
    field: [me, target],
    round: 0,
    handovers: 0,
    players: 1,
    picked: null,
    centre: false,
    word: null,
    aside: null,
    ...over
  }).price

const ME = (over: Partial<FieldPig> = {}): FieldPig => pig({ id: 1, side: 1, ...over })
const HIM = (z: number, over: Partial<FieldPig> = {}): FieldPig => pig({ id: 2, side: 0, z, ...over })

test('R4: ESTU’s opening — the near GRUNT takes the rifle, the far two lob', { tag: '@nodata' }, () => {
  // exe: ai/scorer-shot.py, ESTU, one player — the markers of
  // ai/walk-choice.py (unit/targetPick.spec.ts's ESTU field), each computer
  // pig at its opening target, a GRUNT of 50 points.
  const field = [
    pig({ id: 1, side: 1, x: 7424, z: -8000 }, 640),
    pig({ id: 2, side: 1, x: -4864, z: -10496 }, 480),
    pig({ id: 3, side: 1, x: 6400, z: 2880 }, 632),
    pig({ id: 4, side: 0, x: 11392, z: -10944 }, 1624),
    pig({ id: 5, side: 0, x: 6912, z: -11584 }, 1044),
    pig({ id: 6, side: 0, x: 11264, z: -6208 }, 1824)
  ]
  const at = (me: number, target: number, skill: number): number => {
    const one = field.find((p) => p.id === me)!
    const him = field.find((p) => p.id === target)!
    return priceShot({
      skill,
      me: one,
      inside: null,
      target: him,
      field,
      round: 0,
      handovers: 0,
      players: 1,
      picked: null,
      centre: false,
      word: null,
      aside: null
    }).price
  }
  // rec 1 at d = 3642: the RIFLE 640 + 1000 (within 4096, 0x442D00) = 1640,
  // the GRENADE 3840 / 4 = 960.
  expect(at(1, 5, SKILL.RIFLE)).toBe(1640)
  expect(at(1, 5, SKILL.GRENADE)).toBe(960)
  // rec 2 at 11839 and rec 3 at 10376: the rifle 640, the grenade 960.
  expect(at(2, 5, SKILL.RIFLE)).toBe(640)
  expect(at(2, 5, SKILL.GRENADE)).toBe(960)
  expect(at(3, 6, SKILL.RIFLE)).toBe(640)
  expect(at(3, 6, SKILL.GRENADE)).toBe(960)
})

test('R4: BOOM, two players — the probe’s +2100, the kill, and a hero’s tier', { tag: '@nodata' }, () => {
  // exe: ai/scorer-shot.py, BOOM — its centre tile carries a mine, so the
  // probe finds (ai/scorer.md § The probe, the exe's defect). A class-0 target
  // of 60 points (7680) at 6242; the lobs 20, 21 and 30 gain 2100 (0x447940,
  // 525 × (4 − step 0)); 21 HIGH EXPLOSIVE would kill (+1500, 0x442C3F).
  const me = ME()
  const grunt = HIM(6242, { health: 60, maxHealth: 60 })
  const boom = { centre: true, players: 2 }
  expect(price(21, me, grunt, boom)).toBe(2100 + 1500 + 1920)
  expect(price(20, me, grunt, boom)).toBe(3060)
  expect(price(30, me, grunt, boom)).toBe(3060)
  expect(price(SKILL.RIFLE, me, grunt, boom)).toBe(640)
  // A hero (class 14, tier 5, 65 points) at 4672: no +2100 (0x447967..0x447973),
  // no kill, 60 × 5 = 300 (0x442C5C).
  const hero = HIM(4672, { rank: 14, health: 65, maxHealth: 65 })
  expect(price(21, me, hero, boom)).toBe(300 + 1920)
  expect(price(30, me, hero, boom)).toBe(300 + 960)
  expect(price(SKILL.RIFLE, me, hero, boom)).toBe(300 + 640)
})

test('R4: a straight gun close up — +5000 or +6000 within 1536, +1000 within 4096', { tag: '@nodata' }, () => {
  // exe: ai/scorer.md § Kind 1, 0x442CA9..0x442D06 — 6..18 but 15; within
  // 0x600 +6000 for 8, 9, 10, 13 and 14 and +5000 for the rest, and the
  // test of 0x1000 that follows it adds its +1000 as well.
  const me = ME()
  expect(price(SKILL.RIFLE, me, HIM(1536))).toBe(640 + 5000 + 1000)
  expect(price(SKILL.RIFLE, me, HIM(1537))).toBe(640 + 1000)
  expect(price(SKILL.RIFLE, me, HIM(4096))).toBe(640 + 1000)
  expect(price(SKILL.RIFLE, me, HIM(4097))).toBe(640)
  // 9 MACHINE GUN, one bullet's row: 512 / 4 = 128, and the +6000 — and the
  // acting pig, within 1536 of its target, is a friend round it: n = 0, so
  // +1000 (0x447640 skips neither, 0x442A9B..0x442AA5).
  expect(price(9, me, HIM(1000))).toBe(128 + 6000 + 1000 + 1000)
  // 15 ROCKET is no part of it: 6400 / 4, at a pig it would not kill.
  expect(price(15, me, HIM(2000, { health: 100 }))).toBe(1600)
})

test('R4: a lob at 2560 or nearer is not kept; farther, ±1000 for each pig round the target', { tag: '@nodata' }, () => {
  // exe: 0x442952..0x442958 — lobbed and d ≤ 0xA00, price 0.
  const me = ME()
  expect(price(SKILL.GRENADE, me, HIM(2560))).toBe(0)
  expect(price(SKILL.GRENADE, me, HIM(2561))).toBe(960)
  // exe: 0x447640 (ai/scorer.md § Kind 1) — within 1536 of the target, the
  // target itself not counted: +1000 for each pig not on the computer's side
  // (0x447891), −1000 for each on it (0x447803).
  const target = HIM(6000)
  const enemy = pig({ id: 3, side: 0, z: 6000 + 1000 })
  const friend = pig({ id: 4, side: 1, z: 6000 - 1000 })
  const far = pig({ id: 5, side: 0, z: 6000 + 1536 })
  const crowded = (field: FieldPig[]): number => price(SKILL.GRENADE, me, target, { field: [me, target, ...field] })
  expect(crowded([enemy])).toBe(960 + 1000)
  expect(crowded([enemy, friend])).toBe(960)
  // Below 0, so not kept (0x443F85).
  expect(crowded([friend])).toBe(-40)
  expect(crowded([far])).toBe(960)
  // …and a straight gun is not moved by them, unless its own side crowds the
  // target: n = 1 + E − F ≤ 0 is +1000 for a skill under 19 (0x442A9B..0x442AA5).
  expect(price(SKILL.RIFLE, me, target, { field: [me, target, enemy] })).toBe(640)
  expect(price(SKILL.RIFLE, me, target, { field: [me, target, friend] })).toBe(640 + 1000)
})

test('R4: a kill is +1500, and +2500 with a straight gun', { tag: '@nodata' }, () => {
  // exe: 0x442C3A..0x442C4F — the target's health at most the damage, +1500;
  // +1000 more for 6..18.
  const me = ME()
  expect(price(SKILL.RIFLE, me, HIM(6000, { health: 20 }))).toBe(640 + 1500 + 1000)
  expect(price(SKILL.RIFLE, me, HIM(6000, { health: 21 }))).toBe(640)
  expect(price(SKILL.GRENADE, me, HIM(6000, { health: 30 }))).toBe(960 + 1500)
})

test('R4: the gases are never fired at a pig inside, and earn their bonus on a pig not under them', { tag: '@nodata' }, () => {
  const me = ME()
  // exe: 0x442BC7..0x442BEE — 23..26 at a pig in a building or a vehicle: 0.
  const housed = { inside: { mount: 'building' as const, kind: PILLBOX } }
  for (const gas of [24, 25, 26]) expect(price(gas, me, HIM(6000, housed)), `skill ${gas}`).toBe(0)
  expect(price(26, me, HIM(6000, { inside: { mount: 'vehicle', kind: 0 } }))).toBe(0)
  // 26 POISON: before round 24, on a pig not poisoned, +2 × (125 − the turn
  // counter) (0x442ACF..0x442AFE) — worth more early.
  expect(price(26, me, HIM(6000))).toBe(480 + 250)
  expect(price(26, me, HIM(6000), { handovers: 25, round: 12 })).toBe(480 + 200)
  expect(price(26, me, HIM(6000), { round: 24 })).toBe(480)
  expect(price(26, me, HIM(6000, { poisoned: true }))).toBe(480)
  // 25 MADNESS: the probe finds (the map's centre, ai/scorer.md § The probe)
  // and the pig not mad, +350 (0x442B07..0x442B83).
  expect(price(25, me, HIM(6000), { centre: true })).toBe(480 + 350)
  expect(price(25, me, HIM(6000, { mad: true }), { centre: true })).toBe(480)
  expect(price(25, me, HIM(6000))).toBe(480)
  // 24 FREEZE: the stack word exactly 1 and the pig not frozen, +450
  // (0x442B8D..0x442B97) — the word a straight shot of the listing left.
  expect(price(24, me, HIM(6000), { word: 1 })).toBe(640 + 450)
  expect(price(24, me, HIM(6000, { frozen: true }), { word: 1 })).toBe(640)
  expect(price(24, me, HIM(6000), { word: 0 })).toBe(640)
  expect(price(24, me, HIM(6000))).toBe(640)
})

test('R4: the TRANQUILLISER DART’s +250 for exactly one enemy in sight', { tag: '@nodata' }, () => {
  // exe: 0x442A05..0x442A6B — the pig list's enemies not hidden; one, +250.
  const me = ME()
  const target = HIM(6000)
  expect(price(18, me, target)).toBe(640 + 250)
  // A second enemy hiding leaves the bonus on; one in sight takes it off.
  const hiding = pig({ id: 3, side: 0, z: -9000, hidden: true })
  const seen = pig({ id: 4, side: 0, z: -9000 })
  expect(price(18, me, target, { field: [me, target, hiding] })).toBe(640 + 250)
  expect(price(18, me, target, { field: [me, target, seen] })).toBe(640)
  // #439 R3: the pig a laid charge set aside is not counted either.
  // exe: ai/scorer.md § Kind 1, 0x442A3E — not `[ai+0x3C8]`, written by the
  // charge arm (0x446297).
  expect(price(18, me, target, { field: [me, target, seen], aside: seen.id })).toBe(640 + 250)
})

test('R4: the airbursts are held until round 15 in the campaign, unless just picked up', { tag: '@nodata' }, () => {
  // exe: 0x44296C..0x442994 — 31 or 32, not `[ai+0x4E4]`, round under 15,
  // `[0x5206F0]` = 1: price 0. Otherwise the damage / 2 (0x442C82..0x442C89).
  const me = ME()
  expect(price(31, me, HIM(6000))).toBe(0)
  expect(price(31, me, HIM(6000), { round: 15 })).toBe(2560)
  expect(price(32, me, HIM(6000, { health: 100 }), { players: 2 })).toBe(3200)
  // Just picked up: not held, and +500 (0x442C1A..0x442C28).
  expect(price(31, me, HIM(6000), { picked: 31 })).toBe(2560 + 500)
})

test('R4: from inside — a pig inside anything +400, and a building’s own terms', { tag: '@nodata' }, () => {
  const me = ME()
  // exe: ai/inside.md § Kind 1 — 45 in a PILLBOX: 1024 / 4 + 400 (0x442C95).
  const pillbox = { inside: { mount: 'building' as const, kind: PILLBOX } }
  expect(price(45, me, HIM(6000), pillbox)).toBe(256 + 400)
  // 46 FLAME THROWER nearer than 3584, +1000 (0x4429EE..0x4429FF).
  expect(price(46, me, HIM(3583), pillbox)).toBe(128 + 400 + 1000)
  expect(price(46, me, HIM(3584), pillbox)).toBe(128 + 400)
  // In a BIG_GUN: 39 beyond 7680 +1500, another shell nearer than 7680 +1500
  // (0x4429C0..0x4429EC).
  const bigGun = { inside: { mount: 'building' as const, kind: BIG_GUN } }
  const sturdy = { health: 100 }
  expect(price(39, me, HIM(7681, sturdy), bigGun)).toBe(1920 + 400 + 1500)
  expect(price(39, me, HIM(7680, sturdy), bigGun)).toBe(1920 + 400)
  expect(price(40, me, HIM(7679), bigGun)).toBe(800 + 400 + 1500)
  expect(price(40, me, HIM(7680), bigGun)).toBe(800 + 400)
})

test('R4: a straight shot down at 22.5° to 90° with the feet up is not offered', { tag: '@nodata' }, () => {
  // exe: 0x443FDB..0x444051 — on foot, 0x44E8E0's pitch in 0xC00..0xF00 and
  // `[pig+0x382]` clear: price 0.
  const below = HIM(1000)
  const up = ME({ feetDown: false })
  // 1000 out and 1000 down, in the exe's heights: 45° below.
  const high = (feetDown: boolean): FieldPig => pig({ id: 1, side: 1, feetDown }, 1000)
  expect(price(SKILL.RIFLE, high(false), below)).toBe(0)
  // The feet down, or level with the feet up: offered — within 1536,
  // +5000 and +1000 (0x442CE3, 0x442D00), and +1000 for the acting pig
  // itself standing within 1536 of the target (n = 0, 0x442AA5).
  const close = 640 + 5000 + 1000 + 1000
  expect(price(SKILL.RIFLE, high(true), below)).toBe(close)
  expect(price(SKILL.RIFLE, up, below)).toBe(close)
  // From below, looking up at 45°: offered whatever the feet.
  expect(price(SKILL.RIFLE, up, pig({ id: 2, side: 0, z: 1000 }, 1000))).toBe(close)
})

test('R4: the lobbed set and the rows the damage is read from', { tag: '@nodata' }, () => {
  // exe: 0x4428E4..0x44292C — 19..34, 39..44, 47..49.
  for (const skill of [19, 34, 39, 44, 47, 49]) expect(isLobbedShot(skill), `${skill}`).toBe(true)
  for (const skill of [18, 35, 38, 45, 46, 50]) expect(isLobbedShot(skill), `${skill}`).toBe(false)
  // exe: ai/scorer-shot.py --rows — damage in 128ths.
  const rows: [number, number][] = [
    [6, 2560], [7, 2560], [8, 1920], [9, 512], [10, 1024], [11, 5120], [12, 384], [13, 384],
    [14, 768], [15, 6400], [16, 9600], [17, 0], [18, 2560], [19, 3840], [20, 3840], [21, 7680],
    [22, 5120], [23, 1920], [24, 2560], [25, 1920], [26, 1920], [27, 3840], [28, 6400], [29, 5120],
    [30, 3840], [31, 5120], [32, 6400]
  ]
  for (const [skill, damage] of rows) expect(rowDamage(skill), `skill ${skill}`).toBe(damage)
})
