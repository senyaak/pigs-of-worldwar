// PHASE 002 (domain) — the heal by hand past its strike, kind 0x10's arm
// 0x446BF0 once `[ai+0x45C]` is set (lib/game/healArm.ts). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { BLOWS_MASK, HEALED_MASK, STEP_BACK_WITHIN, afterHeal } from '../src/lib/game/healArm'
import type { AfterHealAsk } from '../src/lib/game/healArm'
import { TurnBit } from '../src/lib/game/stepBack'
import { fromExeY } from '../src/lib/game/terrain'

const OPEN = { flags: (): number => 0, height: (): number => 0 }

const ask = (over: Partial<AfterHealAsk> = {}): AfterHealAsk => ({
  mayAct: true,
  me: { x: 0, y: 0, z: 0, heading: 0 },
  friend: { x: 0, y: 0, z: 200 },
  cells: OPEN,
  coin: () => TurnBit.Left,
  ...over
})

test('#505 R2: under 0x600 of the friend it steps back, from 0x600 it thinks again', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446BF0 — `cmp ax, 0x600; jae`
  // on 0x4A8800 (0x446C22..0x446C2B): the step back under it (0x446C32), the
  // head and a re-think with 0x2053 from it (0x446C3C..0x446C54).
  expect(STEP_BACK_WITHIN).toBe(0x600)
  expect(HEALED_MASK).toBe(0x2053)
  expect(afterHeal(ask({ friend: { x: 0, y: 0, z: 0x600 - 1 } }))).toEqual({ kind: 'back', turn: null })
  expect(afterHeal(ask({ friend: { x: 0, y: 0, z: 0x600 } }))).toEqual({ kind: 'rethinkHead' })
})

test('#505 R2: the distance is the 3-D one, the height in the exe’s own units', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md (its head) — distances are 0x4A8800's, the 3-D
  // distance masked to 16 bits: 1400 flat and 700 up is 1565, past 0x600.
  expect(afterHeal(ask({ friend: { x: 0, y: fromExeY(700), z: 1400 } }))).toEqual({ kind: 'rethinkHead' })
  expect(afterHeal(ask({ friend: { x: 0, y: 0, z: 1400 } }))).toEqual({ kind: 'back', turn: null })
})

test('#505 R2: no Pig::MayAct, nothing; its own tile shut, the blows re-think', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446BF0 — no `Pig::MayAct`, 0
  // (0x446C08..0x446C18), near or far; the step back 0x44A9E0(record, 0) on a
  // wall of its own re-thinks with 2 (0x44A9F5..0x44AACC).
  expect(afterHeal(ask({ mayAct: false }))).toEqual({ kind: 'stand' })
  expect(afterHeal(ask({ mayAct: false, friend: { x: 0, y: 0, z: 5000 } }))).toEqual({ kind: 'stand' })
  expect(BLOWS_MASK).toBe(2)
  expect(afterHeal(ask({ cells: { flags: () => 0x80, height: () => 0 } }))).toEqual({ kind: 'rethinkBlows' })
})
