// PHASE 002 (domain) — the scope's ray, 0x4A0550 with the ray test 0x407FF0, the
// object walk 0x407C30 and the cell test 0x4082C0 under it. Pure.
//
// Read in `weapons/fire/scope-zoom-limit.md` (the disasm repo, disasm#467); every
// number below is printed by its script `scope-zoom-limit.py`, which runs the exe's
// own routines through tools/xemu.py on a synthetic map and grid. The script's
// points are the exe's, y up and doubled; here a body is in the exe's space as
// lib/game/projectileBody.ts keeps it, Y-down, so its (x, y, z) is (x, −y, z), and
// the camera is game space, (x, −y/2, z).

import { test, expect } from '@playwright/test'

import { cellsOf } from '../src/lib/game/mapCells'
import type { Oriented, Vec } from '../src/lib/game/orientedBox'
import type { ProjectileBody } from '../src/lib/game/projectileBody'
import { NOTHING_HIT, gridWalk, scopeAnswer } from '../src/lib/game/scopeRay'
import type { ScopeHit, ScopeWorld } from '../src/lib/game/scopeRay'
import { terrain } from './fixture'

const f = Math.fround

/** The script's camera, (100, 300, 100), and its heading, yaw 0x100 — 22.5° off +x,
 * a heading the walk covers whole (scope-zoom-limit.py § 4). */
const EYE = { x: 100, y: -150, z: 100 }
const YAW = 0x100
const turn = (yaw: number): number => (yaw * 2 * Math.PI) / 4096

/** A point `d` along the heading at height `y` (the script's `along`), floats as
 * the script writes them. */
const along = (d: number, y: number, yaw = YAW): Vec => ({
  x: f(100 + d * Math.cos(turn(yaw))),
  y: -f(y),
  z: f(100 + d * Math.sin(turn(yaw)))
})

/** The script's `wall`: a box 1024 across, `height` tall and 64 thick standing on
 * y = 0, square to the ray, its near face `d` along it. */
function wall(d: number, yaw = YAW, height = 512): ProjectileBody {
  const c = f(Math.cos(turn(yaw)))
  const s = f(Math.sin(turn(yaw)))
  const box: Oriented = {
    centre: along(d + 32, height / 2, yaw),
    axes: [
      { x: s, y: 0, z: -c },
      { x: 0, y: -1, z: 0 },
      { x: c, y: 0, z: s }
    ],
    half: [512, height / 2, 32]
  }
  return { box }
}

/** An unturned box, the script's `box`. */
const cube = (centre: Vec, half: [number, number, number]): ProjectileBody => ({
  box: {
    centre,
    axes: [
      { x: 1, y: 0, z: 0 },
      { x: 0, y: 1, z: 0 },
      { x: 0, y: 0, z: 1 }
    ],
    half
  }
})

const FLAT = cellsOf(terrain(() => 0))
/** One line of vertices at x = 3072 raised to 600, word 300: a ridge 1024 wide at
 * its foot, square to x (the script's `ridge(3072, 600)`). */
const RIDGE_3072 = cellsOf(terrain((x) => (x === 3072 ? 300 : 0)))
const RIDGE_7168 = cellsOf(terrain((x) => (x === 7168 ? 300 : 0)))

const world = (bodies: ProjectileBody[], ground = FLAT, network = false): ScopeWorld => ({
  network,
  ground,
  bodies: () => bodies
})

const look = (bodies: ProjectileBody[], pitch = 0, yaw = YAW, ground = FLAT): number =>
  scopeAnswer(world(bodies, ground), { eye: EYE, pitch, yaw })

test.describe('R2 a body in the sight line within 8192 stops the zoom at its distance', () => {
  test('WHEN a wall stands on the ray THEN the answer is the distance to its face, whole', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 4 — 0x4A0550 answers 1999, 5999 and 8099 for a
    // wall 2000, 6000 and 8100 on, and −1 for one 8300 on, past the ray's 8192
    // (0x4A0817..0x4A0851, 0x44E850; `[0x4BD678]` = 8192.0).
    expect(look([wall(2000)])).toBe(1999)
    expect(look([wall(6000)])).toBe(5999)
    expect(look([wall(8100)])).toBe(8099)
    expect(look([wall(8300)])).toBe(NOTHING_HIT)
    // …and of two, the nearer: walls at 1500 and 4000 answer 1499 (0x407ECE..0x407EDB).
    expect(look([wall(4000), wall(1500)])).toBe(1499)
  })

  test('WHEN nothing stands on the ray THEN it answers −1', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 4 — flat ground, nothing on it, level or 22.5°
    // down at the ground ~784 on: −1 (0x408122).
    expect(look([])).toBe(NOTHING_HIT)
    expect(look([], 0xf00)).toBe(NOTHING_HIT)
  })

  test('WHEN a pig, a crate or a ball is on the ray THEN its own collider answers', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 4 — a pig's box 160 × 320 × 160 through which the
    // ray passes at 3000 answers 2912; a crate's box of 128 under the ray, nothing.
    expect(look([cube(along(3000, 160), [80, 160, 80])])).toBe(2912)
    expect(look([cube(along(3000, 64), [64, 64, 64])])).toBe(NOTHING_HIT)
    // …a sphere of 100 40 above the ray answers 2907; centred exactly on it, nothing:
    // the sphere slot's blind spot on its centre line (0x408FC0,
    // weapons/fire/blast-sight-rays.md § What each shape answers).
    expect(look([{ sphere: along(3000, 340), radius: 100 }])).toBe(2907)
    expect(look([{ sphere: along(3000, 300), radius: 100 }])).toBe(NOTHING_HIT)
    // …and a null point never (`[shape+8] & 8`, 0x408364).
    expect(look([{ point: along(3000, 300) }])).toBe(NOTHING_HIT)
  })
})

test.describe('R3 the ground alone never limits it', () => {
  test('WHEN the sight line meets only the ground THEN nothing is answered', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 4 — a ridge 600 high crossing the ray ~3216 on,
    // nothing behind it: −1 (0x408122, whatever the ground said); the wall at 6000
    // with the sights 22.5° down, the ray under it in the ground: −1.
    expect(look([], 0, YAW, RIDGE_3072)).toBe(NOTHING_HIT)
    expect(look([wall(6000)], 0xf00)).toBe(NOTHING_HIT)
  })

  test('WHEN a hill hides a body THEN the zoom stops at the hill, on the 512 line where the ray is found in it', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 4 — the ridge and a wall at 6000 behind it:
    // 3216, the distance to the line x = 3072 the walk found the ray under the ground
    // at (0x408257; the walk's fourth argument 0, 0x40BCCB → 0x40BF96).
    expect(look([wall(6000)], 0, YAW, RIDGE_3072)).toBe(3216)
    // …and a wall at 2000 with a ridge behind it: the wall, 1999.
    expect(look([wall(2000)], 0, YAW, RIDGE_7168)).toBe(1999)
  })
})

test.describe('R4 near the axes, drifting toward +x or +z, the object walk ends short', () => {
  test('WHEN the heading is 2.8° short of −x and drifts +z THEN a wall at 6000 does not limit it, one at 1500 does', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 4 — heading 0x7E0: a wall at 6000 −1, at 1500
    // 1499; heading 0x820, drifting −z, the wall at 6000 answers 5999 (the lower
    // edge after a step up, 0x407F62..0x407FA2; the end test 0x407FAA..0x407FC4).
    expect(look([wall(6000, 0x7e0)], 0, 0x7e0)).toBe(NOTHING_HIT)
    expect(look([wall(1500, 0x7e0)], 0, 0x7e0)).toBe(1499)
    expect(look([wall(6000, 0x820)], 0, 0x820)).toBe(5999)
  })

  test('WHEN 512 level headings are walked from three places THEN the same ones end short, by as much', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 3b — from (100, 0, 100) 88 of 512 headings end
    // short, the shortest at 2152 (yaw 0x7E0); from (1000, 0, 1000) 80, 3052 at 0x7E0;
    // from (−3000, 0, 500) 86, 2552 at 0xC08; every one with its minor axis running
    // positive. "Short" is the script's own measure: how far along the ray its cells
    // are all among the cells asked, in 2048 steps.
    const cellOf = (c: number): number => (Math.floor(c) + 0x4000) >> 11
    const reach = (a: Vec, b: Vec, asked: Set<number>): number => {
      for (let i = 0; i <= 2048; i++) {
        const x = a.x + ((b.x - a.x) * i) / 2048
        const z = a.z + ((b.z - a.z) * i) / 2048
        if (!asked.has(cellOf(x) * 16 + cellOf(z))) return Math.floor((8192 * i) / 2048)
      }
      return 8192
    }
    const sweep = (start: Vec): { short: number; shortest: number; at: number; positive: boolean } => {
      let short = 0
      let shortest = 8192
      let at = -1
      let positive = true
      for (let yaw = 0; yaw < 4096; yaw += 8) {
        const c = Math.cos(turn(yaw))
        const s = Math.sin(turn(yaw))
        const end = { x: f(start.x + 8192 * c), y: 0, z: f(start.z + 8192 * s) }
        const asked = new Set<number>()
        gridWalk(start, end, (col, row) => {
          asked.add(col * 16 + row)
          return null
        })
        const got = reach(start, end, asked)
        if (got >= 8192) continue
        short++
        if (got < shortest) {
          shortest = got
          at = yaw
        }
        if ((Math.abs(c) > Math.abs(s) ? s : c) <= 0) positive = false
      }
      return { short, shortest, at, positive }
    }
    expect(sweep({ x: 100, y: 0, z: 100 })).toEqual({ short: 88, shortest: 2152, at: 0x7e0, positive: true })
    expect(sweep({ x: 1000, y: 0, z: 1000 })).toEqual({ short: 80, shortest: 3052, at: 0x7e0, positive: true })
    expect(sweep({ x: -3000, y: 0, z: 500 })).toEqual({ short: 86, shortest: 2552, at: 0xc08, positive: true })
  })
})

test.describe('the object walk 0x407C30', () => {
  /** The walk from `a` to `b` with these hits, recording the cells asked. */
  const walk = (
    a: Vec,
    b: Vec,
    hits: Record<number, number> = {}
  ): { asked: [number, number][]; kept: ScopeHit | null } => {
    const asked: [number, number][] = []
    const kept = gridWalk(a, b, (col, row) => {
      asked.push([col, row])
      const t = hits[col * 16 + row]
      return t === undefined ? null : { point: { x: col, y: 0, z: row }, t }
    })
    return { asked, kept }
  }
  const box = (x0: number, x1: number, z0: number, z1: number): [number, number][] => {
    const out: [number, number][] = []
    for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) out.push([x, z])
    return out
  }
  const start = { x: 100, y: 0, z: 100 }

  test('WHEN it walks along an axis THEN it asks the 3 × 3 round each of its cells once, x then z', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 3 — along +x from cell (8, 8), nothing hit: 21
    // cells, x 7..13 by z 7..9, none twice, (7, 7), (7, 8), (7, 9), (8, 7)… first
    // (0x407E4E..0x407F2E, the byte map 0x407E9C, 0x407EBE).
    const plus = walk(start, { x: 100 + 8192, y: 0, z: 100 })
    expect(plus.asked).toEqual(box(7, 13, 7, 9))
    expect(plus.kept).toBeNull()
    // …along −x, the cells x 3..9: the end's cell 4 and one beyond.
    expect(new Set(walk(start, { x: 100 - 8192, y: 0, z: 100 }).asked.map(String))).toEqual(
      new Set(box(3, 9, 7, 9).map(String))
    )
    // …and a ray of no length, the 3 × 3 round its cell, once (0x407F3C..0x407F4A).
    expect(walk(start, start).asked).toEqual(box(7, 9, 7, 9))
  })

  test('WHEN it has kept a hit THEN it goes on until its cell is two from the one it kept it at', { tag: '@nodata' }, () => {
    // measured: scope-zoom-limit.py § 3 — hits in (10, 8) at 3000 and (11, 8) at 2500:
    // the nearer kept, the last cell asked (12, 9); hits in (9, 8) at 3000 and (13, 8)
    // at 1000: (9, 8) kept and (13, 8) never asked, the last (10, 9)
    // (0x407E10..0x407E48).
    const one = walk(start, { x: 100 + 8192, y: 0, z: 100 }, { [10 * 16 + 8]: 3000, [11 * 16 + 8]: 2500 })
    expect(one.kept).toEqual({ point: { x: 11, y: 0, z: 8 }, t: 2500 })
    expect(one.asked.at(-1)).toEqual([12, 9])
    const two = walk(start, { x: 100 + 8192, y: 0, z: 100 }, { [9 * 16 + 8]: 3000, [13 * 16 + 8]: 1000 })
    expect(two.kept).toEqual({ point: { x: 9, y: 0, z: 8 }, t: 3000 })
    expect(two.asked.at(-1)).toEqual([10, 9])
    expect(two.asked.some(([x, z]) => x === 13 && z === 8)).toBe(false)
  })
})

test('R5 WHEN the battle is played between machines THEN no ray is cast and the answer is −1', { tag: '@nodata' }, () => {
  // exe: weapons/fire/scope-zoom-limit.md § 0x4A0550 — `[0x51ABC8]` set
  // (0x4A0550..0x4A055F → 0x4A085D); measured by the script, § 2.
  expect(scopeAnswer(world([wall(2000)], FLAT, true), { eye: EYE, pitch: 0, yaw: YAW })).toBe(NOTHING_HIT)
})
