// PHASE 002 (domain) — the price of a blow, the scorer's kind 2
// (lib/game/blowPrice.ts). Pure, no Electron.
//
// Every term is checked against the line of `ai/scorer-arms.md` § Kind 2, a
// blow (0x442629..0x4428B5) that adds it; the worked prices are the note's.

import { test, expect } from '@playwright/test'

import type { FieldPig } from '../src/lib/game/ai'
import { priceBlow } from '../src/lib/game/blowPrice'
import type { BlowAsk } from '../src/lib/game/blowPrice'
import { SKILL } from '../src/lib/game/skills'
import { fieldPig } from './scorerPig'

/** The skill kind 2 lists for a pig in a vehicle (0x441D3E). */
const VEHICLE_BLOW = 0x43

/** 1 TROTTER and 5 CATTLE PROD; 2 KNIFE and 4 SWORD between them. */
const TROTTER = 1
const CATTLE_PROD = 5

const ME = (over: Partial<FieldPig> = {}): FieldPig => fieldPig({ id: 1, side: 1, ...over })
const HIM = (z: number, over: Partial<FieldPig> = {}): FieldPig => fieldPig({ id: 2, side: 0, z, ...over })

const price = (skill: number, me: FieldPig, target: FieldPig, over: Partial<BlowAsk> = {}): number =>
  priceBlow({ skill, me, inside: null, target, field: [me, target], centre: false, ...over })

test('R1: ESTU — the GRUNT 3642 from its target prices the BAYONET at −300 and does not keep it', { tag: '@nodata' }, () => {
  // exe: ai/scorer-arms.md § Kind 2; ai/scorer.md § What the player sees,
  // ESTU — rec 1 and its target, the markers of unit/shotPrice.spec.ts's ESTU
  // field: d = 3642, k = 7.
  const me = fieldPig({ id: 1, side: 1, x: 7424, z: -8000 }, 640)
  const him = fieldPig({ id: 5, side: 0, x: 6912, z: -11584 }, 1044)
  // exe: 300 (W, 0x4C2EA8) + 100 (within 4096, 0x442884) − 700 (0x442887).
  expect(price(SKILL.BAYONET, me, him)).toBe(300 + 100 - 700)
  // …so it is 0 or below, and never kept (0x443F85).
  expect(price(SKILL.BAYONET, me, him)).toBeLessThanOrEqual(0)
})

test('R1: a target swimming is never struck', { tag: '@nodata' }, () => {
  // exe: 0x442629..0x44263A — 0x470160 on the target's clip, 5, 6 or 0x4A.
  expect(price(CATTLE_PROD, ME(), HIM(256, { swimming: true }))).toBe(0)
  expect(price(CATTLE_PROD, ME(), HIM(256))).toBeGreaterThan(0)
})

test('R1: the words, the nearness, and 100 less for every 512', { tag: '@nodata' }, () => {
  // exe: the words at 0x4C2EA8 (ai/scorer-arms.py) — 100, 200, 300, 400, 500.
  const near = HIM(1024)
  const words = [TROTTER, 2, SKILL.BAYONET, 4, CATTLE_PROD].map((skill) =>
    price(skill, ME(), near)
  )
  // exe: ai/scorer-arms.md, "650 − 100·k within 1536" for the BAYONET between
  // GRUNTs: W + 250 (0x442877) + 100 (0x442884) − 100 × 2 at d = 1024.
  expect(words).toEqual([250, 350, 450, 550, 650])
  // exe: "400 − 100·k to 4096: 0 from 2048 on" (k = 4 at 2048).
  expect(price(SKILL.BAYONET, ME(), HIM(2048))).toBe(0)
  expect(price(SKILL.BAYONET, ME(), HIM(1537))).toBe(300 + 100 - 300)
})

test('R1: a weak pig strikes less willingly, a COMMANDO more, and the tiers count', { tag: '@nodata' }, () => {
  const near = HIM(1024)
  // exe: 0x44281B..0x442827 — the pig's health under 0xF00, 30 points, −500.
  expect(price(SKILL.BAYONET, ME({ health: 29.9 }), near)).toBe(450 - 500)
  expect(price(SKILL.BAYONET, ME({ health: 30 }), near)).toBe(450)
  // exe: 0x44284C, a COMMANDO +100; on foot + 20 × (tier(pig) − tier(T)),
  // 0x4427F9 (COMMANDO tier 4, ranks.ts's 0x4C2F10).
  expect(price(SKILL.BAYONET, ME({ rank: 4 }), near)).toBe(450 + 100 + 80)
  // exe: a SURGEON target (tier 3): − 20 × 3 (0x4427F9) + 50 × 3 (0x44285A).
  expect(price(SKILL.BAYONET, ME(), HIM(1024, { rank: 13 }))).toBe(450 - 60 + 150)
})

test('R1: a target down to W in 128ths is worth 750 more', { tag: '@nodata' }, () => {
  // exe: 0x4428A2..0x4428AD — [T+0x4C] at W or under: 2 points is 256 ≤ 300.
  expect(price(SKILL.BAYONET, ME(), HIM(1024, { health: 2 }))).toBe(450 + 750)
  expect(price(SKILL.BAYONET, ME(), HIM(1024, { health: 3 }))).toBe(450)
})

test('R1: the probe’s 800, dropped when the point 768 toward −z is out of bounds', { tag: '@nodata' }, () => {
  // exe: 0x447940 — target's feet down, not a COMMANDO or a hero, the probe
  // finding at step 0 (tile (32, 32), ai/scorer.md § The probe): 200 × 4.
  const near = (z: number, over: Partial<FieldPig> = {}): number =>
    price(SKILL.BAYONET, ME({ z: z - 1024 }), HIM(z, over), { field: [], centre: true })
  expect(near(0)).toBe(450 + 800)
  expect(near(0, { rank: 4 })).toBe(450 - 20 * 4 + 50 * 4)
  expect(near(0, { feetDown: false })).toBe(450)
  // exe: 0x4426FC..0x44271A — the point z − 768 at −11775 (0xFFFFD201) or
  // below drops the term; one unit inside keeps it.
  expect(near(-11007)).toBe(450)
  expect(near(-11006)).toBe(450 + 800)
})

test('R1: the vehicle’s 0x43 — a crowd of its own near the target prices the target’s ceiling', { tag: '@nodata' }, () => {
  const inVehicle = { inside: { mount: 'vehicle' as const } }
  // exe: 0x442740..0x442765 — n = 1 + 0 − 1 (the pig itself within 1536)
  // ≤ 0 and d under 1500: +1500, W = the target's ceiling, 50 points = 6400;
  // −250 inside (0x442846); +250 +100 − 200; the target at W, +750.
  expect(price(VEHICLE_BLOW, ME(), HIM(1024), inVehicle)).toBe(1500 - 250 + 6400 + 350 - 200 + 750)
  // exe: 0x44276A..0x442791 — farther, W = 30 and + 20 × (tier(T) − tier(pig)).
  expect(price(VEHICLE_BLOW, ME(), HIM(2048, { rank: 13 }), inVehicle)).toBe(
    20 * 3 - 250 + 30 + 50 * 3 + 100 - 400
  )
  // exe: 0x447A0F..0x447A27 — the probe's term above skill 5 is 525 × 4.
  expect(price(VEHICLE_BLOW, ME(), HIM(2048), { ...inVehicle, centre: true })).toBe(2100 - 250 + 30 + 100 - 400)
})
