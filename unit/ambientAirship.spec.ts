// PHASE 002 (domain) — the ambient airship's gate, its entry and its flight.
// Pure.
//
// `objects/airship.md` § "The ambient airship — 0x470630, sent by nobody" (the
// disasm repo): NORMAL MODE's gate 0x491699..0x4916D5, the sender 0x470670 and
// the flight 0x49C850. The exe's `rand()` is scripted, so each assertion says
// which draw it is. lib/game/ambientAirship.ts.

import { test, expect } from '@playwright/test'

import {
  ambientRoll,
  sendAmbient,
  sendsAmbient,
  stepAmbient
} from '../src/lib/game/ambientAirship'
import type { Rand } from '../src/lib/game/ambientAirship'

/** `rand()` answering `draws` in turn, and failing the spec past the end. */
const scripted = (...draws: number[]): Rand => {
  let at = 0
  return () => {
    if (at >= draws.length) throw new Error(`rand drawn a ${at + 1}th time`)
    return draws[at++]
  }
}

const CEILING = -300

test('the gate: never while the gauge charges, then one roll in sixteen, then no airship alive', { tag: '@nodata' }, () => {
  // exe: objects/airship.md, 0x491699 — `[game+0x4E4] == 0` is tested before
  // the roll, so a charging gauge draws nothing (the scripted rand throws).
  expect(sendsAmbient(true, false, 0, scripted())).toBe(false)
  // exe: 0x4916AD — `(rand() & 0xF) == 0`.
  expect(sendsAmbient(false, false, 0, scripted(0x10))).toBe(true)
  expect(sendsAmbient(false, false, 0, scripted(0x11))).toBe(false)
  // exe: 0x4916B6, 0x4916BF — the roll comes first, then no AIRSHIP1 / PP1
  // alive; a strike airship counts.
  expect(sendsAmbient(false, false, 1, scripted(0))).toBe(false)
})

test('the gate: a network game gets none, and draws no roll', { tag: '@nodata' }, () => {
  // exe: 0x4916A3 — `byte [game+0x320] == 0` is tested after the gauge and
  // before the roll at 0x4916AD, so a network game sends none and draws
  // nothing (the scripted rand throws). [game+0x320] is 1 only at 0x485E2F,
  // when [0x51ABC8] is set, and that only at 0x42DCEF, GAME ENGINE's launch
  // with a network session held: frontend/network-pause.md § "Which game
  // sets [0x51ABC8]: the network game".
  expect(sendsAmbient(false, true, 0, scripted())).toBe(false)
  // exe: 0x491699 — the gauge comes first; still no roll.
  expect(sendsAmbient(true, true, 0, scripted())).toBe(false)
})

test('it comes in on the edge, 4608 over the highest ground, headed for the middle', { tag: '@nodata' }, () => {
  // exe: 0x47068A — `rand & 1` 0: x = 0x3000, z = rand % 0x3000 (0x470693);
  // 0x4706D8 / 0x4706EC — x's sign, then z's (bit 0 clear negates);
  // 0x470730 — the spread, rand & 0x3FF less 0x200; 0x499E53 / 0x499E6D —
  // the first waypoint, ((rand % 0x30) − 0x18) << 9, x then z.
  const ship = sendAmbient(CEILING, scripted(0, 0x3001, 0, 1, 0x200, 0x30, 0x47))
  expect(ship.x).toBe(-0x3000)
  expect(ship.z).toBe(1)
  // exe: 0x4706CF — the ceiling + 0x1200 (game space is Y-down).
  expect(ship.y).toBe(CEILING - 0x1200)
  // exe: 0x47072B — the bearing to (0, 0, 0): from x = −12288 that is along +x,
  // yaw 0 (z = 1 is under a 4096th of it); the spread's 0x200 − 0x200 adds nothing.
  expect(ship.heading).toBe(0)
  // exe: 0x499E53..0x499E80 — 0x30 % 0x30 = 0 → −0x18 << 9; 0x47 % 0x30 = 0x17 → −1 << 9.
  expect(ship.waypoint).toEqual({ x: -0x3000, z: (0x17 - 0x18) << 9 })
  // exe: 0x470796 — speed 0x40.
  expect(ship.speed).toBe(0x40)

  // exe: 0x4706AE — `rand & 1` 1: x = rand % 0x3000, z = 0x3000; both signs
  // kept (bit 0 set); the spread at its far end, 0x3FF − 0x200.
  const other = sendAmbient(CEILING, scripted(1, 0x100, 1, 1, 0x3ff, 0, 0))
  expect(other.x).toBe(0x100)
  expect(other.z).toBe(0x3000)
  // exe: 0x470743 — within 0x1FF of the bearing to the middle.
  const middle = Math.round((Math.atan2(-0x3000, -0x100) * 4096) / (2 * Math.PI)) & 0xfff
  expect(Math.abs(((other.heading - middle + 0x1800) & 0xfff) - 0x800)).toBeLessThanOrEqual(0x200)
})

test('it cruises level at 64 a frame, turning one way only and banking', { tag: '@nodata' }, () => {
  // Heading +x at (−12288, 0), the waypoint straight behind it.
  const ship = sendAmbient(CEILING, scripted(0, 0, 0, 1, 0x200, 0x30, 0x18))
  ship.waypoint = { x: -0x3000 - 0x2000, z: 0 }
  const height = ship.y
  const draws = scripted()
  stepAmbient(ship, draws)
  // exe: 0x49CB4C — 0x44E620(0x40, heading): 64 along +x; 0x49CA1D — the
  // count is 1, the heading += min(1, 0x7F) / 8 = 0, the bank eased to 1.
  expect(ship.x).toBe(-0x3000 + 64)
  expect(ship.count).toBe(1)
  expect(ship.bank).toBe(1)
  expect(ship.heading).toBe(0)
  for (let i = 0; i < 119; i++) stepAmbient(ship, draws)
  // exe: 0x49CAA7..0x49CAD2 — the heading only ever grows, by count/8 a frame:
  // the sum over counts 1..120 of floor(count / 8). 0x49CA57 — the bank
  // follows the count by 1 a frame.
  let turned = 0
  for (let c = 1; c <= 120; c++) turned += Math.trunc(c / 8)
  expect(ship.heading).toBe(turned & 0xfff)
  expect(ship.bank).toBe(120)
  // exe: 0x4A9660(−heading, 2·bank, 0) — it rolls by twice its bank.
  expect(ambientRoll(ship)).toBe(240)
  // exe: 0x49CB28..0x49CBCE — y is never written.
  expect(ship.y).toBe(height)
})

test('at a waypoint it draws the next and does not move that frame', { tag: '@nodata' }, () => {
  const ship = sendAmbient(CEILING, scripted(0, 0, 0, 1, 0x200, 0x30, 0x18))
  ship.waypoint = { x: -0x3000 + 0x1ff, z: -0x1ff }
  ship.count = 9
  const at = { x: ship.x, z: ship.z }
  // exe: 0x49C98D / 0x49C9C2 — within 0x200 on both axes; 0x49C9C9 /
  // 0x49C9DF — the next waypoint, x then z; 0x49C9EA — the count zeroed.
  stepAmbient(ship, scripted(0x31, 0x2f))
  expect(ship.waypoint).toEqual({ x: (1 - 0x18) << 9, z: (0x2f - 0x18) << 9 })
  expect(ship.count).toBe(0)
  expect({ x: ship.x, z: ship.z }).toEqual(at)
})

test('aligned with its waypoint it flies straight and the bank falls by 4', { tag: '@nodata' }, () => {
  const ship = sendAmbient(CEILING, scripted(0, 0, 0, 1, 0x200, 0x30, 0x18))
  ship.waypoint = { x: 0x2000, z: 0 }
  ship.bank = 10
  ship.count = 30
  stepAmbient(ship, scripted())
  // exe: 0x49CAE5..0x49CB02 — the count zeroed, the bank −4, the heading kept.
  expect(ship.count).toBe(0)
  expect(ship.bank).toBe(6)
  expect(ship.heading).toBe(0)
})

test('the turn count wraps past 0x17A and the bank then falls by 4', { tag: '@nodata' }, () => {
  const ship = sendAmbient(CEILING, scripted(0, 0, 0, 1, 0x200, 0x30, 0x18))
  ship.waypoint = { x: -0x3000 - 0x2000, z: 0 }
  ship.count = 0x17a
  ship.bank = 0x7f
  const heading = ship.heading
  stepAmbient(ship, scripted())
  // exe: 0x49CA2C — 0x17B is past 0x17A: back to 0; 0x49CA7B — a count of 0
  // takes 4 off the bank; 0x49CAA7 — 0 / 8 adds nothing to the heading.
  expect(ship.count).toBe(0)
  expect(ship.bank).toBe(0x7b)
  expect(ship.heading).toBe(heading)
})

test('the drone fades in to 32 at one pitch and stays there', { tag: '@nodata' }, () => {
  const ship = sendAmbient(CEILING, scripted(0, 0, 0, 1, 0x200, 0x30, 0x18))
  ship.waypoint = { x: 0x2000, z: 0 }
  const volumes: number[] = []
  for (let i = 0; i < 20; i++) {
    stepAmbient(ship, scripted())
    volumes.push(ship.playing ? ship.volume : -1)
  }
  // exe: 0x49C877 — the ramp +4 a frame from 0 (0x499A20); 0x49C930 — the
  // sound starts at 0x18, volume 0; 0x49C950 — volume ramp − 0x18; with
  // `[+0x176]` = 0x1E (0x499ECA) the ramp stops at 0x38: 32.
  expect(volumes.slice(0, 9)).toEqual([-1, -1, -1, -1, -1, 0, 4, 8, 12])
  expect(volumes.slice(9, 13)).toEqual([16, 20, 24, 28])
  expect(volumes.slice(13)).toEqual([32, 32, 32, 32, 32, 32, 32])
  // exe: 0x49C8FB..0x49C910 — min(0x40/2 + 0x50, 0xA0) = 0x70, never set again.
  expect(ship.pitch).toBe(0x70)
})
