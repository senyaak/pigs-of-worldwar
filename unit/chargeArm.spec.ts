// PHASE 002 (domain) — the computer lays a mine or a charge: kind 0x2000's
// arm for 35..38, 0x446010 (lib/game/chargeArm.ts). Pure, no Electron.

import { test, expect } from '@playwright/test'

import { CHARGE_RADIUS, CHARGE_STEP_BACK, chargeGoal, chargeStep } from '../src/lib/game/chargeArm'
import type { ChargeAsk } from '../src/lib/game/chargeArm'
import type { MapCells } from '../src/lib/game/mapCells'
import { SKILL } from '../src/lib/game/skills'
import { TurnBit } from '../src/lib/game/stepBack'

const OPEN: MapCells = { flags: () => 0, height: () => 0 }

/** 35 MINE, 36 AP MINE and 38 SUPER TNT (lib/game/skills.ts names none of them). */
const MINE = 35
const AP_MINE = 36
const SUPER_TNT = 38

/** A pig at the origin facing +z, its goal a target 3000 up, nothing laid,
 * the walk behind it: there. */
const ask = (over: Partial<ChargeAsk> = {}): ChargeAsk => ({
  skill: SKILL.TNT,
  laid: false,
  presses: 0,
  ashore: false,
  walked: true,
  me: { x: 0, y: 0, z: 0, heading: 0 },
  goal: { x: 0, y: 0, z: 3000 },
  swimming: false,
  holding: SKILL.TNT,
  mayAct: true,
  waiting: false,
  cells: OPEN,
  coin: () => TurnBit.Left,
  ...over
})

test('#439 R1: the goal is the record’s point when it carries one, else the target', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — bit 3 of `+0x10`: the
  // packed point (0x4460A0..0x4460ED); clear, the target (0x4460EF..0x446165).
  const target = { x: 10, y: 0, z: 3000 }
  const point = { x: -500, y: 40, z: 700 }
  expect(chargeGoal(point, target)).toBe(point)
  expect(chargeGoal(null, target)).toBe(target)
})

test('#439 R1: nothing laid and the walk not behind it, it walks to the goal with radius 340', { tag: '@nodata' }, () => {
  // exe: 0x446224..0x446242 — bit 2 clear: the walk 0x444920, radius 0x154,
  // to the goal's whole x and z.
  expect(CHARGE_RADIUS).toBe(340)
  expect(chargeStep(ask({ walked: false, goal: { x: 99.7, y: 0, z: -3000.4 } }))).toEqual({
    kind: 'walk',
    to: { x: 99, z: -3000 },
    radius: 340
  })
  // …every frame until the walk answers "there", whatever else holds.
  expect(chargeStep(ask({ walked: false, presses: 1, swimming: true, holding: null })).kind).toBe('walk')
})

test('#439 R2: there, it asks for the skill, then presses FIRE with `Pig::MayAct`', { tag: '@nodata' }, () => {
  // exe: 0x446342..0x446361 — `[game+0x458]` not the skill: the request.
  expect(chargeStep(ask({ holding: null }))).toEqual({ kind: 'hold', skill: SKILL.TNT })
  expect(chargeStep(ask({ holding: SKILL.RIFLE }))).toEqual({ kind: 'hold', skill: SKILL.TNT })
  // exe: 0x446364..0x446392 — `Pig::MayAct`: FIRE, `[ai+0x45C]` + 1 and
  // bit 2 set; without it −1, nothing (0x44636E → 0x4463D5).
  expect(chargeStep(ask())).toEqual({ kind: 'press', presses: 1 })
  expect(chargeStep(ask({ mayAct: false }))).toEqual({ kind: 'stand' })
})

test('#439 R2: for 35 the step after a press waits and the ones after press again', { tag: '@nodata' }, () => {
  // exe: 0x4463A4..0x4463D0 — `[ai+0x45C]` counted and the skill 0x23: at 1
  // the count becomes 2 and 0; at 2 FIRE with bit 2 set, the count left.
  expect(chargeStep(ask({ skill: MINE, holding: MINE, presses: 1 }))).toEqual({ kind: 'count' })
  expect(chargeStep(ask({ skill: MINE, holding: MINE, presses: 2 }))).toEqual({ kind: 'press', presses: 2 })
  // Any other skill: −1 (0x4463A8 → 0x4463D5).
  for (const skill of [AP_MINE, SKILL.TNT, 38]) {
    expect(chargeStep(ask({ skill, holding: skill, presses: 1 })), `${skill}`).toEqual({ kind: 'stand' })
  }
})

test('#439 R2: in a swimming clip it makes for the shore once, and faces again out of it', { tag: '@nodata' }, () => {
  // exe: 0x4462E6..0x44630C — 0x470160 on the clip, the latch `[ai+0x500]`
  // down: `Pig::MakeForShore` and the latch up; up, 0 (0x4462F7 → 0x4463B9).
  expect(chargeStep(ask({ swimming: true }))).toEqual({ kind: 'shore' })
  expect(chargeStep(ask({ swimming: true, ashore: true }))).toEqual({ kind: 'stand' })
  // exe: 0x446317..0x44633F — out of it with the latch up: 0x448860(record,
  // 0), facing the target, before anything is asked for.
  expect(chargeStep(ask({ ashore: true, holding: null }))).toEqual({ kind: 'face' })
})

test('#439 R3: laid, within 3072 of the goal it steps back, BACK or BACK with the coin’s turn', { tag: '@nodata' }, () => {
  // exe: 0x44624B..0x44626C — 0x44E850 against 0xC00: under it the step back
  // 0x44A9E0(record, 1), which looks 768 behind (0x44AADB..0x44AC04) and
  // never tests the pig's own tile.
  expect(CHARGE_STEP_BACK).toBe(3072)
  const near = { laid: true, presses: 1, goal: { x: 0, y: 0, z: 3071 } }
  expect(chargeStep(ask(near))).toEqual({ kind: 'back', turn: null })
  const behindShut: MapCells = { flags: (_tx, tz) => (tz === 30 ? 0x80 : 0), height: () => 0 }
  expect(chargeStep(ask({ ...near, cells: behindShut, coin: () => TurnBit.Right }))).toEqual({
    kind: 'back',
    turn: TurnBit.Right
  })
  // The pig's own tile a wall: it still steps back (the argument 1).
  const ownShut: MapCells = { flags: (_tx, tz) => (tz === 32 ? 0x80 : 0), height: () => 0 }
  expect(chargeStep(ask({ ...near, cells: ownShut }))).toEqual({ kind: 'back', turn: null })
})

test('#439 R3: laid, from 3072 it stands while the wait runs, else it thinks again on the head', { tag: '@nodata' }, () => {
  // exe: 0x446275..0x4462AD — `[game+0x519]` up: 0; down: the target set
  // aside, the head, a re-think with 0x2043.
  const far = { laid: true, presses: 1, goal: { x: 0, y: 0, z: 3072 } }
  expect(chargeStep(ask({ ...far, waiting: true }))).toEqual({ kind: 'stand' })
  expect(chargeStep(ask(far))).toEqual({ kind: 'rethinkHead' })
})

test('#662 R1: laid, with the charge’s wait up, 3072 or more from the goal it stands, however far', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — not under 0xC00
  // (0x446260..0x446265), `[game+0x519]` read (0x44627B) and up: 0
  // (0x446285), no input and the plan kept; turns/kept-turn.md § `[game+0x519]`
  // — up from the planted charge's wait to the turn's end.
  for (const z of [CHARGE_STEP_BACK, CHARGE_STEP_BACK + 1, 9000, 40000]) {
    for (const skill of [MINE, AP_MINE, SKILL.TNT, SUPER_TNT]) {
      expect(chargeStep(ask({ skill, laid: true, presses: 1, waiting: true, goal: { x: 0, y: 0, z } })), `${skill} at ${z}`).toEqual({
        kind: 'stand'
      })
    }
  }
})

test('#662 R2: laid, with the charge’s wait up, nearer than 3072 it steps back as the arm gives', { tag: '@nodata' }, () => {
  // exe: ai/executor-arms.md § The arms, 0x446010 — the distance is compared
  // first (0x446260) and under 0xC00 the step back 0x44A9E0(record, 1) runs
  // (0x446267..0x44626C) without `[game+0x519]` being read: that byte is read
  // only past it (0x44627B).
  for (const z of [0, 1500, CHARGE_STEP_BACK - 1]) {
    const near = { laid: true, presses: 1, goal: { x: 0, y: 0, z } }
    expect(chargeStep(ask({ ...near, waiting: true })), `at ${z}`).toEqual({ kind: 'back', turn: null })
    expect(chargeStep(ask({ ...near, waiting: true })), `at ${z}`).toEqual(chargeStep(ask(near)))
  }
})
