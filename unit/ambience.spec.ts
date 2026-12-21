// PHASE 002 (domain) — THE WAR BEYOND THE MAP'S EDGE: the exe's ambience
// routine 0x491B00 (`anim/ambience.md`), driven with a pinned `rand()` so the
// plays it makes can be worked out by hand from the counters
// (audio/ambience.ts).

import { test, expect } from '@playwright/test'

import { createAmbience } from '../src/renderer/src/audio/ambience'
import type { CrtRand } from '../src/renderer/src/audio/ambience'
import { battleSteps } from '../src/renderer/src/audio/battleSteps'
import { Pool } from '../src/renderer/src/audio/channels'
import { createEars } from '../src/renderer/src/audio/ears'
import type { Ears } from '../src/renderer/src/audio/ears'
import { earsThat, tellingBank } from './listening'
import type { Told } from './listening'

/** The engine steps that bring the battle to its `frame`-th step: the engine
 * runs 60 a second and the battle 25. */
const at = (frame: number): number => Math.ceil((frame * 60) / 25)

/** A `rand()` that answers `values[i]` on its i-th call and `rest` after. */
const scripted = (values: Record<number, number>, rest = 0): CrtRand => {
  let call = 0
  return () => values[call++] ?? rest
}

/** Ears that hear nothing, for the plays themselves. */
const deaf = (): Ears => earsThat(() => {})

/** The real ears over a bank that keeps what it is told. */
const listening = (speaking = false): { ears: Ears; told: Told[] } => {
  const { bank, told } = tellingBank()
  return { ears: createEars(() => bank, { speaking: () => speaking }), told }
}

const brief = (plays: { frame: number; sound: string }[]): string[] => plays.map((one) => `${one.frame} ${one.sound}`)

test('the battle step is 25 a second against the engine\'s 60', { tag: '@nodata' }, () => {
  // exe: scale/frame-rate.md, 0x48F02B — a step of 40 ms; the routine runs
  // once a step (anim/ambience.md § Where it runs, 0x4907E1).
  expect(battleSteps(60)).toBe(25)
  expect(battleSteps(at(103))).toBe(103)
  expect(battleSteps(at(103) - 1)).toBe(102)
})

test('R1 a seeded run\'s first plays come on the counters', { tag: '@nodata' }, () => {
  // Every roll 0: every coin falls for it, every pick is the family's first.
  const ambience = createAmbience(deaf(), { rand: () => 0 })
  // exe: anim/ambience.md, 0x48F3B4..0x48F3C2 — all three counters start at
  // −1 and step after each test (0x491E35), so on step n an untouched counter
  // reads n − 2.
  ambience.update(at(102))
  expect(ambience.heard()).toEqual([])
  ambience.update(at(260))
  expect(brief(ambience.heard())).toEqual([
    // exe: 0x491C1F — the large guns past 100: 103 − 2 = 101.
    '103 BATT_L1',
    // exe: 0x491D2D — the small guns past 125: 128 − 2 = 126.
    '128 BATT_S1',
    // exe: 0x491D21 — zeroed at 103 and stepped, so past 100 again 101 later.
    '204 BATT_L1',
    // exe: 0x491B0A — the beds past 250: 253 − 2 = 251.
    '253 AMB_1D',
    // exe: 0x491E2E — zeroed at 128, past 125 again 126 later.
    '254 BATT_S1'
  ])
})

test('R1 one counter is tested a step, beds first, then large, then small', { tag: '@nodata' }, () => {
  // exe: anim/ambience.md § The three counters — when one is due the others
  // wait a step (0x491C1A, 0x491D28). With every roll 0 the large guns are due
  // on 103 + 101k and the small on 128 + 126j, and the first step both are is
  // 12728 (k = 125, j = 100); the beds (253 + 251m) meet neither before it.
  const ambience = createAmbience(deaf(), { rand: () => 0 })
  ambience.update(at(12740))
  const plays = brief(ambience.heard())
  expect(plays).toContain('12728 BATT_L1')
  expect(plays).toContain('12729 BATT_S1')
  // …and never two on one step.
  const frames = ambience.heard().map((one) => one.frame)
  expect(new Set(frames).size).toBe(frames.length)
})

test('R1 a due counter is zeroed whether its coin falls or not', { tag: '@nodata' }, () => {
  // The large guns' first toss (the first roll of the battle, at step 103)
  // comes up 1: no play — and the counter is zeroed all the same
  // (exe: 0x491C32 the toss, 0x491D21 the zeroing), so they are next due at
  // 204, not on the step after.
  const ambience = createAmbience(deaf(), { rand: scripted({ 0: 1 }) })
  ambience.update(at(210))
  expect(brief(ambience.heard())).toEqual(['128 BATT_S1', '204 BATT_L1'])
})

test('R1 the beds are 1 in 16 and the guns 1 in 2', { tag: '@nodata' }, () => {
  // A roll of 2: `2 & 1` is 0, so the guns play (exe: 0x491C32, 0x491D40);
  // `2 & 0xF` is not, so the beds never do (exe: 0x491B2D).
  const ambience = createAmbience(deaf(), { rand: () => 2 })
  ambience.update(at(3000))
  const sounds = new Set(ambience.heard().map((one) => one.sound))
  // exe: 0x491D05..0x491D1B, 0x491E12..0x491E28 — `rand % 3` picks: 2 is the third.
  expect([...sounds].sort()).toEqual(['BATT_L3', 'BATT_S3'])
  // A roll of 1 loses every toss: nothing, ever.
  const none = createAmbience(deaf(), { rand: () => 1 })
  none.update(at(3000))
  expect(none.heard()).toEqual([])
})

test('R1 while the battle does not step none starts, and the counters hold', { tag: '@nodata' }, () => {
  // exe: 0x4907BD..0x4907DD (modes 7..9), 0x48FCCE..0x48FCF0 (17..20) — the
  // step skips the routine and the counters are not stepped: frozen, not reset.
  const ambience = createAmbience(deaf(), { rand: () => 0 })
  ambience.update(at(100))
  // A pause: the battle's step count stands still however many frames pass.
  for (let i = 0; i < 1000; i++) ambience.update(at(100))
  expect(ambience.heard()).toEqual([])
  // …and it picks up where it stopped: the large guns 3 steps later, not 103.
  ambience.update(at(103))
  expect(brief(ambience.heard())).toEqual(['103 BATT_L1'])
})

test('R2 a gun\'s volume, pitch and pan, as handed to the bank', { tag: '@nodata' }, () => {
  // The large guns' play at 103, its rolls in the exe's order: the toss, the
  // bearing (`rand & 0xFFF`, 0x491C44), the pitch (0x491CEF), the volume
  // (0x491CF9), the file (0x491D05).
  const { ears, told } = listening()
  const ambience = createAmbience(ears, { rand: scripted({ 0: 0, 1: 1024, 2: 0x1f, 3: 0xf, 4: 2 }) })
  ambience.update(at(103))
  const [play] = ambience.heard()
  expect(play.sound).toBe('BATT_L3')
  // exe: 0x491CEF..0x491CF6 — 90 + (rand & 0x1F): the top of 90..121.
  expect(play.pitch).toBe(121)
  // exe: 0x491CF9..0x491D01 — 25 + (rand & 0xF): the top of 25..40 …
  expect(play.rolled).toBe(40)
  // …and 62% of it at 10000 units, rounded toward zero: 24
  // (exe: 0x43ADAA..0x43ADDA, 0x43AE0B..0x43AE2C).
  const [heard] = ears.heard()
  expect(heard.volume).toBe(24)
  // exe: 0x43AE51..0x43AE86 — −100 sin(bearing − yaw): a quarter turn is −100.
  expect(heard.pan).toBe(-100)
  expect(told).toHaveLength(1)
  expect(told[0].name).toBe('BATT_L3')
  // exe: 0x491D1C — arguments 4..8 are 0, so it takes the 2D ring.
  expect(told[0].first).toEqual({ gain: 0.24, rate: 1.21, pan: -100, pool: Pool.Ring })
})

test('R2 a bed\'s pitch spreads 90..105, and its pan is its bearing\'s', { tag: '@nodata' }, () => {
  // Every roll 0 up to the bed at 253: three gun plays of five rolls each
  // first (103, 128, 204), so the bed's toss is roll 15 and its bearing 16.
  const { ears, told } = listening()
  const ambience = createAmbience(ears, { rand: scripted({ 16: 512, 17: 0x1f, 18: 0, 19: 1 }) })
  ambience.update(at(253))
  const bed = ambience.heard()[3]
  expect(bed.frame).toBe(253)
  // exe: 0x491BFF..0x491C0D — `rand & 1`: 1 is AMB_2D.
  expect(bed.sound).toBe('AMB_2D')
  // exe: 0x491BE9..0x491BF0 — 90 + (rand & 0xF): 0x1F keeps 0xF, so 105.
  expect(bed.pitch).toBe(105)
  // exe: 0x491BF3..0x491BFB — 25, the floor; 62% of it is 15.
  expect(bed.rolled).toBe(25)
  expect(ears.heard()[3].volume).toBe(15)
  // exe: 0x43AE51..0x43AE86 — an eighth of a turn: −100 sin 45°, made whole
  // toward zero (0x4AE390).
  expect(ears.heard()[3].pan).toBe(-70)
  expect(told[3].first).toEqual({ gain: 0.15, rate: 1.05, pan: -70, pool: Pool.Ring })
})

test('R2 while a speech line is up a play is at three quarters', { tag: '@nodata' }, () => {
  // exe: 0x43AB2D..0x43AB5D — 3/4 of the volume, before the falloff.
  const loud = listening(true)
  const guns = createAmbience(loud.ears, { rand: scripted({ 3: 0xf }) })
  guns.update(at(103))
  // 40 → 30 → 62% of it, 18.
  expect(loud.ears.heard()[0].volume).toBe(18)
  const soft = listening(true)
  const quiet = createAmbience(soft.ears, { rand: () => 0 })
  quiet.update(at(103))
  // 25 → 18 → 11.
  expect(soft.ears.heard()[0].volume).toBe(11)
})

test('R3 the pause cuts every play, and none comes back', { tag: '@nodata' }, () => {
  // exe: anim/ambience.md § What stops one — the pause releases the 2D
  // channels for good (0x43A5F0 at 0x491FB0; 0x43A6D0 gives back only the
  // others). The battle's end is the ears' (unit/ears.spec.ts).
  const { ears, told } = listening()
  const ambience = createAmbience(ears, { rand: () => 0 })
  ambience.update(at(130))
  expect(told.map((one) => one.name)).toEqual(['BATT_L1', 'BATT_S1'])
  ears.mute()
  expect(told.map((one) => one.stopped)).toEqual([true, true])
  // Closing the pause plays nothing again: the next play is the next due one.
  ears.unmute()
  expect(told).toHaveLength(2)
  ambience.update(at(204))
  expect(told.map((one) => one.name)).toEqual(['BATT_L1', 'BATT_S1', 'BATT_L1'])
  expect(told[2].stopped).toBe(false)
  ears.mute()
  expect(told[2].stopped).toBe(true)
})
