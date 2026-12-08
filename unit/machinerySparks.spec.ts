// The SPARKS off the frontend's machinery held to the exe's numbers
// (ui/particles/sparks.ts). Every number below is read in
// `frontend/particles.md` (disasm repo, the 2026-12-08 re-read of class
// 0x4BC400) at the address beside it; the random numbers are scripted, so
// each assertion is the arithmetic of the exe's own routine.
import { test, expect } from '@playwright/test'

import {
  BURST_LIFE,
  MENU_SPARKS,
  SPARKS_GAIN,
  SPARKS_PER_TICK,
  SPARKS_SLOTS,
  SPARKS_SOUND,
  TEAM_SPARKS,
  menuSparks,
  sparkLook,
  sparksBurst,
  teamSparks,
  tickSparks
} from '../src/renderer/src/ui/particles/sparks'
import type { Spark } from '../src/renderer/src/ui/particles/sparks'
import type { Rand } from '../src/renderer/src/ui/particles/steam'

/** A rand() that answers the same number for ever. */
const always = (n: number): Rand => () => n
/** A rand() that answers a script, then the last of it for ever. */
const script = (...ns: number[]): Rand => {
  let i = 0
  return () => ns[Math.min(i++, ns.length - 1)]
}
const live = (slots: (Spark | null)[]): Spark[] => slots.filter((one): one is Spark => one !== null)

test('the spawn sites are the exe pushes', { tag: '@nodata' }, () => {
  // exe: frontend/particles.md, 0x423FC0..0x42402A — (21, 125, +10, 0),
  // (631, 104, -10, 0), (631, 158, -10, 0) on the MAIN MENU.
  expect(MENU_SPARKS).toEqual([
    { x: 21, y: 125, vx: 10, vy: 0 },
    { x: 631, y: 104, vx: -10, vy: 0 },
    { x: 631, y: 158, vx: -10, vy: 0 }
  ])
  // exe: 0x424264..0x4242A4 — (600, 110, -5, 0) and (600, 189, -5, 0) on SELECT TEAM.
  expect(TEAM_SPARKS).toEqual([
    { x: 600, y: 110, vx: -5, vy: 0 },
    { x: 600, y: 189, vx: -5, vy: 0 }
  ])
})

test('the menu throws them while it falls faster than 2, the team screen while it rises faster than 2', { tag: '@nodata' }, () => {
  // exe: 0x423F9D — `cmp [0x512C54], 2 / jle`: over 2, signed, falling.
  expect(menuSparks(3)).toBe(MENU_SPARKS)
  expect(menuSparks(2)).toEqual([])
  expect(menuSparks(-30)).toEqual([])
  // exe: 0x424241 — `cmp [0x512C34], -2 / jge`: under -2, rising.
  expect(teamSparks(-3)).toBe(TEAM_SPARKS)
  expect(teamSparks(-2)).toEqual([])
  expect(teamSparks(30)).toEqual([])
})

test('a burst is heard as SPARKS02 at volume 30', { tag: '@nodata' }, () => {
  // exe: 0x419FF9..0x419FFD — 0x4194E0(0x18, 0x1E): FESounds 24 at 30 of 100.
  // [measured] FESounds/Fesounds.srl entry 24 is FEsounds\SPARKS02.wav.
  expect(SPARKS_SOUND).toBe('SPARKS02')
  expect(SPARKS_GAIN).toBe(0.3)
})

test('a burst throws four sparks a tick, each jittered round its point and its velocity', { tag: '@nodata' }, () => {
  const burst = sparksBurst({ x: 100, y: 50, vx: 10, vy: 0 })
  // exe: 0x41A017 — 32 slots.
  expect(burst.slots).toHaveLength(SPARKS_SLOTS)
  expect(SPARKS_SLOTS).toBe(32)
  // exe: 0x41A0C8 — four a tick.
  expect(SPARKS_PER_TICK).toBe(4)
  // exe: 0x41A0CD, 0x41A0E2, 0x41A0F7, 0x41A10C — `rand % 9 - 4` drawn for vy,
  // vx, y, x in that order: 0 → -4, 1 → -3, 7 → +3, 8 → +4.
  tickSparks(burst, true, script(0, 1, 7, 8, 4))
  const sparks = live(burst.slots)
  expect(sparks).toHaveLength(4)
  expect(sparks[0]).toEqual({ x: 104, y: 53, vx: 7, vy: -4, age: 0 })
  // rand 4 for the rest: no jitter at all.
  expect(sparks[1]).toEqual({ x: 100, y: 50, vx: 10, vy: 0, age: 0 })
})

test('a spark flies on, wanders -2..+1 and falls one more unit every tick', { tag: '@nodata' }, () => {
  const burst = sparksBurst({ x: 100, y: 50, vx: 10, vy: 0 })
  tickSparks(burst, true, always(4))
  // Next tick: the base loop moves it by its velocity and ages it one
  // (0x419ADF..0x419AF8); then its step wanders x, then y, by
  // `rand % 4 - 2` (0x41A188, 0x41A1A6) — 4 % 4 - 2 = -2 — and vy += 1 (0x41A1C0).
  tickSparks(burst, true, always(4))
  expect(burst.slots[0]).toEqual({ x: 108, y: 48, vx: 10, vy: 1, age: 1 })
  tickSparks(burst, true, always(3))
  // 3 % 4 - 2 = +1, the most it wanders the other way.
  expect(burst.slots[0]).toEqual({ x: 119, y: 50, vx: 10, vy: 2, age: 2 })
})

test('a burst throws on seven ticks and dies on its eighth, its sparks with it', { tag: '@nodata' }, () => {
  const burst = sparksBurst({ x: 0, y: 0, vx: 0, vy: 0 })
  let most = 0
  for (let tick = 1; tick < BURST_LIFE; tick++) {
    tickSparks(burst, true, always(4))
    most = Math.max(most, live(burst.slots).length)
    expect(burst.dead).toBe(false)
  }
  // exe: 0x41A0B9 — dead once the age, stepped first (0x419B13), reaches 8:
  // ages 1..7 throw, 28 sparks, and the 32 slots never fill.
  expect(BURST_LIFE).toBe(8)
  expect(most).toBe(28)
  tickSparks(burst, true, always(4))
  expect(burst.dead).toBe(true)
})

test('a burst dies at once on a tick the screen is not standing', { tag: '@nodata' }, () => {
  const burst = sparksBurst({ x: 0, y: 0, vx: 0, vy: 0 })
  tickSparks(burst, true, always(4))
  // exe: 0x41A0C6 — `[0x512E48]` clear jumps to the same dead exit 0x41A12E,
  // where the steam only stops breathing.
  tickSparks(burst, false, always(4))
  expect(burst.dead).toBe(true)
})

test('a spark cools from hot yellow to dark red and shrinks from 8 px to 4', { tag: '@nodata' }, () => {
  const at = (age: number) => sparkLook({ x: 10, y: 20, vx: 0, vy: 0, age })
  // exe: 0x41A1D0 — r (0x1FC00 - 47·128·age) >> 10, g (0x1E000 - 110·128·age) >> 10,
  // b ((0x400 - 128·age)·50) >> 10.
  expect(at(0).colour).toEqual([127, 120, 50])
  expect(at(1).colour).toEqual([121, 106, 43])
  expect(at(4).colour).toEqual([103, 65, 25])
  expect(at(7).colour).toEqual([85, 23, 6])
  // exe: 0x41A280 — half ((0x800 - 128·age)·2) >> 10; 0x419B9A..0x419BAB —
  // the record's width and height are twice it.
  expect([0, 1, 2, 3, 4, 5, 6, 7].map((age) => at(age).width)).toEqual([8, 6, 6, 6, 6, 4, 4, 4])
  // exe: 0x419B9A — y doubled into the 480-line screen, x as it is.
  expect(at(0).x).toBe(10)
  expect(at(0).y).toBe(40)
})
