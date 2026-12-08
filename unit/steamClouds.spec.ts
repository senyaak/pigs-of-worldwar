// The frontend's STEAM CLOUD held to the exe's numbers (ui/particles/steam.ts).
// Every number below is read in `frontend/particles.md` (disasm repo) and
// re-read at the address beside it; the random numbers are scripted, so each
// assertion is the arithmetic of the exe's own routine.
import { test, expect } from '@playwright/test'

import {
  AMBIENT_STEAM,
  PUFF_LIFE,
  SQUAD_STEAM,
  STEAM_GAIN,
  STEAM_SLOTS,
  SteamSound,
  ambientSteam,
  puffLook,
  steamCloud,
  steamSound,
  tickSteam
} from '../src/renderer/src/ui/particles/steam'
import type { Puff, Rand } from '../src/renderer/src/ui/particles/steam'

/** A rand() that answers the same number for ever. */
const always = (n: number): Rand => () => n
/** A rand() that answers a script, then the last of it for ever. */
const script = (...ns: number[]): Rand => {
  let i = 0
  return () => ns[Math.min(i++, ns.length - 1)]
}
const live = (slots: (Puff | null)[]): Puff[] => slots.filter((one): one is Puff => one !== null)

test('the spawn sites are the exe tables', { tag: '@nodata' }, () => {
  // exe: frontend/particles.md, table 0x4C0808 — (20, 117, +12) and (620, 117, -12).
  expect(AMBIENT_STEAM).toEqual([
    { x: 20, y: 117, vx: 12, vy: 0 },
    { x: 620, y: 117, vx: -12, vy: 0 }
  ])
  // exe: frontend/particles.md, 0x42D6F8..0x42D739 (and 0x42A4AE..0x42A4ED):
  // (600, 0, -5, +5) and (40, 256, +3, -5).
  expect(SQUAD_STEAM).toEqual([
    { x: 600, y: 0, vx: -5, vy: 5 },
    { x: 40, y: 256, vx: 3, vy: -5 }
  ])
})

test('the ambient arm fires one tick in 120 and picks a side with the next number', { tag: '@nodata' }, () => {
  // exe: frontend/particles.md, 0x419421 (period 0x78 on kind 1) and 0x41945D (rand % 2).
  expect(ambientSteam(always(1))).toBeNull()
  expect(ambientSteam(always(119))).toBeNull()
  expect(ambientSteam(script(240, 0))).toEqual(AMBIENT_STEAM[0])
  expect(ambientSteam(script(0, 7))).toEqual(AMBIENT_STEAM[1])
})

test('a cloud is born with STEAM001 or STEAM002 at half volume', { tag: '@nodata' }, () => {
  // exe: frontend/particles.md, 0x419CE2..0x419CF7 — FESounds 25 + rand % 2, volume 0x32.
  expect(steamSound(always(4))).toBe(SteamSound.First)
  expect(steamSound(always(5))).toBe(SteamSound.Second)
  expect(STEAM_GAIN).toBe(0.5)
})

test('it breathes one puff a tick round its point, into twenty slots', { tag: '@nodata' }, () => {
  const cloud = steamCloud({ x: 100, y: 50, vx: 2, vy: 0 })
  // exe: 0x419CFF — twenty slots.
  expect(cloud.slots).toHaveLength(STEAM_SLOTS)
  expect(STEAM_SLOTS).toBe(20)
  // rand 6 everywhere: the emit's scatter is 6 % 7 - 3 = +3 on each axis
  // (0x419DAC, 0x419DC1); a puff's wander is 6 % 3 - 1 = -1 (0x419E48, 0x419E60).
  tickSteam(cloud, true, always(6))
  const [first] = live(cloud.slots)
  expect(first).toEqual({ x: 103, y: 53, vx: 2, vy: 0, age: 0 })
  // Next tick it moves by its drift, ages one, wanders -1 on each axis, and
  // — the cloud's age before this tick being 1, odd — gains no lift
  // (0x419AE7..0x419AF8, 0x419E71..0x419E85).
  tickSteam(cloud, true, always(6))
  expect(cloud.slots[0]).toEqual({ x: 104, y: 52, vx: 2, vy: 0, age: 1 })
  expect(live(cloud.slots)).toHaveLength(2)
})

test('a puff rises faster every other tick of the cloud, and is freed at 25', { tag: '@nodata' }, () => {
  const cloud = steamCloud({ x: 0, y: 0, vx: 0, vy: 0 })
  // rand 1: no wander (1 % 3 - 1 = 0), scatter 1 % 7 - 3 = -2.
  tickSteam(cloud, true, always(1))
  const vys: number[] = []
  for (let tick = 0; tick < 24; tick++) {
    tickSteam(cloud, true, always(1))
    const first = cloud.slots[0]
    if (first) vys.push(first.vy)
  }
  // exe: 0x419E80 — vy-- when the cloud's age is even; the first puff's
  // first step comes on the cloud's age 1, so -1 on ages 2, 4, …: twelve of
  // its 24 steps lift it.
  expect(vys[0]).toBe(0)
  expect(vys[1]).toBe(-1)
  expect(vys[23]).toBe(-12)
  // exe: 0x419E2B — freed at age 25 (PUFF_LIFE).
  expect(PUFF_LIFE).toBe(25)
  expect(cloud.slots[0]?.age).toBe(24)
  tickSteam(cloud, true, always(1))
  // The cloud is 26 by now and breathes no more, so the slot stays free.
  expect(cloud.slots[0]).toBeNull()
})

test('a full cloud drops what it breathes: twenty puffs, not twenty-four', { tag: '@nodata' }, () => {
  const cloud = steamCloud({ x: 0, y: 0, vx: 0, vy: 0 })
  let most = 0
  let born = 0
  for (let tick = 0; tick < 60 && !cloud.dead; tick++) {
    tickSteam(cloud, true, always(1))
    // A puff breathed this tick is the only one still at age 0.
    born += live(cloud.slots).filter((p) => p.age === 0).length
    most = Math.max(most, live(cloud.slots).length)
  }
  // exe: 0x419D96 — it breathes while its age is under 25 (ticks 1..24);
  // 0x419C3E — a full array drops the puff, and none is freed before 25.
  expect(most).toBe(20)
  expect(born).toBe(20)
})

test('the cloud dies once past 50, and a screen not standing stops it breathing and ages puffs by three', { tag: '@nodata' }, () => {
  const cloud = steamCloud({ x: 0, y: 0, vx: 0, vy: 0 })
  for (let tick = 0; tick < 50; tick++) tickSteam(cloud, true, always(1))
  expect(cloud.dead).toBe(false)
  // exe: 0x419D8B — dead when the age passes 0x32.
  tickSteam(cloud, true, always(1))
  expect(cloud.dead).toBe(true)

  const unsettled = steamCloud({ x: 0, y: 0, vx: 0, vy: 0 })
  tickSteam(unsettled, true, always(1))
  // exe: 0x419DA2 — no puff while [0x512E48] is clear …
  tickSteam(unsettled, false, always(1))
  expect(live(unsettled.slots)).toHaveLength(1)
  // … and 0x419E18 — +2 on top of the base's +1.
  expect(unsettled.slots[0]?.age).toBe(3)
})

test('a puff grows from 40 px across to 174 and fades from grey 80 to nothing', { tag: '@nodata' }, () => {
  const at = (age: number) => puffLook({ x: 10, y: 20, vx: 0, vy: 0, age })
  // exe: 0x419F50 — half-size (70·⌊age·1024/25⌋ + 0x5000) >> 10, i.e. 20 + 2.8·age;
  // 0x419B9A..0x419BAB — the record's width and height are twice it.
  expect(at(0).width).toBe(40)
  expect(at(24).width).toBe(174)
  // exe: 0x419EA0 — grey (0x400 - ⌊age·1024/25⌋)·80 >> 10.
  expect(at(0).grey).toBe(80)
  expect(at(12).grey).toBe(41)
  expect(at(24).grey).toBe(3)
  // exe: 0x419B9A — y doubled into the 480-line screen, x as it is.
  expect(at(0).x).toBe(10)
  expect(at(0).y).toBe(40)
})
