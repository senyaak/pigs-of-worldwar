// PHASE 002 (domain) — the joystick DOWN THE SIGHTS (#430): the rifle and
// barrel cams' arm, the stick's half of it. Pure, no Electron:
// `lib/game/scopeStick.ts`, and through the sights (`lib/game/sights.ts`) and
// the control set (`lib/game/controls.ts`).
//
// Every number is the exe's, read in `frontend/analog-input.md` § The readers,
// axis by axis and § The rifle and barrel cams' size (the disasm repo), and
// re-read in the arm 0x495B29..0x496209 itself; cited beside each assertion.
// The aim and the turn are 4096ths of a turn a pass, the exe's unit.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_PAIRS, readControls } from '../src/lib/game/controls'
import type { Held } from '../src/lib/game/controls'
import { scopeStick } from '../src/lib/game/scopeStick'
import type { ScopeRamps } from '../src/lib/game/scopeStick'
import { total } from '../src/lib/game/scopeKeys'
import { createSights } from '../src/lib/game/sights'
import type { SightsFrame } from '../src/lib/game/sights'
import { NOTHING_HIT } from '../src/lib/game/scopeRay'
import { SKILL } from '../src/lib/game/skills'
import { STILL_STICK } from '../src/lib/game/stick'
import type { StickBytes } from '../src/lib/game/stick'

/** The stick's bytes, X and Y; bytes 2 and 3 are always 0 on the PC
 * (0x45D9F0..0x45DA02). */
const at = (x: number, y: number): StickBytes => [x, y, 0, 0]

/** Pass after pass of the same push from rest: the aim and turn each pass
 * hands on. */
const held = (bytes: StickBytes, passes: number, zoom: number | null = null): { aim: number; turn: number }[] => {
  const ramps: ScopeRamps = { aim: 0, turn: 0 }
  const out: { aim: number; turn: number }[] = []
  let last = STILL_STICK
  for (let pass = 0; pass < passes; pass++) {
    out.push(scopeStick(ramps, bytes, last, zoom))
    last = bytes
  }
  return out
}

test.describe('R1 the rifle and barrel cams: this pass picks the side, last pass the size', () => {
  test('WHEN pushed less than half-way THEN the view creeps one or two steps a pass', { tag: '@nodata' }, () => {
    // exe: 0x495E9F..0x495EAB, 0x496118..0x496124 — last pass's half up to 0x20
    // sets the accumulator to it over 16, toward zero (`and edx, 0xf; sar 4`).
    // Right: X 32 halves to 16, 16 / 16 = 1; X 64 halves to 32 (0x20, still
    // "up to"), 2; X 31 halves to 15, 0 — the stick's smallest byte is 8
    // (0x45D9C3..0x45D9F5), so the first eighth past the dead centre moves
    // nothing at all.
    expect(held(at(32, 0), 6).slice(1).map((step) => step.turn)).toEqual([1, 1, 1, 1, 1])
    expect(held(at(64, 0), 6).slice(1).map((step) => step.turn)).toEqual([2, 2, 2, 2, 2])
    expect(held(at(31, 0), 6).slice(1).map((step) => step.turn)).toEqual([0, 0, 0, 0, 0])
    // …and the aim the same, by Y halved and negated (0x4956AF, 0x495F59):
    // back on the stick (Y +62) is −31 on the side, −31 / 16 is −1 toward
    // zero, negated, and the aim goes up 1.
    expect(held(at(0, 62), 4).slice(1).map((step) => step.aim)).toEqual([1, 1, 1])
  })

  test('the exe’s own line at 0x20: on the plus side 32 creeps, on the minus side it ramps', { tag: '@nodata' }, () => {
    // exe: 0x496113 `cmp ax, di; jg` ramps a plus half only PAST 0x20, while
    // 0x496030 `cmp ax, 0xffe0; jle` ramps a minus half AT −0x20 already (the
    // aim's 0x495E9A and 0x495F59 the same). So a push of 64 right creeps 2
    // a pass and 64 left speeds up.
    expect(held(at(64, 0), 5).map((step) => step.turn)).toEqual([0, 2, 2, 2, 2])
    expect(held(at(-64, 0), 5).map((step) => step.turn)).toEqual([0, -1, -2, -3, -4])
  })

  test('WHEN pushed past half-way THEN it speeds up by one a pass to 16, as a held key does', { tag: '@nodata' }, () => {
    // exe: 0x495EB3..0x495EC6, 0x49612C..0x49613F — past 0x20 the accumulator
    // goes up by 1 a pass, held at `ebp` = 0x10 (0x495B32): the keys' own
    // ramp in this arm (0x495B5A, 0x495DB8).
    const turns = held(at(127, 0), 20).map((step) => step.turn)
    expect(turns).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 16, 16, 16])
    // …left the same, the other way (0x49604C..0x49605F, 0x496075..0x496089).
    expect(held(at(-127, 0), 4).map((step) => step.turn)).toEqual([0, -1, -2, -3])
  })

  test('WHEN a push starts THEN its first pass moves nothing — save under the zoom, whose floor is 1', { tag: '@nodata' }, () => {
    // exe: last pass's byte is 0, so its half is 0 and the accumulator 0
    // (0x495E9F..0x495EAB): `ChangeAimAngle(0)` and slot +0x20 with 0.
    expect(held(at(127, -127), 1)).toEqual([{ aim: 0, turn: 0 }])
    // exe: 0x495EF3..0x495F2B, 0x49609A..0x4960CB — for 11 and 64 the step
    // scaled by the zoom is held to at least 1, the 0 accumulator included.
    expect(held(at(127, -127), 1, 0)).toEqual([{ aim: -1, turn: 1 }])
  })

  test('forward points the weapon down and right turns right, as the walk keys do in this arm', { tag: '@nodata' }, () => {
    // exe: 0x495EDC..0x495EEE — a side above 0 (Y below 0, forward) hands
    // `ChangeAimAngle` minus the accumulator, as FORWARD does (0x495B83..
    // 0x495B95); ANGLE UP's bit 0x800 is the plus (`weapons/notes.md`,
    // 0x492D20). X above 0 hands slot +0x20 the plus (0x49615E..0x496167), as
    // RIGHT does (0x495DE1..0x495E56).
    const forwardRight = held(at(127, -127), 3)[2]
    expect(forwardRight.aim).toBe(-2)
    expect(forwardRight.turn).toBe(2)
    const backLeft = held(at(-127, 127), 3)[2]
    expect(backLeft.aim).toBe(2)
    expect(backLeft.turn).toBe(-2)
  })

  test('the zoom scales the step by what is left of it, toward zero, never under 1', { tag: '@nodata' }, () => {
    // exe: 0x496178..0x4961F9 — `(0x1000 − zoom) × [game+0x304]`, `and edx,
    // 0xfff; sar 0xc`; under 1 it is 1. Half zoomed, a ramp of 16 is 8 and a
    // ramp of 1 is 0.5, so 1; past 0x1000 the product goes negative: 1.
    const half = held(at(127, 0), 18, 0x800).map((step) => step.turn)
    expect(half[17]).toBe(8)
    expect(half[1]).toBe(1)
    expect(held(at(127, 0), 18, 0x1400).map((step) => step.turn)[17]).toBe(1)
  })

  test('a stick swung across since last pass takes last pass’s size with its sign', { tag: '@nodata' }, () => {
    // exe: 0x496113..0x496124 — the side is this pass's X half (above 0), the
    // size last pass's (−20 here, not past 0x20): −20 / 16 = −1 toward zero,
    // pushed as it is.
    const ramps: ScopeRamps = { aim: 0, turn: 0 }
    expect(scopeStick(ramps, at(127, 0), at(-40, 0), null).turn).toBe(-1)
  })
})

/** One frame of the sights at the exe's own step, a rifle up. */
const frame = (over: Partial<SightsFrame> = {}): SightsFrame => ({
  holding: SKILL.RIFLE,
  mayAct: true,
  firing: false,
  turning: 0,
  walkKeys: false,
  pairs: NO_PAIRS,
  stick: STILL_STICK,
  delta: FRAME_SECONDS,
  ray: NOTHING_HIT,
  ...over
})

const scope = (): ReturnType<typeof createSights> => {
  const sights = createSights()
  sights.rearm(SKILL.RIFLE)
  sights.setHeld(true)
  return sights
}

test.describe('R1 the sights take the stick', () => {
  test('down the rifle cam a full push aims and turns by the ramp, a pass at a time', { tag: '@nodata' }, () => {
    // exe: 0x495E87..0x4961F9 as above, through `ChangeAimAngle` (0x496014)
    // and the pig's slot +0x20 (0x496102). Back pulls the aim up 0, 1, 2, 3;
    // the turn of a pass comes out of the next frame's `turnStep`.
    const sights = scope()
    const aims: number[] = []
    const turns: number[] = []
    const push = frame({ stick: at(127, 127) })
    for (let pass = 0; pass < 4; pass++) {
      turns.push(total(sights.turnStep(push)))
      const was = sights.angle()
      sights.advance(push)
      aims.push(sights.angle() - was)
    }
    expect(aims).toEqual([0, 1, 2, 3])
    expect(turns).toEqual([0, 0, 1, 2])
  })

  test('the engine steps 2.4 times a pass, and the stick still moves once a pass', { tag: '@nodata' }, () => {
    // exe: scale/frame-rate.md, 0x48F02B — a pass is 40 ms; the engine steps
    // at 1/60 (lib/game/engine.ts). Ten passes of a full push: 0 + 1 + … + 9.
    const sights = scope()
    const push = frame({ stick: at(0, 127), delta: 1 / 60 })
    const was = sights.angle()
    // 25 steps are 10.4 passes: ten whole ones.
    for (let step = 0; step < 25; step++) sights.advance(push)
    expect(sights.angle() - was).toBe(45)
  })

  test('WHEN a direction key is held THEN the stick is not read that pass', { tag: '@nodata' }, () => {
    // exe: 0x495E7A — `test byte [game+0x440], 0xf; jne` past the stick: any
    // walk key down, a pair that cancels included.
    const sights = scope()
    const was = sights.angle()
    for (let pass = 0; pass < 10; pass++) {
      sights.turnStep(frame({ walkKeys: true, stick: at(127, 127) }))
      sights.advance(frame({ walkKeys: true, stick: at(127, 127) }))
    }
    expect(sights.angle()).toBe(was)
    expect(sights.turnStep(frame({ walkKeys: true, stick: at(127, 127) }))).toEqual([])
  })

  test('a key let go with the stick past half-way: the stick’s ramp goes on from the key’s', { tag: '@nodata' }, () => {
    // exe: BACK's ramp writes `[game+0x300]` (0x495C04..0x495C28) and the
    // stick's ramp adds to the same field (0x495EB3..0x495EC6).
    const sights = scope()
    let keyStep = 0
    for (let pass = 0; pass < 5; pass++) {
      sights.push(1)
      const before = sights.angle()
      sights.advance(frame({ walkKeys: true, stick: at(0, 127) }))
      keyStep = sights.angle() - before
    }
    expect(keyStep).toBeGreaterThan(1)
    sights.push(0)
    const was = sights.angle()
    sights.advance(frame({ stick: at(0, 127) }))
    // One more than the key's last step, not the 0 of a push from rest.
    expect(sights.angle() - was).toBe(keyStep + 1)
  })

  test('the sights take the stick only down a gun, a pig that may act, before the shot', { tag: '@nodata' }, () => {
    // exe: 0x492DF1 — the rifle cam only for a pig `MayAct` passes;
    // `ChangeAimAngle` bails on it too (0x46A803).
    const refused: Partial<SightsFrame>[] = [{ mayAct: false }, { firing: true }, { holding: SKILL.GRENADE }]
    for (const over of refused) {
      const sights = createSights()
      sights.rearm(frame(over).holding)
      sights.setHeld(true)
      const was = sights.angle()
      for (let pass = 0; pass < 5; pass++) sights.advance(frame({ ...over, stick: at(127, 127) }))
      expect(sights.angle(), JSON.stringify(over)).toBe(was)
    }
  })

  test('the sights set says whether a walk key is down, for the stick', { tag: '@nodata' }, () => {
    // exe: 0x495E7A reads the input word's four walk bits; the set hands them on.
    const still: Held = {
      walk: 0,
      turn: 0,
      walkKeys: false,
      pairs: NO_PAIRS,
      stick: at(127, 0),
      aim: 0,
      sighting: true,
      idle: false,
      firing: false,
      fired: false
    }
    expect(readControls('sights', still).walkKeys).toBe(false)
    // A pair that cancels: no axis, and still a key down.
    expect(readControls('sights', { ...still, walkKeys: true }).walkKeys).toBe(true)
  })
})
