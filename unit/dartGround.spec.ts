// PHASE 002 (domain) — a DART (17 MEDIC, 18 TRANQUILLISER) that ends on dry
// ground: the landscape handler plays I_BULIT1 at 100/100 on the spot, and the
// destructor puts down effect 0x3F, parameter row 17 — one small pale-green
// ring. Not the `hitHard` of a round on a building. Pure, no Electron. A dart's
// other ends are unit/roundPuff.spec.ts's.
//
// `weapons/fire/water-skip.md` § What ends it, ground: state 2 → 6 (0x437F31),
// the second per-kind switch (map 0x4381C4) to the arm 0x43806C..0x4380FC, the
// destructor 0x434D73; `effects/rows.md` § Row 17 for the ring
// (`python effects/row4.py 17` prints it).

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { createBullets } from '../src/lib/game/bullets'
import { burstPoint } from '../src/lib/game/burstPoint'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createEffectField } from '../src/lib/game/effectField'
import { ROUND_EFFECT } from '../src/lib/game/effects'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { ObstacleField } from '../src/lib/game/obstacles'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { earsThat, noted } from './listening'
import { carried } from './loneEffect'

const MEDIC_DART = 17
const TRANQUILLISER_DART = 18
/** 0x80 of 4096 below the level: the dart meets the ground a few tiles out. */
const DOWN = -0x80

const shooterAt = (x: number, z: number): Pig =>
  ({
    id: 1,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { x, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

/** A dart of `skill` fired down onto flat DRY ground, flown until it is gone. */
function fieldShot(skill: number): BattleEvent[] {
  const events: BattleEvent[] = []
  const shooter = shooterAt(0, 0)
  shooter.holding = skill
  const bullets = createBullets(
    {
      pigs: () => [shooter],
      holds: createLaunchHolds(),
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  expect(bullets.fire(shooter, DOWN)).toBe(true)
  for (let step = 0; step < 240 && bullets.live().length > 0; step++) bullets.update(1 / 60)
  expect(bullets.live()).toHaveLength(0)
  return events
}

interface Heard {
  name: string
  gain: number
  rate: number
}

/** The sounds these events ask the bank for. */
const heard = (events: BattleEvent[]): Heard[] => {
  const played: Heard[] = []
  const ears = earsThat((ask) => void played.push(noted(ask)))
  const audio = createBattleAudio(ears)
  for (const event of events) audio.listen(event)
  return played
}

const of = <K extends BattleEvent['kind']>(events: BattleEvent[], kind: K): Extract<BattleEvent, { kind: K }>[] =>
  events.filter((one): one is Extract<BattleEvent, { kind: K }> => one.kind === kind)

for (const [skill, name] of [
  [MEDIC_DART, '17 MEDIC DART'],
  [TRANQUILLISER_DART, '18 TRANQUILLISER DART']
] as const) {
  test(`R1: ${name} ending on dry ground plays I_BULIT1 at 100/100, and no hitHard`, { tag: '@nodata' }, () => {
    const events = fieldShot(skill)
    // exe: water-skip.md, 0x437BED..0x437BF5 and 0x437C7B — a dry tile ends it
    // (state 6, 0x437F31): once, where it stopped, with no water contact.
    const grounded = of(events, 'roundGrounded')
    expect(grounded).toHaveLength(1)
    expect(of(events, 'skimmed')).toHaveLength(0)
    expect(of(events, 'doused')).toHaveLength(0)
    // The bullet's end is still told, at the same spot — the camera's beat and
    // the aftermath hang off it — but its own sound was played by the arm.
    const landed = of(events, 'shotLanded')
    expect(landed).toHaveLength(1)
    expect(landed[0]).toMatchObject({ hit: 'hard', ownSound: true, at: grounded[0].at })
    // exe: water-skip.md, map 0x4381C4 (0x24 → 2, 0x36 → 5) to the arm that
    // plays Sound 0x1C at 0x64, 0x64 (0x4380F6..0x4380FC); index 28 of
    // Audio/sfxday.srl is I_BULIT1. The gun's own report aside, that is all.
    const impacts = heard(events).filter((one) => one.name.startsWith('I_'))
    expect(impacts).toEqual([{ name: 'I_BULIT1', gain: 1, rate: 1 }])
  })
}

test('R1: UNCHANGED — any other hard end still plays the hitHard pick', { tag: '@nodata' }, () => {
  const at = { x: 0, y: 0, z: 0 }
  const plain = heard([{ kind: 'shotLanded', at, hit: 'hard', ownSound: false }])
  // exe: 0x438371 — 0x1B I_BUILD at 100/100, a building's or a vehicle's end.
  expect(plain).toEqual([{ name: 'I_BUILD', gain: 1, rate: 1 }])
  expect(heard([{ kind: 'shotLanded', at, hit: 'hard', ownSound: true }])).toEqual([])
})

test('R2: effect 0x3F is row 17 — one ring, stage F, to the number', { tag: '@nodata' }, () => {
  // exe: weapons/medic.md and effects/rows.md § Row 17 — the darts' destructor
  // 0x434D73 spawns id 0x3F; its slot byte 0x4896BE = 0x2A gives the Init arm
  // 0x489067, `push 11h` → row 17.
  expect(ROUND_EFFECT).toMatchObject({ id: 0x3f, kind: 17 })
  // exe: effects/rows.md § Row 17 — F: when 0 (so frame 1), radius 0, growth 25,
  // drift 0, width 0, spread 7, step 16, colour (16,22,15), lift 0.
  expect(ROUND_EFFECT.rings).toEqual([
    { at: 1, radius: 0, growth: 25, drift: 0, width: 0, spread: 7, step: 16, colour: [16, 22, 15], lift: 0 }
  ])
  // exe: effects/rows.md § Row 17 — A, B, G, H, K and L are authored with their
  // enable bytes at 0; D, E, C, I and J hold nothing.
  expect(ROUND_EFFECT.clouds).toBeUndefined()
  expect(ROUND_EFFECT.bursts).toBeUndefined()
  expect(ROUND_EFFECT.jets).toBeUndefined()
})

test('R2: the dart on dry ground leaves that ring where it stopped, gone on its eighth frame', { tag: '@nodata' }, () => {
  const events = fieldShot(MEDIC_DART)
  const effects = createEffectField(() => 0)
  // The engine's wiring: `detonated` → the field's `roundOver` (lib/game/engine.ts).
  for (const one of of(events, 'detonated')) effects.roundOver(one.projectile, one.at)
  // exe: 0x432862, 0x432889, 0x4328A8 — Detonate reads the place as whole numbers.
  const spot = burstPoint(of(events, 'roundGrounded')[0].at)
  // exe: effects/stages.md — a stage of `when` 0 goes off on the effect's first tick.
  effects.update(FRAME_SECONDS)
  expect(effects.rings()).toBe(1)
  // exe: weapons/fire/water-skip.md, 0x434D73 — the effect is put down at the
  // dart's own x, y and z (0x487AD0's packed x | y << 16 and z), lift 0.
  const [ring] = carried(effects.all()).rings
  expect(ring).toMatchObject({ x: spot.x, y: spot.y, z: spot.z })
  // exe: effects/child-first-update.md, § The two cases — the effect is the last
  // object, so its frame-1 ring is drawn at its birth values, age 0, and stepped
  // from frame 2 on.
  expect(ring).toMatchObject({ radius: 0, width: 0, age: 0 })
  // exe: effects/ring.md, 0x48a840 — the age steps 16 a frame and the ring dies
  // at 100: alive through its seventh frame (96), gone on its eighth (112).
  for (let frame = 2; frame <= 7; frame++) effects.update(FRAME_SECONDS)
  expect(effects.rings()).toBe(1)
  effects.update(FRAME_SECONDS)
  expect(effects.rings()).toBe(0)
})
