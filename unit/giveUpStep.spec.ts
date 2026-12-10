// PHASE 002 (domain) — the give-up's last step (lib/game/giveUpStep.ts). Pure.

import { test, expect } from '@playwright/test'

import { GIVE_UP_WAIT, giveUpSkill, giveUpStep } from '../src/lib/game/giveUpStep'
import type { GiveUpAsk } from '../src/lib/game/giveUpStep'
import { SKILL } from '../src/lib/game/skills'
import { CLASS_KIT, FAMILY_KIT } from '../src/lib/game/kits'

const ask = (over: Partial<GiveUpAsk>): GiveUpAsk => ({
  rank: 8,
  onFoot: true,
  holding: null,
  clock: 0,
  stamp: null,
  mayAct: true,
  ...over
})

test('#595 R1: classes 8..10 on foot ask for 55 HIDE; R2: every other class, and 8..10 inside, 65 SKIP TURN', { tag: '@nodata' }, () => {
  // exe: ai/late-drop.md § An empty list; ai/skill-choice.md § The chain —
  // the class `[pig+0x19C]` against 8 and 10 (0x44A0CE..0x44A0DC) and on foot,
  // `[pig+0x170]` clear (0x449FE3..0x449FE5, 0x44A0DE): 0x37020000 (0x44A0ED),
  // else 0x41020000 (0x44A10F).
  for (let rank = 0; rank <= 16; rank++) {
    const hides = rank >= 8 && rank <= 10
    expect(giveUpSkill(rank, true), `class ${rank} on foot`).toBe(hides ? SKILL.HIDE : SKILL.SKIP_TURN)
    expect(giveUpSkill(rank, false), `class ${rank} inside`).toBe(SKILL.SKIP_TURN)
  }
})

test('#595 R1: the HIDE asked for is one classes 8..10 carry, unlimited, in every player count', { tag: '@nodata' }, () => {
  // exe: skills/class-records.md — records 8, 9 and 10 and the family record
  // 20 each hold the pair 55 ∞ (docs/facts/weapons/reachable.md).
  for (const kit of [CLASS_KIT[8], CLASS_KIT[9], CLASS_KIT[10], FAMILY_KIT.get(20)]) {
    expect(kit?.some(([skill, amount]) => skill === SKILL.HIDE && amount === -1)).toBe(true)
  }
})

test('#595 R1: the clock is stamped on every step the skill is not in hand', { tag: '@nodata' }, () => {
  // exe: 0x44A0E2..0x44A0F2 — not in hand, `[ai+0x498]` takes the clock and
  // the skill is asked for again, whatever was stamped before.
  expect(giveUpStep(ask({ clock: 500 }))).toEqual({ kind: 'hold', skill: SKILL.HIDE, stamp: 500 })
  expect(giveUpStep(ask({ clock: 700, stamp: 500, holding: SKILL.SKIP_TURN }))).toEqual({ kind: 'hold', skill: SKILL.HIDE, stamp: 700 })
  expect(giveUpStep(ask({ rank: 0, clock: 700, stamp: 500, holding: SKILL.HIDE }))).toEqual({ kind: 'hold', skill: SKILL.SKIP_TURN, stamp: 700 })
})

test('#595 R1: in hand, FIRE once MORE than 100 hundredths have passed and Pig::MayAct agrees', { tag: '@nodata' }, () => {
  // exe: 0x44A11B..0x44A12C — FIRE only past 0x64 hundredths: 100 exactly still waits.
  expect(GIVE_UP_WAIT).toBe(0x64)
  const held = ask({ holding: SKILL.HIDE, stamp: 500 })
  expect(giveUpStep({ ...held, clock: 600 })).toEqual({ kind: 'wait' })
  // exe: 0x44A12E..0x44A138 — `Pig::MayAct` 0x467A10 false waits.
  expect(giveUpStep({ ...held, clock: 601, mayAct: false })).toEqual({ kind: 'wait' })
  // exe: 0x44A13A..0x44A154 — FIRE.
  expect(giveUpStep({ ...held, clock: 601 })).toEqual({ kind: 'fire' })
  // R2: the same wait for 65 SKIP TURN.
  const skip = ask({ rank: 0, holding: SKILL.SKIP_TURN, stamp: 500 })
  expect(giveUpStep({ ...skip, clock: 600 })).toEqual({ kind: 'wait' })
  expect(giveUpStep({ ...skip, clock: 601 })).toEqual({ kind: 'fire' })
})
