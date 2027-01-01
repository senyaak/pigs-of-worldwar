// PHASE 002 (domain) — a HARD LANDING costs its flat four. Pure, no Electron.
//
// The exe's shape (lib/game/falling.ts carries the read): only a FLYING body
// is hurt by the ground — thrown, ejected, or a plain fall past the 25-frame
// conversion — and the arrival speed is a GATE at 200 a frame (250 on an
// object's top), never a multiplier: crossing it costs 508/128ths (635 on an
// object), kind 4, per qualifying contact.
// A jump cannot hurt you twice over, and the parachute never comes through
// this code at all (lib/game/dropIn.ts is its own descent).

import { test, expect } from '@playwright/test'

import {
  FALL_GATE,
  FALL_POINTS,
  OBJECT_FALL_GATE,
  OBJECT_FALL_POINTS,
  chargeLanding
} from '../src/lib/game/falling'
import {
  createLocomotion,
  updateLocomotion
} from '../src/lib/game/locomotion'
import { Approach } from '../src/lib/game/approach'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { Pig } from '../src/lib/game/game'
import type { BattleEvent } from '../src/lib/game/events'
import { isDead, die } from '../src/lib/game/health'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { earsThat, noted } from './listening'

const STEP = 1 / 60

const pigAt = (health = 75): Pig =>
  ({
    id: 1,
    name: 'SCOUT',
    index: 0,
    health,
    exertion: 0,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z: 0 },
    body: NO_BODY,
    heading: 0,
    pigClass: 8,
    record: 8,
    gone: false,
    drop: null
  }) as unknown as Pig

/** Drop a state from `height` world units up and run it to the ground,
 * charging every contact the way battle and the tumbles do. */
function fallFrom(
  height: number,
  hurled: boolean,
  pig: Pig,
  heard: BattleEvent[],
  query = terrain(() => 0)
): void {
  const state = createLocomotion(query, 0, 0, 0)
  // The fall's own arithmetic, for a pig the line does not hold: a held one past
  // its height is put back (lib/game/locomotion.ts, `heightHold`).
  state.heldAtLimit = false
  state.y = -height
  state.airborne = { vx: 0, vy: 0, vz: 0, bouncing: hurled, pushIn: null, hurled }
  const emit = (event: BattleEvent): void => void heard.push(event)
  for (let guard = 0; guard < 3000 && state.airborne !== null; guard++) {
    updateLocomotion(state, query, { walk: 0, turn: 0, jump: false }, STEP)
    pig.position = { x: state.x, y: state.y, z: state.z }
    chargeLanding(pig, state, false, emit)
  }
}

test('a THROWN pig slammed down pays the flat four — per hard contact, never scaled', { tag: '@nodata' }, () => {
  const pig = pigAt()
  const heard: BattleEvent[] = []
  // Deep enough to cross the gate: from rest it takes about 4800 units of
  // drop to reach 200 a frame (the integrator's own settle — the same
  // arithmetic the read estimated).
  fallFrom(9000, true, pig, heard)
  const bitten = heard.filter((one) => one.kind === 'damaged')
  expect(bitten.length).toBeGreaterThanOrEqual(1)
  // Every charge is the same flat 508/128 — the speed only gates.
  expect(pig.health).toBeCloseTo(75 - bitten.length * FALL_POINTS, 6)
  expect(bitten[0]).toMatchObject({ amount: 4, pig: pig.id })
})

test('a plain SHORT fall lands free however it arrives — no flying, no bill', { tag: '@nodata' }, () => {
  const pig = pigAt()
  const heard: BattleEvent[] = []
  // Short enough to stay under the 25-frame conversion: the landing is the
  // harmless 0x470910 arm, and the speed never even gets asked.
  fallFrom(900, false, pig, heard)
  expect(pig.health).toBe(75)
  expect(heard.filter((one) => one.kind === 'damaged')).toHaveLength(0)
})

test('…and a plain LONG fall converts mid-air and pays like a thrown one', { tag: '@nodata' }, () => {
  const pig = pigAt()
  const heard: BattleEvent[] = []
  // Deep enough that the drop turns into FLYING before the ground.
  fallFrom(20000, false, pig, heard)
  expect(heard.filter((one) => one.kind === 'damaged').length).toBeGreaterThanOrEqual(1)
  expect(pig.health).toBeLessThan(75)
})

test('the gate is the exe\'s 200 a frame, and under it nothing is owed', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x4aa01e, 0x4aa02c — the speed is truncated, then
  // must be over 0xc8: a whole 201.
  expect(FALL_GATE).toBeCloseTo(fromExeSpeed(201), 6)
  const pig = pigAt()
  const heard: BattleEvent[] = []
  const query = terrain(() => 0)
  const state = createLocomotion(query, 0, 0, 0)
  // A soft flying contact, written the way `fly` writes one.
  state.impact = { speed: fromExeSpeed(200), flying: true, onObject: false, surface: 0 }
  chargeLanding(pig, state, false, (event) => void heard.push(event))
  expect(pig.health).toBe(75)
  expect(state.impact).toBeNull()
})

// ——— what is heard ———

/** One flying contact at `speed` on a tile of type `surface` — or on an
 * object's top over it — charged, and everything it emits played through the real battle audio into
 * a bank that records. */
function slamAt(speed: number, health = 75, onObject = false, dead = false, surface = 7) {
  const pig = pigAt(health)
  if (dead) die(pig)
  const heard: BattleEvent[] = []
  const state = createLocomotion(terrain(() => 0), 0, 0, 0)
  state.impact = { speed, flying: true, onObject, surface }
  chargeLanding(pig, state, false, (event) => void heard.push(event))
  const played: { name: string; gain: number; rate: number }[] = []
  const ears = earsThat((ask) => void played.push(noted(ask)))
  const audio = createBattleAudio(ears)
  for (const event of heard) audio.listen(event)
  // What these specs order is what is HEARD and SHOWN — the landing's sound,
  // the floating number, the thud. `hurt` is neither: it is TakeDamage's arm
  // that cancels an attack (lib/game/health.ts `hurtPig`), which the exe runs
  // inside the same call as the number, so it is left out of the order here.
  const thuds = heard.filter((one) => one.kind === 'thudded')
  return { pig, thuds, heard: heard.map((one) => one.kind).filter((kind) => kind !== 'hurt'), played }
}

const OVER_THE_GATE = fromExeSpeed(201)

test('a landing that hurts plays P_LAND1 at 90, ahead of the damage and the thud', { tag: '@nodata' }, () => {
  const { pig, heard, played } = slamAt(OVER_THE_GATE)
  // exe: movement/falling.md, 0x4aa010 — Sound::Play(0x47, 0x5A, 0x64) at
  // 0x4aa089..0x4aa08f, before the TakeDamage call at 0x4aa0a4; the call site
  // runs the impact handler, the thud's, after it (0x477282, then 0x4772bb).
  expect(heard).toEqual(['slammed', 'damaged', 'thudded'])
  expect(pig.health).toBeLessThan(75)
  // exe: anim/audio-events.md, the bank's indices — 71 (0x47) is P_LAND1.
  expect(played[0]).toEqual({ name: 'P_LAND1', gain: 0.9, rate: 1 })
  expect(played.filter((one) => one.name === 'P_LAND1')).toHaveLength(1)
})

test('a soft landing plays what it played before, and no P_LAND1', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x4aa02c — `jbe` to the ret at 0x4aa0b9 when the
  // speed is not over the gate: no sound, no damage, the arm does nothing.
  const soft = slamAt(fromExeSpeed(200))
  expect(soft.heard).toEqual(['thudded'])
  expect(soft.played.map((one) => one.name)).not.toContain('P_LAND1')
  // …and what it does play is the impact handler's alone, the same as the hard
  // contact's once the arm and the damage are taken out of it
  // (movement/landing.md, 0x4711aa, 0x4711b8).
  const hard = slamAt(OVER_THE_GATE)
  const handler = (played: { name: string }[]): string[] =>
    played.map((one) => one.name).filter((name) => name.startsWith('I_') || name.startsWith('FT_'))
  expect(soft.played.map((one) => one.name)).toEqual(handler(soft.played))
  expect(handler(hard.played)).toEqual(handler(soft.played))
  expect(soft.played[0].name).toBe('I_PICKUP')
})

test('R1 a landing that takes a pig under a point leaves it alive', { tag: '@nodata' }, () => {
  // exe: damage/dying-body.md § No blow kills on the spot, 0x467D1F — the
  // landing is cause 4 (0x4AA0A4), out with the pig alive.
  const { pig, heard } = slamAt(OVER_THE_GATE, 3)
  expect(pig.health).toBeLessThan(1)
  expect(isDead(pig)).toBe(false)
  expect(heard).not.toContain('killed')
})

test('a corpse slammed down makes the noise and pays nothing', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x4aa08f — the sound is played before the arm
  // looks at the body at all (0x4aa094); what spares a corpse is TakeDamage's.
  const { pig, heard, played } = slamAt(OVER_THE_GATE, 0, false, true)
  expect(heard).toEqual(['slammed', 'thudded'])
  expect(pig.health).toBe(0)
  expect(played[0]).toEqual({ name: 'P_LAND1', gain: 0.9, rate: 1 })
})

// ——— the gate on the whole speed ———

test('at 200.5 a frame the landing is soft: the arm cuts the speed to 200 first', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x4aa01e, 0x4aa02c — `[hit+0x14]` is truncated
  // through 0x4ae390 (the FPU set to chop) before the `cmp` with 200, and
  // `jbe` leaves the arm with no sound and no damage.
  const { pig, heard, played } = slamAt(fromExeSpeed(200.5))
  expect(pig.health).toBe(75)
  expect(heard).toEqual(['thudded'])
  expect(played.map((one) => one.name)).not.toContain('P_LAND1')
})

test('at 201 a frame the landing hurts: four points and P_LAND1', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x4aa02c — 201 is over 200; the arm plays 0x47,
  // P_LAND1, at 0x4aa08f and charges `(200 / 50) << 7` through the
  // divide-through-127, 508/128ths (0x4aa032..0x4aa079, 0x4aa0a4).
  const { pig, heard, played } = slamAt(fromExeSpeed(201))
  expect(pig.health).toBeCloseTo(75 - 508 / 128, 6)
  expect(heard).toEqual(['slammed', 'damaged', 'thudded'])
  expect(played.filter((one) => one.name === 'P_LAND1')).toHaveLength(1)
})

// ——— the object hit's gate ———

test('the object hit\'s gate is a whole 251 a frame, and its price 635/128ths', { tag: '@nodata' }, () => {
  // exe: movement/falling.md § The damage arm — the object hit calls the arm
  // (0x477713) with `push 0xfa` (0x47770b); the arm truncates and `jbe`s past
  // at or under it (0x4aa01e, 0x4aa02c), so a whole 251. Its price is
  // `(250 / 50) << 7` through the divide-through-127, 5 · 127 = 635
  // (0x4aa032..0x4aa079).
  expect(OBJECT_FALL_GATE).toBeCloseTo(fromExeSpeed(251), 6)
  expect(OBJECT_FALL_POINTS).toBeCloseTo(635 / 128, 9)
})

test('on an object at 250.5 a frame the landing is soft: no P_LAND1, nothing owed', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x47770b, 0x4aa01e, 0x4aa02c — the object site
  // passes 250, the arm cuts 250.5 to 250, and 250 is not over it. The same
  // speed on the landscape (over 200) would hurt.
  const { pig, heard, played } = slamAt(fromExeSpeed(250.5), 75, true)
  expect(pig.health).toBe(75)
  expect(heard).toEqual(['thudded'])
  expect(played.map((one) => one.name)).not.toContain('P_LAND1')
})

test('on an object at 251 a frame the landing hurts: 635/128ths and P_LAND1', { tag: '@nodata' }, () => {
  // exe: movement/falling.md, 0x477713, 0x4aa08f, 0x4aa0a4 — 251 is over the
  // object site's 250; the arm plays P_LAND1 and charges 635/128ths, kind 4.
  const { pig, heard, played } = slamAt(fromExeSpeed(251), 75, true)
  expect(pig.health).toBeCloseTo(75 - 635 / 128, 6)
  expect(heard).toEqual(['slammed', 'damaged', 'thudded'])
  expect(played.filter((one) => one.name === 'P_LAND1')).toHaveLength(1)
})

// ——— the dry points of a water or a swamp tile ———

for (const [name, type] of [['water', 4], ['swamp', 11]] as const) {
  test(`R1 a flying pig that meets a dry point of a ${name} tile pays nothing, and no P_LAND1`, { tag: '@nodata' }, () => {
    // exe: movement/falling.md, 0x47726C..0x477274 — types 4 and 0xB jump past
    // the damage arm, by the type alone. The tile here has no water bit, so the
    // ground is dry (water/see-through-dry.md, 0x4A6FD6).
    const dry = terrain(() => 0, () => ({ type }))
    expect(dry.isWater(0, 0), 'the fixture is dry').toBe(false)
    for (const [height, hurled] of [[9000, true], [20000, false]] as const) {
      // The same fall on open ground does hurt, so the speed is over the gate.
      const beside: BattleEvent[] = []
      fallFrom(height, hurled, pigAt(), beside)
      expect(beside.map((one) => one.kind)).toContain('slammed')

      const pig = pigAt()
      const heard: BattleEvent[] = []
      fallFrom(height, hurled, pig, heard, dry)
      expect(pig.health).toBe(75)
      const kinds = heard.map((one) => one.kind)
      expect(kinds).not.toContain('slammed')
      expect(kinds).not.toContain('damaged')
      expect(kinds).toContain('thudded')
    }
  })

  test(`R2 …and the rest of that landing on ${name} is the land's: the thud, the dust, the winding, the bounce`, { tag: '@nodata' }, () => {
    // exe: 0x4772BB — the impact handler is called whether the arm was or not,
    // and on a dry point climbs the ordinary ladder (water/see-through-dry.md,
    // 0x470E08..0x470EC7).
    const there = slamAt(OVER_THE_GATE, 75, false, false, type)
    const beside = slamAt(OVER_THE_GATE)
    expect(there.heard).toEqual(['thudded'])
    expect(there.thuds).toEqual(beside.thuds.map((one) => ({ ...one, surface: type })))
    expect(there.thuds[0]).toMatchObject({ dust: true })
    expect(there.pig.exertion).toBe(beside.pig.exertion)
    expect(there.pig.exertion).toBeGreaterThan(0)

    const dry = terrain(() => 0, () => ({ type }))
    const state = createLocomotion(dry, 0, 0, 0)
    state.airborne = { vx: 0, vy: 2 * OVER_THE_GATE, vz: 0, bouncing: true, pushIn: null, hurled: true }
    updateLocomotion(state, dry, { walk: 0, turn: 0, jump: false }, FRAME_SECONDS)
    expect(state.impact).toMatchObject({ flying: true, onObject: false, surface: type })
    chargeLanding(pigAt(), state, false, () => {})
    expect(state.airborne, 'it bounced').not.toBeNull()
  })

  test(`R3 an object's top over a ${name} tile costs what any top does`, { tag: '@nodata' }, () => {
    // exe: movement/falling.md, 0x4776E5..0x477713 — the object's contact asks
    // the object's kind and never the tile's type.
    const { pig, heard } = slamAt(fromExeSpeed(251), 75, true, false, type)
    expect(pig.health).toBeCloseTo(75 - 635 / 128, 6)
    expect(heard).toEqual(['slammed', 'damaged', 'thudded'])

    // The ground and a top in one frame: the top alone is charged.
    const both = pigAt()
    const state = createLocomotion(terrain(() => 0), 0, 0, 0)
    const speed = fromExeSpeed(251)
    state.impact = { speed, flying: true, onObject: false, surface: type }
    state.topImpact = { speed, flying: true, onObject: true, surface: type, approach: Approach.Plunging }
    chargeLanding(both, state, false, () => {})
    expect(both.health).toBeCloseTo(75 - 635 / 128, 6)
  })
}
