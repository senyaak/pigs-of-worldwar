// PHASE 002 (domain) — WHOM THE COMPUTER GOES FOR: the exe's target picker
// 0x448F70, its enemy list and the give-up's next target
// (lib/game/targetPick.ts). Pure, no Electron.
//
// Two halves. The first is the shipped maps' OPENING: the starting fields
// below are the POG markers as `ai/walk-choice.py` (§ 2 and 3 of its run)
// reads them — one player, every pig on its marker at its class's full health,
// no kills, no damage, nobody hidden — and each expected target is that
// script's `opening_target` for the pig. The second is what an opening never
// shows: kills, damage dealt, wounds, poison, the give-up.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { ONE_PLAYER, recordFor } from '../src/lib/game/classRecords'
import { Game } from '../src/lib/game/game'
import { maxHealthFor } from '../src/lib/game/health'
import { outfit } from '../src/lib/game/kits'
import { SKILL } from '../src/lib/game/skills'
import { UNLIMITED } from '../src/lib/game/inventory'
import { enemyList, giveUp, pickTarget, LIST_ROOM, NEAR_RANGE } from '../src/lib/game/targetPick'
import type { Pick } from '../src/lib/game/targetPick'
import { fromExeY } from '../src/lib/game/terrain'

/** One marker as the script prints it: its record, side (0 the player's, 1
 * the computer's), class, state (0 on foot, 4 inside), the building it is in
 * (the script's index 0..5, BIG_GUN..TENT_S) and x, y, z. */
type Marker = [number, number, number, number, number | null, number, number, number]

/** The starting field, in the pig list's order (POG order, `Map::Load`). The
 * record number is the pig's id. */
const fieldOf = (markers: Marker[]): FieldPig[] =>
  markers.map(([rec, side, rank, , building, x, y, z]) => {
    const max = maxHealthFor(recordFor(rank, ONE_PLAYER))
    return {
      id: rec,
      x,
      y: fromExeY(y),
      z,
      side,
      nation: side,
      rank,
      health: max,
      maxHealth: max,
      // The script's buildings count from 0; the remake's from 1
      // (lib/game/buildings.ts, `BUILDING_NAMES`).
      inside: building === null ? null : { mount: 'building', kind: building + 1 },
      hidden: false,
      poisoned: false,
      frozen: false,
      mad: false,
      feetDown: true,
      swimming: false,
      kills: 0,
      dealt: 0
    }
  })

/** The picker at the turn's first think for pig `rec`, its kit its class's. */
const opening = (field: FieldPig[], rec: number, players = ONE_PLAYER): Pick | null => {
  const me = field.find((pig) => pig.id === rec)
  if (me === undefined) throw new Error(`no rec ${rec} on the field`)
  return pickTarget({
    field,
    me,
    list: enemyList(field, me, null),
    carrying: outfit(recordFor(me.rank, players)),
    players,
    head: false,
    aside: null
  })
}

// exe: ai/walk-choice.py on the shipped POGs, one player — `pick-all` of each
// map's computer pigs. Each line: the computer pig, the target, the line.
const MAPS: { name: string; markers: Marker[]; picks: [number, number][] }[] = [
  {
    // 0x449007 (an enemy within 4144 → the head) and rank 0 (0x449580).
    name: 'ESTU',
    markers: [
      [1, 1, 0, 0, null, 7424, 640, -8000],
      [2, 1, 0, 0, null, -4864, 480, -10496],
      [3, 1, 0, 0, null, 6400, 632, 2880],
      [4, 0, 0, 0, null, 11392, 1624, -10944],
      [5, 0, 0, 0, null, 6912, 1044, -11584],
      [6, 0, 0, 0, null, 11264, 1824, -6208]
    ],
    picks: [[1, 5], [2, 5], [3, 6]]
  },
  {
    // 0x449135: the nearest enemy inside — a SURGEON in an M_TENT2, though a
    // spy on foot is nearer.
    name: 'GUNS',
    markers: [
      [4, 1, 1, 4, 0, -3904, 5472, -5888],
      [5, 1, 1, 4, 0, -4864, 5472, -4352],
      [16, 0, 10, 0, null, 6976, 407, 1600],
      [17, 0, 10, 0, null, 6976, 256, 5312],
      [18, 0, 0, 0, null, 7488, 265, 8896],
      [19, 0, 0, 0, null, 5376, 1381, 10944],
      [20, 0, 13, 4, 2, 10304, 2029, -6336],
      [21, 1, 8, 0, null, 2368, 4151, 9408]
    ],
    picks: [[4, 20], [5, 20], [21, 20]]
  },
  {
    // 0x449280: the enemy among the most of its own side, n = 4 — rec 2, not
    // the nearest, rec 1.
    name: 'BAY',
    markers: [
      [1, 0, 0, 0, null, -7552, 1840, 7296],
      [2, 0, 0, 0, null, -6912, 1952, 8192],
      [3, 0, 0, 0, null, -7680, 2032, 8832],
      [4, 0, 0, 0, null, -6848, 2101, 9664],
      [5, 0, 0, 0, null, -7680, 2216, 10304],
      [33, 1, 10, 0, null, 7360, 1600, -5376],
      [34, 1, 10, 0, null, -3328, 1696, -3392],
      [35, 1, 10, 0, null, -9472, 1716, -1856],
      [36, 1, 3, 0, null, -8448, 1696, -1792]
    ],
    picks: [[33, 2], [34, 2], [35, 2], [36, 2]]
  },
  {
    // 0x448FAD: in a PILLBOX → the head.
    name: 'FJORDS',
    markers: [
      [1, 1, 1, 4, 3, 1280, 912, 6912],
      [2, 1, 1, 4, 3, -10496, 2320, 5952],
      [3, 1, 1, 4, 3, 6400, 1496, 2240],
      [4, 1, 1, 4, 3, -5824, 3564, 9472],
      [5, 1, 1, 4, 3, 896, 3704, 11008],
      [6, 0, 0, 0, null, -4352, 288, -11136],
      [7, 0, 0, 0, null, -5888, 288, -11584],
      [8, 0, 0, 0, null, -2880, 288, -11648],
      [9, 0, 0, 0, null, -2816, 288, -10560],
      [10, 0, 0, 0, null, -5440, 288, -10560]
    ],
    picks: [[1, 9], [2, 10], [3, 9], [4, 10], [5, 9]]
  },
  {
    // Rank 1 in one player: the healthiest (0x44962A), every enemy equal, so
    // the tie goes by distance.
    name: 'ROAD',
    markers: [
      [10, 1, 0, 0, null, 5184, 464, 4800],
      [11, 1, 1, 0, null, -7616, 1270, -6784],
      [12, 1, 0, 0, null, -6592, 4136, 2240],
      [38, 0, 0, 0, null, 5376, 1248, 1024],
      [39, 0, 0, 0, null, 8448, 1248, 3072],
      [40, 0, 0, 0, null, 8512, 1632, 6976],
      [41, 0, 0, 0, null, 9472, 2656, -256],
      [50, 0, 0, 0, null, 11200, 2328, 3264]
    ],
    picks: [[10, 39], [11, 38], [12, 38]]
  },
  {
    // Rank 10 with nobody under 30 points: the FIRST enemy of the pig list
    // (0x449724), rec 13, whoever is nearer.
    name: 'DESVAL',
    markers: [
      [13, 0, 0, 0, null, 1088, 904, -8000],
      [14, 0, 0, 0, null, -960, 790, -8832],
      [15, 0, 0, 0, null, 3136, 1312, -8832],
      [16, 0, 0, 0, null, -3136, 600, -9920],
      [17, 0, 0, 0, null, 5504, 1393, -9792],
      [18, 1, 10, 0, null, -11968, 1854, 3200],
      [19, 1, 10, 0, null, 7936, 1536, 8448],
      [20, 1, 10, 0, null, -4224, 2248, 11520],
      [21, 1, 10, 0, null, 8512, 1769, -6976],
      [22, 1, 10, 0, null, 192, 2815, -3904]
    ],
    picks: [[18, 13], [19, 13], [20, 13], [21, 17], [22, 13]]
  },
  {
    // Rank 9, the first listed (0x449724); rank 2 in one player, the
    // healthiest (0x44962A).
    name: 'ZULUS',
    markers: [
      [41, 1, 9, 0, null, 8192, 1760, 10752],
      [42, 1, 9, 0, null, -8896, 933, 8000],
      [43, 1, 2, 0, null, 4544, 3656, -10048],
      [44, 1, 2, 0, null, -2432, 3680, -9472],
      [45, 0, 0, 0, null, -736, 1741, 3328],
      [46, 0, 0, 0, null, -2112, 612, 1792],
      [47, 0, 0, 0, null, 2880, 544, 704],
      [48, 0, 0, 0, null, 0, 570, -1280],
      [49, 0, 0, 0, null, 896, 608, 4224]
    ],
    picks: [[41, 45], [42, 45], [43, 48], [44, 48]]
  },
  {
    // Rank 5 with no SURGEON (0x449787), rank 1 (0x44962A), rank 11 and rank
    // 8, the head.
    name: 'RUMBLE',
    markers: [
      [23, 1, 5, 0, null, 8768, 947, -1088],
      [24, 1, 1, 0, null, -192, 1152, 6336],
      [25, 1, 1, 0, null, -4928, 1309, 6080],
      [26, 1, 11, 0, null, -2880, 1169, 8000],
      [27, 1, 8, 0, null, 10496, 1120, -9408],
      [28, 0, 1, 0, null, 576, 1210, -448],
      [29, 0, 1, 0, null, -5504, 1088, -1024],
      [30, 0, 1, 0, null, -7680, 1191, -640],
      [31, 0, 1, 0, null, -6336, 1099, -3136],
      [32, 0, 1, 0, null, 2368, 1260, -256]
    ],
    picks: [[23, 32], [24, 28], [25, 29], [26, 28], [27, 32]]
  },
  {
    // Rank 14 with no damage dealt anywhere: 0x449B40, the nearest.
    name: 'TESTER',
    markers: [
      [1, 0, 0, 0, null, -7424, 352, 9536],
      [2, 0, 0, 0, null, -10688, 352, 9728],
      [3, 0, 0, 0, null, -9216, 424, 7616],
      [4, 0, 0, 0, null, -8896, 352, 11648],
      [5, 0, 0, 0, null, -11200, 782, 6528],
      [6, 1, 14, 0, null, 8256, 944, -5568],
      [7, 1, 14, 0, null, 3200, 884, -7744],
      [8, 1, 14, 0, null, 5632, 928, -6208],
      [9, 1, 14, 0, null, 1408, 928, -10048]
    ],
    picks: [[6, 1], [7, 3], [8, 3], [9, 3]]
  }
]

for (const map of MAPS) {
  test(`R1: ${map.name}'s opening targets are walk-choice.py's`, { tag: '@nodata' }, () => {
    const field = fieldOf(map.markers)
    for (const [rec, target] of map.picks) {
      // exe: ai/walk-choice.md § Measured: the starting field; 0x448F70.
      expect(opening(field, rec)?.target.id, `rec ${rec}`).toBe(target)
    }
  })
}

// ——— what an opening never shows ———

/** A pig on the open field: a computer GRUNT at the origin unless told. */
const pig = (over: Partial<FieldPig> & { id: number }): FieldPig => ({
  x: 0,
  y: 0,
  z: 0,
  side: 1,
  nation: 1,
  rank: 0,
  health: 50,
  maxHealth: 50,
  inside: null,
  hidden: false,
  poisoned: false,
  frozen: false,
  mad: false,
  feetDown: true,
  swimming: false,
  kills: 0,
  dealt: 0,
  ...over
})

/** Far enough apart that stage 1 never fires, and with no kit that stage 3
 * would read: only the rank decides. */
const FAR = 2 * NEAR_RANGE

const pickFor = (field: FieldPig[], players = ONE_PLAYER): Pick | null => {
  const me = field[0]
  return pickTarget({ field, me, list: enemyList(field, me, null), carrying: [], players, head: false, aside: null })
}

test('R1: a COMMANDO goes for the most kills, else the most damage dealt, else the nearest', { tag: '@nodata' }, () => {
  const me = pig({ id: 0, rank: 4 })
  const near = pig({ id: 1, side: 0, z: FAR })
  const killer = pig({ id: 2, side: 0, z: 3 * FAR, kills: 1 })
  const hitter = pig({ id: 3, side: 0, z: 2 * FAR, dealt: 20 })
  // exe: ai/walk-choice.md, 0x449970 — the byte [pig+0x1D0], the most kills.
  expect(pickFor([me, near, killer, hitter])?.target.id).toBe(2)
  // exe: 0x4499EB → 0x449B40 — no kills anywhere: the most dealt, [pig+0x1C8].
  expect(pickFor([me, near, { ...killer, kills: 0 }, hitter])?.target.id).toBe(3)
  // …and nothing dealt by anyone: every tie goes by distance, the nearest.
  expect(pickFor([me, { ...killer, kills: 0 }, near])?.target.id).toBe(1)
})

test('R1: a hero goes for the most damage dealt, whatever its wounded friends', { tag: '@nodata' }, () => {
  // exe: 0x449A00 stores a register its loop left at 0 (0x449AD4), so
  // 0x449B40 decides (0x449AF9).
  const me = pig({ id: 0, rank: 14 })
  const friend = pig({ id: 1, z: -FAR, health: 5 })
  const near = pig({ id: 2, side: 0, z: FAR })
  const hitter = pig({ id: 3, side: 0, z: 3 * FAR, dealt: 1 })
  expect(pickFor([me, friend, near, hitter])?.target.id).toBe(3)
})

test('R1: the most-damage tie goes to the nearer only against the ties before it', { tag: '@nodata' }, () => {
  // exe: 0x449BA0..0x449BC5 — the distance kept is updated on a tie only,
  // never on a new most. A near pig with nothing dealt is seen first; the two
  // that dealt 10 are both farther than it, so the first of them stays.
  const me = pig({ id: 0, rank: 14 })
  const idle = pig({ id: 1, side: 0, z: FAR })
  const far = pig({ id: 2, side: 0, z: 4 * FAR, dealt: 10 })
  const nearer = pig({ id: 3, side: 0, z: 3 * FAR, dealt: 10 })
  expect(pickFor([me, idle, far, nearer])?.target.id).toBe(2)
})

test('R1: GUNNER, BOMBARDIER, PYROTECH: the healthiest in one player, the head in more', { tag: '@nodata' }, () => {
  const me = pig({ id: 0, rank: 2 })
  const near = pig({ id: 1, side: 0, z: FAR, health: 50 })
  const healthy = pig({ id: 2, side: 0, z: 3 * FAR, health: 120 })
  // exe: 0x4495A0 — [0x5206F0] = 1: the healthiest, [pig+0x4C] (0x44962A).
  expect(pickFor([me, near, healthy])?.target.id).toBe(2)
  // …more than one player: the head, 0x449B10(pig, −1) (0x4495B7).
  expect(pickFor([me, near, healthy], 2)?.target.id).toBe(1)
})

test('R1: SAPPER, ENGINEER, SABOTEUR: the nearest SURGEON, else the head', { tag: '@nodata' }, () => {
  const me = pig({ id: 0, rank: 6 })
  const near = pig({ id: 1, side: 0, z: FAR })
  const surgeon = pig({ id: 2, side: 0, z: 3 * FAR, rank: 13 })
  const medic = pig({ id: 3, side: 0, z: 2 * FAR, rank: 12 })
  // exe: 0x449740 — 0x449B10 with 13 first.
  expect(pickFor([me, near, surgeon, medic])?.target.id).toBe(2)
  // The pull for 13 runs the list out, so 12 and 11 find nothing: no
  // SURGEON is the head, whatever MEDIC stands there (0x449787).
  expect(pickFor([me, near, medic])?.target.id).toBe(1)
})

test('R1: SNIPER, SPY: the nearest under 30 points, else the first enemy the game lists', { tag: '@nodata' }, () => {
  const me = pig({ id: 0, rank: 9 })
  const first = pig({ id: 1, side: 0, z: 3 * FAR })
  const near = pig({ id: 2, side: 0, z: FAR })
  const weakFar = pig({ id: 3, side: 0, z: 4 * FAR, health: 29 })
  const weakNear = pig({ id: 4, side: 0, z: 2 * FAR, health: 20 })
  // exe: 0x449680 — under 0xF00, the nearest (0x4496DE..0x4496FC).
  expect(pickFor([me, first, near, weakFar, weakNear])?.target.id).toBe(4)
  // …with none: the first enemy of the pig list (0x449702..0x449724).
  expect(pickFor([me, first, near])?.target.id).toBe(1)
  // 30 points is not under 30.
  expect(pickFor([me, first, near, { ...weakFar, health: 30 }])?.target.id).toBe(1)
})

test('R1: ORDERLY, MEDIC, SURGEON: a poisoned friend, a friend at 60%, an enemy at 50%, the nearest', { tag: '@nodata' }, () => {
  const me = pig({ id: 0, rank: 12, maxHealth: 80, health: 80 })
  const enemy = pig({ id: 1, side: 0, z: FAR, maxHealth: 100, health: 100 })
  const weakEnemy = pig({ id: 2, side: 0, z: 3 * FAR, maxHealth: 100, health: 50 })
  const hurt = pig({ id: 3, z: -3 * FAR, maxHealth: 100, health: 60 })
  const sick = pig({ id: 4, z: -4 * FAR, maxHealth: 100, health: 100, poisoned: true })
  // exe: 0x4497A0 — bit 3 of [pig+0x3A4] first (0x449802).
  expect(pickFor([me, enemy, weakEnemy, hurt, sick])?.target.id).toBe(4)
  // …then a friend at 60% or less (0x44989F)…
  expect(pickFor([me, enemy, weakEnemy, hurt])?.target.id).toBe(3)
  // …then an enemy at 50% or less (0x4498F1)…
  expect(pickFor([me, enemy, weakEnemy, { ...hurt, health: 61 }])?.target.id).toBe(2)
  // …then the head (0x44994E).
  expect(pickFor([me, enemy, { ...weakEnemy, health: 51 }])?.target.id).toBe(1)
  // A friend inside a building is not a friend to this loop (0x4497EB).
  const housed = { ...hurt, inside: { mount: 'building' as const, kind: 2 } }
  expect(pickFor([me, enemy, weakEnemy, housed])?.target.id).toBe(2)
})

test('R1: a hidden pig is never the target, but stands in the crowd stage 3 counts', { tag: '@nodata' }, () => {
  // exe: [pig+0x3B2] is tested by every enemy loop (0x448FDD); 0x447640
  // skips only the enemy itself and state 8 (weapons/suicide.md).
  const me = pig({ id: 0, rank: 0 })
  const lone = pig({ id: 1, side: 0, z: FAR })
  const crowded = pig({ id: 2, side: 0, z: 3 * FAR })
  const hidden = pig({ id: 3, side: 0, z: 3 * FAR + 600, hidden: true })
  const field = [me, lone, crowded, hidden]
  const carrying = [{ skill: SKILL.GRENADE, amount: 3 }]
  const pick = pickTarget({ field, me, list: enemyList(field, me, null), carrying, players: 1, head: false, aside: null })
  expect(pick?.target.id).toBe(2)
  // Without the grenade (19), stage 3 is not run and the GRUNT takes the head.
  const bare = pickTarget({ field, me, list: enemyList(field, me, null), carrying: [{ skill: SKILL.RIFLE, amount: UNLIMITED }], players: 1, head: false, aside: null })
  expect(bare?.target.id).toBe(1)
})

test('#439 R3: the pig a laid charge set aside is no enemy to the picker or to the list built after', { tag: '@nodata' }, () => {
  // exe: ai/walk-choice.md, its head — every enemy test skips `[ai+0x3C8]`
  // (0x448FE9 in the picker, 0x44A824 in the list's build 0x44A7D0), the pig
  // the charge arm sets aside (0x446297; ai/executor-arms.md § The arms).
  const me = pig({ id: 0, rank: 2 })
  const near = pig({ id: 1, side: 0, z: FAR, health: 50 })
  const healthy = pig({ id: 2, side: 0, z: 3 * FAR, health: 120 })
  const field = [me, near, healthy]
  const asked = (aside: number | null): number | undefined =>
    pickTarget({ field, me, list: enemyList(field, me, aside), carrying: [], players: ONE_PLAYER, head: false, aside })?.target.id
  // exe: 0x4495A0 — the healthiest (0x44962A), unless it is the one set aside.
  expect(asked(null)).toBe(2)
  expect(asked(2)).toBe(1)
  // …and the list a fresh reset builds before it clears the field
  // (0x4444BA, then 0x444582) leaves it out.
  expect(enemyList(field, me, 1).entries.map((one) => one.id)).toEqual([2])
  // Asked for the head, the picker answers it whoever it is (0x449480).
  const list = enemyList(field, me, null)
  expect(pickTarget({ field, me, list, carrying: [], players: ONE_PLAYER, head: true, aside: 1 })?.target.id).toBe(1)
})

test('R1: the list holds the first fourteen enemies of the pig list, nearest first', { tag: '@nodata' }, () => {
  // exe: 0x44A7D0 stops at fourteen (0x44A7FB..0x44A858) and sorts by
  // 0x44A500 after; a fifteenth enemy, however near, is not in it.
  const me = pig({ id: 0 })
  const enemies = Array.from({ length: LIST_ROOM }, (_, at) => pig({ id: at + 1, side: 0, z: FAR + 1000 * (LIST_ROOM - at) }))
  const nearest = pig({ id: 99, side: 0, z: FAR - 1000 })
  const list = enemyList([me, ...enemies, nearest], me, null)
  expect(list.entries.map((one) => one.id)).toEqual(enemies.map((one) => one.id).reverse())
})

/** The listed places of enemies at flat distances `far`, in the order the enemy
 * list holds them — placed as the exe's run placed them, the odd places along
 * x and the even ones along z, the computer's pig at the origin. */
const listedPlaces = (far: number[]): number[] => {
  const me = pig({ id: 99 })
  const enemies = far.map((d, at) => pig({ id: at, side: 0, x: at % 2 ? d : 0, z: at % 2 ? 0 : d }))
  return enemyList([me, ...enemies], me, null).entries.map((one) => one.id)
}

test('R1 (#633): of two enemies at one distance the computer goes for the later in the pig list', { tag: '@nodata' }, () => {
  // exe: ai/qsort.md § The order of a tie, 0x4AED90..0x4AEDE8 — with only two
  // enemies, tied, the later-listed comes first (ai/enemy-sort.py).
  expect(listedPlaces([500, 500])).toEqual([1, 0])
  // exe: 0x44A500, 0x4AE390 — the distance is taken in whole units, each
  // coordinate cut toward zero, so 500.9 and 500.2 are a tie.
  expect(listedPlaces([500.2, 500.9])).toEqual([1, 0])
  expect(listedPlaces([500.9, 500.2])).toEqual([1, 0])
  // A whole unit nearer is nearer, whichever is listed first (0x44A500).
  expect(listedPlaces([500, 501])).toEqual([0, 1])
  expect(listedPlaces([501, 500])).toEqual([1, 0])

  // The picker answers the head with an enemy within 4144 (0x449007).
  const me = pig({ id: 0 })
  const field = [me, pig({ id: 1, side: 0, x: 500 }), pig({ id: 2, side: 0, x: -500 })]
  const pick = pickTarget({
    field,
    me,
    list: enemyList(field, me, null),
    carrying: [],
    players: ONE_PLAYER,
    head: false,
    aside: null
  })
  expect(pick?.target.id).toBe(2)
})

test('R1 (#633): a tie among more enemies falls where the exe\'s sort leaves it', { tag: '@nodata' }, () => {
  // exe: ai/qsort.md — each order is what 0x4AEBE0 with 0x44A500 leaves,
  // run on these distances through `exe_sort` of ai/enemy-sort.py.
  const exe: [number[], number[]][] = [
    // Up to 8 entries, the short sort alone (0x4AED90..0x4AEDE8).
    [[500, 500, 900], [1, 0, 2]],
    [[900, 500, 500], [1, 2, 0]],
    [[500, 900, 500], [2, 0, 1]],
    [[300, 500, 300, 500, 300, 300, 300, 500], [6, 2, 5, 4, 0, 3, 7, 1]],
    // More than 8, split round the middle entry first (0x4AEC98..0x4AED80).
    [[400, 400, 600, 600, 300, 500, 300, 600, 300], [4, 8, 6, 0, 1, 5, 7, 3, 2]],
    [[600, 300, 300, 300, 300, 400, 600, 400, 400, 600], [1, 2, 3, 4, 5, 7, 8, 6, 9, 0]],
    [[400, 500, 300, 400, 300, 600, 300, 600, 500, 500, 400], [6, 2, 4, 3, 0, 10, 9, 8, 1, 7, 5]],
    [[600, 600, 600, 500, 500, 600, 600, 400, 400, 600, 400, 500], [8, 7, 10, 4, 3, 11, 2, 1, 9, 0, 5, 6]],
    [[300, 500, 400, 600, 300, 400, 600, 500, 500, 600, 400, 600, 500], [0, 4, 10, 2, 5, 12, 1, 7, 8, 3, 11, 9, 6]],
    [[500, 300, 500, 400, 300, 500, 400, 500, 400, 400, 400, 600, 300, 500], [12, 1, 4, 3, 10, 6, 8, 9, 0, 2, 5, 7, 13, 11]],
    // The middle entry the nearest: the thirteen left are split again.
    [[600, 500, 600, 500, 600, 500, 600, 300, 600, 500, 600, 500, 600, 500], [7, 1, 13, 3, 5, 9, 11, 4, 2, 10, 6, 8, 12, 0]]
  ]
  for (const [far, order] of exe) expect(listedPlaces(far), `distances ${far.join(' ')}`).toEqual(order)

  // exe: ai/enemy-sort.py, "every enemy at the same distance" — the listed
  // place that comes first, for 2..14 enemies.
  const heads = [1, 1, 1, 1, 1, 1, 1, 4, 5, 5, 6, 6, 7]
  for (const [at, head] of heads.entries()) {
    expect(listedPlaces(new Array(at + 2).fill(500))[0], `${at + 2} equal`).toBe(head)
  }
})

test('R2: the give-up takes the next nearest, passing over the target given up', { tag: '@nodata' }, () => {
  const me = pig({ id: 0 })
  const a = pig({ id: 1, side: 0, z: 3 * FAR })
  const b = pig({ id: 2, side: 0, z: FAR })
  const c = pig({ id: 3, side: 0, z: 2 * FAR })
  const list = enemyList([me, a, b, c], me, null)
  // The target was c, chosen by some stage other than the head.
  // exe: 0x449FC0 sets [0x51BCD8] to the target and the cursor to 0 on its
  // first call (0x449FFC..0x44A010), then pulls 0x44A890 (0x44A01C).
  expect(giveUp(list, 3)?.id).toBe(2)
  expect(giveUp(list, 2)?.id).toBe(1)
  // c is passed over, and then the list is spent.
  expect(giveUp(list, 1)).toBeNull()
})

test('R2: with the give-up begun, the fourteenth entry is never answered', { tag: '@nodata' }, () => {
  // exe: 0x44A8EA — on the skipping path an entry read as the cursor reaches
  // fourteen is dropped.
  const me = pig({ id: 0 })
  const enemies = Array.from({ length: LIST_ROOM }, (_, at) => pig({ id: at + 1, side: 0, z: FAR + 1000 * at }))
  const list = enemyList([me, ...enemies], me, null)
  const seen: number[] = []
  let next = giveUp(list, 1)
  while (next !== null) {
    seen.push(next.id)
    next = giveUp(list, next.id)
  }
  expect(seen).toEqual(enemies.slice(1, LIST_ROOM - 1).map((one) => one.id))
})

test('the pig list runs in the map\'s marker order, not the sides\'', { tag: '@nodata' }, () => {
  // exe: objects/getting-inside.md § The marker's bit — Map::Load builds a
  // pig per marker in file order, either side's, and each constructor
  // appends at the list's tail (0x466EAD..0x466EDD).
  const fielded = new Game({
    players: [
      { name: 'Tommy', pigNames: ['Nobby', 'Ginger'] },
      { name: 'Fritz', pigNames: ['Hans'] }
    ],
    spawns: [
      { x: 0, z: 0, listed: 2 },
      { x: 500, z: 0, listed: 0 },
      { x: 5000, z: 0, listed: 1 }
    ]
  })
  const [nobby, ginger] = fielded.players[0].pigs
  const [hans] = fielded.players[1].pigs
  expect(fielded.pigList).toEqual([ginger.id, hans.id, nobby.id])
})
