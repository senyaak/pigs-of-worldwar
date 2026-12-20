// PHASE 002 (domain) — a flame thrower's flame ends on a laid mine, its ball
// against the mine's box, and the mine stays. Pure.
//
// Read in `weapons/projectile-contacts.md` § Meeting another projectile,
// `weapons/fire/collider-by-kind.md`, `weapons/laid-charge-rest.md` and
// `movement/box-sphere.md` (the disasm repo). Every number asserted here says
// where it was read. A gun's round and a dart on the mine, the null point, are
// unit/shellShove.spec.ts's.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBullets } from '../src/lib/game/bullets'
import type { Bullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { projectileOf } from '../src/lib/game/projectile'
import { projectileCollider } from '../src/lib/game/projectileCollider'
import { fromExeY } from '../src/lib/game/terrain'
import { terrain } from './fixture'

/** 14 FLAME THROWER (kind 23) and the pillbox's 46 FLAME THROWER (kind 45). */
const FLAMES = [
  [14, 23],
  [46, 45]
] as const

// exe: weapons/fire/collider-by-kind.md — kinds 23 and 45 a sphere of 64
// (0x4322AE); a laid mine, kinds 38..41, a box of 64 (0x432226), halved by
// 0x405650 at 0x4AA990.
const BALL = 64
const HALF = 32
// exe: weapons/laid-charge-rest.md, 0x437FA5..0x438048 — seated on the ground,
// its centre half its height up and its top its whole height, in the exe's
// heights.
const MIDDLE = 32
const TOP = 64

const MINE: Point = { x: 0, y: 0, z: 0 }

/** Guns over flat ground at 0 with one mine laid on it, and nobody about. */
const rig = (): { bullets: Bullets; laid: Point[]; ends: () => Extract<BattleEvent, { kind: 'shotLanded' }>[] } => {
  const events: BattleEvent[] = []
  const laid = [MINE]
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      laid: () => laid,
      pose: { boneToWorld: () => null },
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  const ends = (): Extract<BattleEvent, { kind: 'shotLanded' }>[] =>
    events.filter((event): event is Extract<BattleEvent, { kind: 'shotLanded' }> => event.kind === 'shotLanded')
  return { bullets, laid, ends }
}

/** Whether a flame standing `across` and `along` off the mine's middle, `up`
 * over the ground in the exe's heights, ends where it is: a round is tested
 * where it is let go, before it moves. */
const endsAt = (skill: number, across: number, up: number, along: number): boolean => {
  const { bullets, ends } = rig()
  expect(bullets.release(skill, { x: across, y: -fromExeY(up), z: along }, 0, 0, undefined)).toBe(true)
  return ends().length === 1
}

test('#632 R1 the two flames are the kinds whose ball is 64', { tag: '@nodata' }, () => {
  for (const [skill, kind] of FLAMES) {
    expect(projectileOf(skill)?.kind).toBe(kind)
    // exe: weapons/fire/collider-by-kind.md § Every kind, 0x4322AE.
    expect(projectileCollider(kind)).toEqual({ sphere: BALL })
  }
})

test('#632 R1 a flame ends within its 64 of a laid mine\'s box, and not outside it', { tag: '@nodata' }, () => {
  for (const [skill] of FLAMES) {
    // exe: movement/box-sphere.md § When it hits, 0x404200 — straight out from
    // a face, nearer than the radius, strictly: 96 from the mine's middle to
    // its side and to its front, and 128 of the exe's heights over the ground.
    const side = HALF + BALL
    for (const [off, reached] of [
      [-0.1, true],
      [0.1, false]
    ] as const) {
      const at = `skill ${skill}, ${off} past the reach`
      expect(endsAt(skill, side + off, MIDDLE, 0), `${at}, beside it`).toBe(reached)
      expect(endsAt(skill, 0, MIDDLE, side + off), `${at}, before it`).toBe(reached)
      expect(endsAt(skill, 0, TOP + BALL + off, 0), `${at}, over it`).toBe(reached)
    }
  }
})

test('#632 R1 past a laid mine\'s edges a flame is met in a square, not a circle', { tag: '@nodata' }, () => {
  for (const [skill] of FLAMES) {
    // exe: movement/box-sphere.md § When it hits — the hit is
    // `plane² + (the larger of the other two outs)² < r²` for some axis.
    // Level with the box's top, plane 0 there: out to 64 past BOTH sides, a
    // corner 90.5 from the box's edge where a true ball would stop at 64.
    const square = HALF + BALL
    expect(endsAt(skill, square - 0.1, TOP, square - 0.1), `skill ${skill}`).toBe(true)
    expect(endsAt(skill, square + 0.1, TOP, square + 0.1), `skill ${skill}`).toBe(false)
    // Level with the box's middle the nearer plane is the top's, 32 off, so
    // the square is √(64² − 32²) = 55.43 past the sides.
    const middle = HALF + Math.sqrt(BALL * BALL - HALF * HALF)
    expect(endsAt(skill, middle - 0.1, MIDDLE, middle - 0.1), `skill ${skill}`).toBe(true)
    expect(endsAt(skill, middle + 0.1, MIDDLE, middle + 0.1), `skill ${skill}`).toBe(false)
  }
})

test('#632 R1 a flame flying into a laid mine ends on it, and the mine stays', { tag: '@nodata' }, () => {
  for (const [skill] of FLAMES) {
    const { bullets, laid, ends } = rig()
    // Level along +z at the height of the mine's middle, from 800 short of it.
    bullets.release(skill, { x: 0, y: -fromExeY(MIDDLE), z: -800 }, 0, 0, undefined)
    for (let frame = 0; frame < 10; frame++) bullets.update(FRAME_SECONDS)
    // exe: weapons/projectile-contacts.md § Meeting another projectile,
    // 0x438429 → 0x43845C — own kind 23 or 45 touching kinds 38..41: state 6.
    expect(ends()).toHaveLength(1)
    expect(ends()[0].hit).toBe('hard')
    expect(bullets.live()).toHaveLength(0)
    expect(Math.abs(ends()[0].at.z)).toBeLessThan(HALF + BALL)
    // exe: the mine's own handler does nothing to a flame (0x438401 →
    // 0x438462): it stays laid.
    expect(laid).toEqual([MINE])
  }
})

test('#632 R1 a flame passing just outside the reach flies on', { tag: '@nodata' }, () => {
  for (const [skill] of FLAMES) {
    const { bullets, ends } = rig()
    // exe: movement/box-sphere.md § When it hits — 64 past the mine's side.
    bullets.release(skill, { x: HALF + BALL + 0.1, y: -fromExeY(MIDDLE), z: -800 }, 0, 0, undefined)
    for (let frame = 0; frame < 10; frame++) bullets.update(FRAME_SECONDS)
    expect(ends()).toHaveLength(0)
    expect(bullets.live()).toHaveLength(1)
    // …and is past the mine by now.
    expect(bullets.live()[0].z).toBeGreaterThan(HALF + BALL)
  }
})
