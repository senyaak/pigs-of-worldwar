// PHASE 002 (domain) — how a dropped crate comes down: 45 frames under its canopy,
// then plain gravity, and what its first touch makes either way. Pure.
//
// The read is `weapons/jetpack-shove-airborne.md` § 3 and `objects/vehicle-touch.md`
// § Under its parachute (the disasm repo).

import { test, expect } from '@playwright/test'

import { createAirDrops } from '../src/lib/game/airDrop'
import type { AirDrops, Descent } from '../src/lib/game/airDrop'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { HELD_LIFT } from '../src/lib/game/crateTurn'
import { STEP_SECONDS } from '../src/lib/game/engine'
import type { BattleEvent } from '../src/lib/game/events'

const CRATE = 9
const AT = { x: 512, z: -256 }

interface Sky {
  drops: AirDrops
  events: BattleEvent[]
  crate: Descent
  /** This many exe frames, by the engine's own steps. */
  frames(count: number): void
}

/** A crate sent down from `lift` over its resting place at 0. */
const sent = (lift: number): Sky => {
  const events: BattleEvent[] = []
  const drops = createAirDrops({ groundOf: () => 0, at: () => ({ ...AT, y: 0 }) }, (event) => events.push(event))
  drops.send(CRATE, 0, lift)
  events.length = 0
  const [crate] = drops.live()
  const frames = (count: number): void => {
    for (let step = 0; step < Math.round((count * FRAME_SECONDS) / STEP_SECONDS); step++) drops.update(STEP_SECONDS)
  }
  return { drops, events, crate, frames }
}

const kinds = (events: readonly BattleEvent[]): BattleEvent['kind'][] => events.map(({ kind }) => kind)

/** exe: 0x410DE0 with the force of the velocity the step finds (`movement/physics.md`):
 * `(50 − v)/51` a frame under the canopy (0x414F50), 10 after it (0x46617A), and
 * how far down and how fast that is after each frame. */
const descentOf = (frames: number): { fallen: number; speed: number } => {
  let fallen = 0
  let speed = 0
  for (let frame = 0; frame < frames; frame++) {
    const pull = frame < 45 ? (50 - speed) / 51 : 10
    speed -= speed / 128
    fallen += speed
    speed += pull
  }
  return { fallen, speed }
}

test('#932 R1: the canopy lasts 45 frames, and is gone where the crate then hangs', { tag: '@nodata' }, () => {
  const { events, crate, frames } = sent(HELD_LIFT)
  frames(44)
  expect(crate.drop.chute).toBe(true)
  expect(events).toEqual([])
  frames(1)
  // exe: 0x464501, 0x466152 — `[crate+0xB0]` = 45, one off a frame (0x464D07), and
  // at 0 the canopy is finished (0x464D18 → 0x466189).
  expect(crate.drop.chute).toBe(false)
  expect(events).toEqual([{ kind: 'crateCut', id: CRATE, at: { ...AT, y: crate.drop.y } }])
  // exe: 673 down of the 2560, at 25.5 a frame; within a frame's fall.
  const { fallen, speed } = descentOf(45)
  expect(Math.abs(crate.drop.y + HELD_LIFT - fallen)).toBeLessThan(speed)
  expect(Math.abs(crate.drop.vy * FRAME_SECONDS - speed)).toBeLessThan(0.5)
})

test('#932 R2: then it falls under plain gravity, puffs and thuds on the ground, and is down in 64 frames', { tag: '@nodata' }, () => {
  const { drops, events, crate, frames } = sent(HELD_LIFT)
  frames(45)
  frames(15)
  // exe: 0x46617A → 0x4AA0EC — not a pig, so the flat 10 a frame squared and no
  // terminal of 320; the integrator's 128th is all that holds it (0x410DF3).
  expect(Math.abs(crate.drop.vy * FRAME_SECONDS - descentOf(60).speed)).toBeLessThan(0.5)
  // exe: 0x466170 leaves `[crate+0x84]` at 1.
  expect(crate.parachuting).toBe(true)
  events.length = 0
  let more = 60
  while (drops.falling() > 0 && more < 200) {
    frames(1)
    more++
  }
  // The exe's own steps have it 2560 down on the 64th.
  expect(descentOf(63).fallen).toBeLessThan(HELD_LIFT)
  expect(descentOf(64).fallen).toBeGreaterThanOrEqual(HELD_LIFT)
  expect(Math.abs(more - 64)).toBeLessThanOrEqual(1)
  // exe: 0x4662EE → 0x4663CD, 0x4663F2 — the landing slot asks the flag alone.
  expect(events).toEqual([
    { kind: 'crateThud', id: CRATE, at: { ...AT, y: 0 } },
    { kind: 'crateLanded', id: CRATE }
  ])
})

test('#932 R2: a touch after the canopy is gone puffs and thuds once, and the landing is silent', { tag: '@nodata' }, () => {
  const { drops, events, crate, frames } = sent(HELD_LIFT)
  frames(50)
  events.length = 0
  // exe: 0x4665B1 — the flag, not the canopy, is what the touch asks; no canopy to
  // finish (0x4665C6), and the flag down (0x4665D6).
  const touchedAt = crate.drop.y
  expect(drops.touched(CRATE)).toBe(true)
  expect(events).toEqual([{ kind: 'crateThud', id: CRATE, at: { ...AT, y: touchedAt } }])
  expect(drops.touched(CRATE)).toBe(false)
  events.length = 0
  frames(60)
  // exe: 0x4662FA — the flag down, the landing slot goes past the puff and the thud.
  expect(events).toEqual([{ kind: 'crateLanded', id: CRATE }])
})

test('a touch under the canopy ends it there, and the crate drops at 10 a frame squared', { tag: '@nodata' }, () => {
  const { drops, events, crate, frames } = sent(HELD_LIFT)
  frames(30)
  const slow = crate.drop.vy * FRAME_SECONDS
  expect(drops.touched(CRATE)).toBe(true)
  // exe: 0x4665CA, 0x46661E, 0x466649.
  expect(kinds(events)).toEqual(['crateCut', 'crateThud'])
  frames(10)
  // exe: 0x4665DD — the same gravity.
  let speed = slow
  for (let frame = 0; frame < 10; frame++) speed += 10 - speed / 128
  expect(Math.abs(crate.drop.vy * FRAME_SECONDS - speed)).toBeLessThan(0.5)
  frames(8)
  // The 45th frame has nothing left to end.
  expect(kinds(events)).toEqual(['crateCut', 'crateThud'])
})

test('a crate down before its 45 frames loses the canopy on the ground', { tag: '@nodata' }, () => {
  const { events, frames } = sent(500)
  frames(45)
  // exe: 0x466300..0x466310 — the canopy finished by the landing, then the puff and
  // the thud.
  expect(kinds(events)).toEqual(['crateCut', 'crateThud', 'crateLanded'])
})
