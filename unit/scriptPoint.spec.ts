// The re-think of the shot whose walk took the map script's point: which
// mask 0x44A2C0 picks (issue #681, R2). Pure, no Electron. Every number is
// the exe's, read in `ai/scorer-arms.md` § The byte `[ai+0x4F8]` and cited
// beside it; the brain's specs are in unit/grunt.spec.ts.

import { test, expect } from '@playwright/test'

import type { FieldPig, MountFact } from '../src/lib/game/ai'
import { GIVE_UP_MASK, Kind } from '../src/lib/game/lister'
import { BUILDING_NEAR, TARGET_SCRIPT_MASK, buildingNear, shotRethinkMask } from '../src/lib/game/scriptPoint'

const ME: FieldPig = {
  id: 0,
  x: 0,
  y: 0,
  z: 0,
  side: 0,
  nation: 0,
  rank: 0,
  health: 50,
  maxHealth: 180,
  inside: null,
  hidden: false,
  poisoned: false,
  frozen: false,
  mad: false,
  feetDown: true,
  swimming: false,
  kills: 0,
  dealt: 0
}

const mount = (over: Partial<MountFact>): MountFact => ({
  id: 50,
  mount: 'building',
  kind: 5,
  x: 0,
  y: 0,
  z: 0,
  radius: 300,
  health: 100 * 128,
  magazine: [],
  room: 2,
  aboard: 0,
  holder: null,
  ...over
})

test('#681 R2: a building at 1536 or nearer is near, one at 1537 is not', { tag: '@nodata' }, () => {
  // exe: 0x44A2D4..0x44A2E3 — 0x4A8800(pig, building) & 0xFFFF against
  // 0x600, `jle`.
  expect(BUILDING_NEAR).toBe(0x600)
  expect(buildingNear(ME, [mount({ z: 1536 })])).toBe(true)
  expect(buildingNear(ME, [mount({ z: 1537 })])).toBe(false)
  // exe: 0x44A2C1..0x44A2EA — every building of `[0x51BC00]` in turn, the
  // first near one answers; whoever holds it and however full.
  expect(buildingNear(ME, [mount({ x: 5000 }), mount({ id: 51, x: -1000, aboard: 2, holder: 1 })])).toBe(true)
  // A vehicle is not on the buildings' list (`[0x537F70]` is the vehicles').
  expect(buildingNear(ME, [mount({ mount: 'vehicle', kind: 3, x: 100 })])).toBe(false)
  expect(buildingNear(ME, [])).toBe(false)
})

test('#681 R2, R3: the masks of the two re-thinks', { tag: '@nodata' }, () => {
  // exe: 0x445BAF..0x445BD6 — near: 0x80; otherwise 0x2043.
  expect(shotRethinkMask(ME, [mount({ x: 1000 })])).toBe(Kind.IntoBuilding)
  expect(shotRethinkMask(ME, [mount({ x: 2000 })])).toBe(GIVE_UP_MASK)
  expect(GIVE_UP_MASK).toBe(0x2043)
  // exe: 0x4448EF — kind 0x10000's, 0x80 whatever stands near.
  expect(TARGET_SCRIPT_MASK).toBe(0x80)
})
