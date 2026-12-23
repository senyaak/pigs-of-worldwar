// PHASE 002 (domain) — #728: a bee's and a butterfly's frame. Pure.
//
// `objects/animals.md` § The bee and the butterfly (the disasm repo): the
// animals' update 0x438920 for species 2 and 3, 0x4390CC..0x4394B6. The exe's
// `rand()` is scripted, so each assertion says which draw it is.
// lib/game/hoverFlight.ts.

import { test, expect } from '@playwright/test'

import type { Rand } from '../src/lib/game/random'
import { KIND, makeAnimal } from '../src/lib/game/animals'
import type { Animal } from '../src/lib/game/animals'
import { stepHover } from '../src/lib/game/hoverFlight'
import type { HoverWorld } from '../src/lib/game/hoverFlight'
import { along } from '../src/lib/game/targetView'

/** `rand()` answering `draws` in turn, then `rest` for ever. */
const drawing = (draws: number[], rest = 0): Rand => {
  let at = 0
  return () => (at < draws.length ? draws[at++] : rest)
}

/** Flat ground at game y `ground`, and nothing on the world list. */
const flat = (ground: number, where: HoverWorld['where'] = () => null): HoverWorld => ({
  things: [],
  claims: new Map(),
  ground: () => ground,
  where
})

const flier = (kind: KIND, at: { x: number; y: number; z: number }, target: { x: number; y: number; z: number }): Animal => {
  const one = makeAnimal(0, kind, at, 0, () => 0)
  one.target = { ...target }
  return one
}

test('#728 R3: a bee flies 64 a frame at its target, a butterfly 32, turned along it', { tag: '@nodata' }, () => {
  const bee = flier(KIND.BEE, { x: 0, y: -1000, z: 0 }, { x: 0, y: -1000, z: 5000 })
  const butterfly = flier(KIND.BUTTFLY, { x: 0, y: -1000, z: 0 }, { x: 0, y: -1000, z: 5000 })
  // exe: objects/animals.md, 0x43934E..0x439364 — 0x40 for a bee, 0x20 for a
  // butterfly, along the bearing to the target (0x44E8E0 at 0x43931B); the
  // jitter's rand & 0x3F (0x439489) is 0.
  stepHover(bee, flat(0), drawing([], 0))
  stepHover(butterfly, flat(0), drawing([], 0))
  // The step is the exe's own table's (0x44E620, lib/game/targetView.ts), whose
  // sine at 0x3FF is a hair under 1: 63 and 31 whole.
  expect([bee.x, bee.z]).toEqual([0, along(0x40, 0x3ff).z])
  expect([butterfly.x, butterfly.z]).toEqual([0, along(0x20, 0x3ff).z])
  expect(bee.z).toBeGreaterThan(butterfly.z)
  // exe: 0x439324..0x43933F — yaw the bearing, slot +0x4C (−yaw, 0, 0).
  // Along +z that is 0x3FF (0x4BC720, `turns/hop-in-crate.py`).
  expect(bee.yaw).toBe(0x3ff)
  expect(bee.turn).toEqual({ order: 'yxz', y: 0xc01, x: 0, z: 0 })
})

test('#728 R3: a butterfly swaps BUTTFLY and BUTTFLY1 every frame; a bee keeps one', { tag: '@nodata' }, () => {
  const butterfly = flier(KIND.BUTTFLY, { x: 0, y: -1000, z: 0 }, { x: 0, y: -1000, z: 5000 })
  const bee = flier(KIND.BEE, { x: 0, y: -1000, z: 0 }, { x: 0, y: -1000, z: 5000 })
  const kinds: number[] = []
  for (let i = 0; i < 3; i++) {
    stepHover(butterfly, flat(0), drawing([]))
    stepHover(bee, flat(0), drawing([]))
    kinds.push(butterfly.kind)
  }
  // exe: 0x4390D1..0x4390E7 — 0x181 ↔ 0x4D.
  expect(kinds).toEqual([KIND.BUTTFLY1, KIND.BUTTFLY, KIND.BUTTFLY1])
  expect(bee.kind).toBe(KIND.BEE)
})

test('#728 R3: the height moves 32 a frame toward the target\'s, never under 256 over the ground, jittering', { tag: '@nodata' }, () => {
  const bee = flier(KIND.BEE, { x: 0, y: -1000, z: 0 }, { x: 0, y: -2000, z: 5000 })
  // exe: 0x4393EC..0x439413 — 32 toward the target's y when more than 32 off;
  // 0x439489..0x4394B3 — the body at the height less rand & 0x3F (Y-down: plus).
  stepHover(bee, flat(0), drawing([0x3f]))
  expect(bee.height).toBe(-1032)
  expect(bee.y).toBe(-1032 + 0x3f)
  // Within 32 of the target's y it holds.
  const near = flier(KIND.BEE, { x: 0, y: -1000, z: 0 }, { x: 0, y: -1031, z: 5000 })
  stepHover(near, flat(0), drawing([]))
  expect(near.height).toBe(-1000)
  // exe: 0x439464..0x439482 — lifted to the ground + 0x100 when under it.
  const low = flier(KIND.BEE, { x: 0, y: -100, z: 0 }, { x: 0, y: 0, z: 5000 })
  stepHover(low, flat(-50), drawing([]))
  expect(low.height).toBe(-50 - 256)
})

test('#728 R4: arrived, it wanders 512 on, drifting up or down, and does not move that frame', { tag: '@nodata' }, () => {
  const bee = flier(KIND.BEE, { x: 0, y: -1000, z: 0 }, { x: 63, y: -1000, z: -63 })
  // exe: 0x439122, 0x43915B — within 0x40 on x and z. 0x439164 — rand & 0x1F
  // not 0 (1): no choice; 0x439183 — the step's angle rand & 0xFFF, 0x400 →
  // (0, 512); 0x4391BC — the target's y by (rand & 0x3F) − 0x20: 0 → −32,
  // which in Y-down is down 32; 0x43926C — the height the body's y.
  stepHover(bee, flat(0), drawing([1, 0x400, 0, 0]))
  expect(bee.target).toEqual({ x: 63 + along(512, 0x400).x, y: -1000 + 32, z: -63 + along(512, 0x400).z })
  expect({ x: bee.x, z: bee.z }).toEqual({ x: 0, z: 0 })
})

test('#728 R4: following, it wanders 512 past the thing, 256..383 over it', { tag: '@nodata' }, () => {
  const bee = flier(KIND.BEE, { x: 0, y: -1000, z: 0 }, { x: 0, y: -1000, z: 0 })
  bee.follows = 'pig:7'
  const world = flat(0, (key) => (key === 'pig:7' ? { x: 2000, y: -100, z: 3000 } : null))
  // exe: 0x4391D3..0x439265 — the thing's x and z plus the step (angle 0 →
  // (512, 0)), its y + 0x100 + (rand & 0x7F): 0x7F.
  stepHover(bee, world, drawing([1, 0, 0x7f, 0]))
  expect(bee.target).toEqual({ x: 2512, y: -100 - 256 - 0x7f, z: 3000 })
})
