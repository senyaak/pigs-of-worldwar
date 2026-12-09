// The frontend's SPARKLES held to the exe's numbers (ui/particles/sparkles.ts).
// Every number below is read in `frontend/particles.md` (disasm repo, the
// 2026-12-08 re-read of class 0x4BC3A0 and the ambient arm 0x419320) at the
// address beside it; the random numbers are scripted, so each assertion is the
// arithmetic of the exe's own routine.
import { test, expect } from '@playwright/test'

import {
  SPARKLE_GREY,
  SPARKLE_LIFE,
  SPARKLE_SITES,
  SPARKLE_WIDTH,
  ambientSparkle,
  coinSparkle,
  sparkle,
  sparkleLook,
  tickSparkle,
  tickSparkles
} from '../src/renderer/src/ui/particles/sparkles'
import { FrontendKind } from '../src/renderer/src/ui/particles/kinds'
import type { Rand } from '../src/renderer/src/ui/particles/steam'

/** A rand() that answers the same number for ever. */
const always = (n: number): Rand => () => n
/** A rand() that answers a script, then the last of it for ever. */
const script = (...ns: number[]): Rand => {
  let i = 0
  return () => ns[Math.min(i++, ns.length - 1)]
}

test('the ambient tables are the exe tables', { tag: '@nodata' }, () => {
  // exe: frontend/particles.md, 0x419320 — period 35·3 for kinds 0 and 5
  // (0x419350), 30·3 for kinds 1 and 2 (0x419349), times three at 0x41935C.
  // Table 0x4C0798, kind 0 (0x4193A9).
  expect(SPARKLE_SITES.nameEntry).toEqual({
    period: 105,
    sites: [{ x: 388, y: 61 }, { x: 276, y: 31 }, { x: 405, y: 182 }]
  })
  // Table 0x4C0740, kind 1 (0x419391).
  expect(SPARKLE_SITES.machine).toEqual({
    period: 90,
    sites: [{ x: 22, y: 173 }, { x: 100, y: 76 }, { x: 189, y: 112 }, { x: 345, y: 85 }, { x: 510, y: 114 }]
  })
  // Table 0x4C0768, kind 2 (0x41939D).
  expect(SPARKLE_SITES.team).toEqual({
    period: 90,
    sites: [
      { x: 546, y: 206 },
      { x: 593, y: 90 },
      { x: 447, y: 82 },
      { x: 394, y: 75 },
      { x: 301, y: 207 },
      { x: 96, y: 19 }
    ]
  })
  // Table 0x4C07B0, kind 5 with `[0x51C568]` 1 (0x4193B5).
  expect(SPARKLE_SITES.squad).toEqual({
    period: 105,
    sites: [{ x: 436, y: 227 }, { x: 435, y: 197 }, { x: 351, y: 157 }, { x: 37, y: 33 }, { x: 185, y: 23 }]
  })
  // Table 0x4C07D8, kind 5 otherwise (0x4193CA).
  expect(SPARKLE_SITES.squads).toEqual({
    period: 105,
    sites: [
      { x: 37, y: 33 },
      { x: 185, y: 23 },
      { x: 356, y: 157 },
      { x: 436, y: 133 },
      { x: 436, y: 106 },
      { x: 436, y: 77 }
    ]
  })
})

test('the machine glints one tick in 90, at the site the next number picks', { tag: '@nodata' }, () => {
  // exe: 0x41936C..0x419376 — `rand % 90`, and only 0 spawns.
  expect(ambientSparkle(FrontendKind.Machine, 1, always(1))).toBeNull()
  expect(ambientSparkle(FrontendKind.Machine, 1, always(89))).toBeNull()
  // exe: 0x4193D8..0x419407 — then `rand % 5` picks the entry: 7 % 5 is 2.
  expect(ambientSparkle(FrontendKind.Machine, 1, script(180, 7))).toEqual({ x: 189, y: 112 })
  // SELECT TEAM's kind, the same period, its own six: 13 % 6 is 1.
  expect(ambientSparkle(FrontendKind.Team, 1, script(90, 13))).toEqual({ x: 593, y: 90 })
})

test('the name entry and the squad glint one tick in 105', { tag: '@nodata' }, () => {
  // exe: 0x419350 — 35, times three: 90 is no longer a hit, 105 is.
  expect(ambientSparkle(FrontendKind.NameEntry, 1, always(90))).toBeNull()
  expect(ambientSparkle(FrontendKind.NameEntry, 1, script(105, 2))).toEqual({ x: 405, y: 182 })
  // exe: 0x4193B5 — one team in play: 0x4C07B0; more: 0x4C07D8.
  expect(ambientSparkle(FrontendKind.Player, 1, script(0, 4))).toEqual({ x: 185, y: 23 })
  expect(ambientSparkle(FrontendKind.Player, 2, script(0, 4))).toEqual({ x: 436, y: 106 })
})

test('every other kind glints nowhere', { tag: '@nodata' }, () => {
  // exe: 0x419357 / 0x4193D4 — period 30000 and no table.
  for (const kind of [FrontendKind.PigMenu, FrontendKind.Load, FrontendKind.Confirm, FrontendKind.CareerPath]) {
    expect(ambientSparkle(kind, 1, always(0))).toBeNull()
  }
})

test('a coin trails one sparkle 5 either way round it, y drawn first', { tag: '@nodata' }, () => {
  // exe: 0x4198FD..0x419928 — `y + rand % 11 - 5`, then `x + rand % 11 - 5`.
  expect(coinSparkle(323, 189, script(0, 10))).toEqual({ x: 328, y: 184 })
  expect(coinSparkle(323, 189, script(21, 5))).toEqual({ x: 323, y: 194 })
})

test('a sparkle is drawn at ages 0..8 and dies on the update that finds it at 8', { tag: '@nodata' }, () => {
  const one = sparkle({ x: 100, y: 50 })
  expect(one.age).toBe(0)
  // exe: 0x419620 — `cmp [ecx+8], 8 / jne`, then the age steps (0x419310).
  for (let age = 1; age <= SPARKLE_LIFE; age++) {
    tickSparkle(one)
    expect(one.age).toBe(age)
    expect(one.dead).toBe(false)
  }
  tickSparkle(one)
  expect(one.dead).toBe(true)
})

test('a newborn joins the list untouched, and the dead leave it', { tag: '@nodata' }, () => {
  // exe: 0x419540 pushes at the head, behind the pump's walk (0x419280), and
  // the pump deletes a dead object straight after its update (0x41929A).
  const old = { ...sparkle({ x: 1, y: 1 }), age: SPARKLE_LIFE }
  const young = sparkle({ x: 2, y: 2 })
  const born = sparkle({ x: 3, y: 3 })
  const next = tickSparkles([old, young], [born])
  expect(next).toEqual([
    { x: 2, y: 2, age: 1, dead: false },
    { x: 3, y: 3, age: 0, dead: false }
  ])
})

test('a sparkle swells to 16 px and back, its grey rising to 150', { tag: '@nodata' }, () => {
  // exe: table 0x4C0958, written once into the width AND the height
  // (0x419676, 0x41968F, 0x419693) — edge to edge under flag 0x10.
  expect(SPARKLE_WIDTH).toEqual([4, 8, 12, 16, 16, 12, 8, 4, 0])
  // exe: table 0x4C0998, the diffuse's three channels (0x419682..0x4196BF).
  expect(SPARKLE_GREY).toEqual([40, 80, 120, 150, 150, 120, 80, 40, -800])
  const one = { ...sparkle({ x: 100, y: 50 }), age: 3 }
  // exe: 0x419653..0x419688 — x as it stands, y doubled.
  expect(sparkleLook(one)).toEqual({ x: 100, y: 100, width: 16, grey: 150 })
  expect(sparkleLook({ ...one, age: 8 }).width).toBe(0)
})
