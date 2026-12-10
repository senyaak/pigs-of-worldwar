// PHASE 002 (domain) — the computer's throw: the aim solver's lobbed branch
// (lib/game/lobSolver.ts; `ai/aim-solver.md` § The lobbed branch in the
// disasm repo). Pure.
//
// Most scenes fly a stand-in flight that lands a fixed function of the held
// aim straight up +z, so the order of the probes and every value they hold
// can be followed by hand from the note: the probe 0x415C00 keeps the best
// landing, moves the pitch or the charge by its step, halves the step (a
// charge's cut to a multiple of 80, under 0x50 spent), and the branch
// 0x4158D2..0x415BC6 strings the probes together.

import { test, expect } from '@playwright/test'

import { FlightMode, aimFlight } from '../src/lib/game/aimFlight'
import type { ExePoint, Flown, GunAim, LineWorld } from '../src/lib/game/aimFlight'
import { LANDED, MORTAR_KIND, lobFor, solveLob } from '../src/lib/game/lobSolver'
import type { Fly } from '../src/lib/game/lobSolver'
import { SKILL } from '../src/lib/game/skills'

/** The grenade's row, 412 − 0x184 (`ai/aim-solver.md` § Which skill takes
 * which branch). */
const GRENADE_KIND = 24
/** 20 CLUSTER GRENADE's row: +0x1D and +0x1E both set, so its target is
 * raised 1000 (0x415784..0x41579D; `ai/aim-solver-rows.py`). */
const CLUSTER_KIND = 25

/** A flight seen: the aim it held and its mode. */
interface Seen {
  pitch: number
  charge: number
  mode: FlightMode
}

/** A stand-in flight that lands `reach(aim)` up +z from the origin, and
 * records every flight it is asked for. */
const along = (reach: (aim: GunAim) => number, check: (aim: GunAim) => number = reach) => {
  const seen: Seen[] = []
  const heights: number[] = []
  const fly: Fly = (aim, mode, targetY): Flown => {
    seen.push({ pitch: aim.pitch, charge: aim.charge, mode })
    heights.push(targetY)
    const z = mode === FlightMode.Check ? check(aim) : reach(aim)
    return { end: { x: 0, y: 0, z }, frames: 1 }
  }
  return { fly, seen, heights }
}

const ORIGIN: ExePoint = { x: 0, y: 0, z: 0 }
const up = (z: number, y = 0): ExePoint => ({ x: 0, y, z })
const G = FlightMode.Ground

test('R1: anything else is searched by the charge from 0x870 at 0x1E0, then checked', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch — the reset (0x4158E2); full
  // charge at 45° with one charge probe from 0x7FF (0x4158E7..0x415907); then
  // charge 0x870, pitch 0x1E0, charge probes from 0x438 until one answers 0
  // (0x415996..0x4159CE); the last flight over 256 off, up to two charge
  // probes of 0x50 (0x4159D0..0x415A42); within 256, the check with the
  // object test on (0x415B14..0x415B73). The probe 0x415C00: a flight past
  // the target takes the step off the charge, one short of it adds it, cut
  // to a multiple of 80, at most 0xFFF (0x415D3F..0x415DA2); a worse landing
  // than the best goes back to the best first (0x415C9B..0x415CDE); the step
  // halves and is cut to 80, under 0x50 spent (0x415DE8..0x415E1A).
  // With the landing = the charge and the target 1000 off:
  //   0x200/0xFFF lands 4095, long: 4095 − 0x7FF = 2048, cut 2000, step 960;
  //   0x1E0/2160 long: 2160 − 1080 = 1080, cut 1040, step 480;
  //   1040 long (40 off, the best): 1040 − 480 = 560, step 240;
  //   560 short and worse: back to 1040, + 240 = 1280, step 80;
  //   1280 long and worse: back to 1040, − 80 = 960, the step spent;
  //   280 off, over 256: a charge probe of 0x50 — 960, 40 short, as good
  //   as the best, + 80 = 1040; within 256, so the check flies the aim
  //   held, 1040, which lands 40 off.
  const { fly, seen } = along((aim) => aim.charge)
  const answer = solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(1000), inBuilding: false }, fly)
  expect(seen).toEqual([
    { pitch: 0x200, charge: 0xfff, mode: G },
    { pitch: 0x1e0, charge: 2160, mode: G },
    { pitch: 0x1e0, charge: 1040, mode: G },
    { pitch: 0x1e0, charge: 560, mode: G },
    { pitch: 0x1e0, charge: 1280, mode: G },
    { pitch: 0x1e0, charge: 960, mode: G },
    { pitch: 0x1e0, charge: 1040, mode: FlightMode.Check }
  ])
  // Every charge the probe makes is a multiple of 80 (0x415D48..0x415D65).
  for (const one of seen.slice(1)) expect(one.charge % 80).toBe(0)
  // The bearing straight up +z is 1024 (0x41571D..0x415767).
  expect(answer).toMatchObject({ landed: true, aim: { bearing: 1024, pitch: 0x1e0, charge: 1040 } })
})

test('R1: still off after the charge, the pitch is searched from 0x10, and moved by its last step', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch, step 5 (0x415A44..0x415AD5) —
  // pitch probes from 0x10 until one answers 0; still off, the pitch moves by
  // the step the last of them was handed and one more pitch probe runs. The
  // probe's pitch arm: at 45° or under, a flight past the target pitches down
  // (0x415DA4..0x415DD4). A step of 1 is spent after its nudge (0x415DD8).
  // With the landing ten times the pitch and the target 4000 off, every
  // flight is long and the charge goes 2160, 1040, 560, 320 (spent at 240),
  // 240 and 160 (the two probes of 0x50) to 80; then the pitch 480 − 16 =
  // 464, − 8, − 4, − 2, − 1 to 449 (the last answering 0 after a step of
  // 1); 500 off still, so 449 + 1 = 450 and one more probe, down to 449.
  // The last flight lands 500 off: no check, the answer 0.
  const { fly, seen } = along((aim) => aim.pitch * 10)
  const answer = solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(4000), inBuilding: false }, fly)
  expect(seen.map((one) => [one.pitch, one.charge])).toEqual([
    [0x200, 0xfff],
    [480, 2160],
    [480, 1040],
    [480, 560],
    [480, 320],
    [480, 240],
    [480, 160],
    [480, 80],
    [464, 80],
    [456, 80],
    [452, 80],
    [450, 80],
    [450, 80]
  ])
  expect(seen.every((one) => one.mode === G)).toBe(true)
  expect(answer).toMatchObject({ landed: false, aim: { pitch: 449, charge: 80 } })
})

test('R1: a target over 0x800 higher is searched by the pitch from 0x300 at 0xFF0, but not from a building', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch, step 3 — target y − start y
  // over 0x800 with the pig not in a building: charge 0xFF0, pitch 0x300,
  // pitch probes from 0x80 (0x415944..0x415994); in a building, the charge's
  // search (0x415996).
  const high = (inBuilding: boolean): Seen => {
    const { fly, seen } = along((aim) => aim.charge)
    solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(1000, 0x801), inBuilding }, fly)
    return seen[1]
  }
  expect(high(false)).toEqual({ pitch: 0x300, charge: 0xff0, mode: G })
  expect(high(true)).toEqual({ pitch: 0x1e0, charge: 0x870, mode: G })
  // 0x800 higher is not over it (`jle`, 0x415954).
  const { fly, seen } = along((aim) => aim.charge)
  solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(1000, 0x800), inBuilding: false }, fly)
  expect(seen[1]).toEqual({ pitch: 0x1e0, charge: 0x870, mode: G })
})

test('R1: 20 CLUSTER GRENADE’s target is raised 1000 before the search', { tag: '@nodata' }, () => {
  // exe: 0x415784..0x41579D — row +0x1D and +0x1E both set, kind not 0x25:
  // the target's y + 1000, which every flight stops under and the high test
  // reads. 0x500 + 1000 is over 0x800; for the grenade it is not.
  const raised = along((aim) => aim.charge)
  solveLob({ kind: CLUSTER_KIND, from: ORIGIN, to: up(1000, 0x500), inBuilding: false }, raised.fly)
  expect(raised.heights[0]).toBe(0x500 + 1000)
  expect(raised.seen[1]).toMatchObject({ pitch: 0x300, charge: 0xff0 })
  const plain = along((aim) => aim.charge)
  solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(1000, 0x500), inBuilding: false }, plain.fly)
  expect(plain.heights[0]).toBe(0x500)
  expect(plain.seen[1]).toMatchObject({ pitch: 0x1e0, charge: 0x870 })
})

test('R2: 28 MORTAR is searched by the pitch from 0x300 at full charge', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch — kind 0x2A: full charge,
  // pitch 0x300, pitch probes from 0x80 until one answers 0
  // (0x415ADC..0x415B12), and from there straight to the check (0x415B14).
  // Above 45° a flight past the target pitches up and a short one down
  // (0x415DAB..0x415DBF). With the landing (1024 − pitch) × 10 and the
  // target 2000 off, the best is 824:
  //   768 long, up 64: 832 → 896 short and worse, back to 768, down 32;
  //   704 long and worse, back to 768, up 16; 800 long, the best, up 8;
  //   816 up 4; 824 on it (not past), down 2; 820 long and worse, back to
  //   824, up 1; 826 short and worse, back to 824, down 1: 823, the step spent.
  //   The check flies 823.
  const { fly, seen } = along((aim) => (1024 - aim.pitch) * 10)
  const answer = solveLob({ kind: MORTAR_KIND, from: ORIGIN, to: up(2000), inBuilding: false }, fly)
  expect(seen).toEqual([
    { pitch: 0x200, charge: 0xfff, mode: G },
    ...[768, 896, 704, 800, 816, 824, 820, 826].map((pitch) => ({ pitch, charge: 0xfff, mode: G })),
    { pitch: 823, charge: 0xfff, mode: FlightMode.Check }
  ])
  expect(answer).toMatchObject({ landed: true, aim: { pitch: 823, charge: 0xfff } })
})

test('R2: the MORTAR’s search ends at the check, with no charge or pitch probes after it', { tag: '@nodata' }, () => {
  // exe: 0x415B12 falls through to the check 0x415B14, past steps 4 and 5.
  // Every flight 5000 out at a target 2000 off: the first is long (not
  // short), the pitch probes run from 0x80 down to a step of 1 — eight — and
  // the last lands 3000 off: no check, the answer 0. Any other kind goes on
  // to the charge probes of 0x50 and the pitch probes from 0x10.
  const mortar = along(() => 5000)
  expect(solveLob({ kind: MORTAR_KIND, from: ORIGIN, to: up(2000), inBuilding: false }, mortar.fly).landed).toBe(false)
  expect(mortar.seen.length).toBe(1 + 8)
  const grenade = along(() => 5000)
  solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(2000), inBuilding: false }, grenade.fly)
  expect(grenade.seen.length).toBeGreaterThan(1 + 8)
})

test('R3: a throw short at full charge goes straight to the check, and answers 0', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch, step 2 — a charge still 0xFFF
  // after the first probe fell short at the longest reach, and goes to the
  // check (0x41590C..0x415935); its last flight is over 256 off, so the
  // check's flight is not flown and the answer is 0 (0x415B3A → 0x415B75).
  const { fly, seen } = along(() => 3000)
  const answer = solveLob({ kind: GRENADE_KIND, from: ORIGIN, to: up(9000), inBuilding: false }, fly)
  expect(seen).toEqual([{ pitch: 0x200, charge: 0xfff, mode: G }])
  expect(answer).toMatchObject({ landed: false, aim: { pitch: 0x200, charge: 0xfff } })
})

test('R3: the check’s own flight must land within 256 too', { tag: '@nodata' }, () => {
  // exe: 0x415B14..0x415B73 — within 256 after the search, the held aim flies
  // once more with the object test on, and the answer is that flight within
  // 256 (`setle` against 0x10000, 0x415B6E): 256 exactly is in, 257 out.
  const at = (off: number): boolean =>
    solveLob(
      { kind: GRENADE_KIND, from: ORIGIN, to: up(1000), inBuilding: false },
      along(
        (aim) => aim.charge,
        () => 1000 + off
      ).fly
    ).landed
  expect(LANDED).toBe(256 * 256)
  expect(at(256)).toBe(true)
  expect(at(257)).toBe(false)
})

/** Level ground at 0 and nothing to strike. */
const FLAT: LineWorld = { ground: () => 0, struck: () => false }

test('R1: a lob’s test flight falls from its first frame', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The flight 0x415E30 — speed row · charge >> 12
  // (0x432159..0x432173): 300 · 0xFFF >> 12 = 299 a frame; the position on
  // the old velocity, then the velocity (movement/physics.md); a grenade's
  // body carries gravity from its birth (weapons/fire/past-its-life.md § Kind
  // by kind, +0x24). At 45° from a body 160 up, frame n is at
  // 160 + 211.4n − 5n(n − 1): over 160 until frame 43, under it at frame 44,
  // z 211.4 × 44 = 9302 — the stop under the target's height (0x416034).
  const flown = aimFlight(
    { kind: GRENADE_KIND, speed: 300, straight: null },
    { x: 0, y: 160, z: 0 },
    { bearing: 1024, pitch: 0x200, charge: 0xfff },
    160,
    FLAT,
    FlightMode.Ground
  )
  expect(flown).toEqual({ end: { x: 0, y: 2, z: 9302 }, frames: 44 })
})

test('R1: a grenade thrown on the level lands its check within 256 of the target', { tag: '@nodata' }, () => {
  // exe: ai/aim-solver.md § The lobbed branch — the search through the real
  // flight on flat ground, pig bodies 160 over it: the answer 1, the check's
  // flight within 256 (0x415B6E). Out of the full charge's 9302 at 45°, the
  // answer is 0 (step 2, 0x41590C..0x415935).
  const from = { x: 0, y: 160, z: 0 }
  const answer = lobFor(SKILL.GRENADE, from, { x: 0, y: 160, z: 3000 }, false, FLAT)
  if (answer === null) throw new Error('the grenade is not thrown')
  expect(answer.landed).toBe(true)
  expect(Math.abs(answer.last.end.z - 3000)).toBeLessThanOrEqual(256)
  expect(answer.aim.charge % 80).toBe(0)
  const beyond = lobFor(SKILL.GRENADE, from, { x: 0, y: 160, z: 10376 }, false, FLAT)
  expect(beyond).toMatchObject({ landed: false, aim: { pitch: 0x200, charge: 0xfff } })
  // A skill the engine does not throw has no lob.
  expect(lobFor(SKILL.RIFLE, from, { x: 0, y: 160, z: 3000 }, false, FLAT)).toBeNull()
})
