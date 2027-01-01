// PHASE 002 (domain) — THE PUFF A ROUND LEAVES WHERE IT ENDS (#1017): effect 0x3F for a
// gun's bullet, a pellet and a dart, 0x40 for the 11 SNIPER RIFLE's, none for 10 MACHINE
// GUN's and 13 SUPER SHOTGUN's, and none for any the water put out. On the ground, on a
// body and at the map's edge alike. Pure, no Electron.
//
// `weapons/round-arms.md`, `weapons/fire/past-its-life.md` § Kind by kind and
// `effects/rows.md` § Row 17 and § Row 18 (the disasm repo).

import { test, expect } from '@playwright/test'

import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import { createEffectField } from '../src/lib/game/effectField'
import type { EffectField } from '../src/lib/game/effectField'
import { ROUND_EFFECT, SNIPER_ROUND_EFFECT } from '../src/lib/game/effects'
import type { HitEffect } from '../src/lib/game/effects'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { NO_POSE } from '../src/lib/game/pose'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { terrain } from './fixture'

const MEDIC_DART = 17
const TRANQUILLISER_DART = 18
const DARTS = [MEDIC_DART, TRANQUILLISER_DART]
const SNIPER_RIFLE = 11

/** exe: weapons/round-arms.md — the arm 0x434D73, kinds 12, 13, 14, 16, 18, 44. */
const GUNS = [6, 7, 8, 9, 12, 45]
/** exe: weapons/round-arms.md — the arm 0x434DEB, kinds 17 and 19: no effect. */
const PUFFLESS = [10, 13]

/** Flat dry ground at 0, flat open water, and ground out of a level round's reach. */
const FIELD = terrain(() => 0)
const POND = terrain(() => 0, () => ({ type: TILE_WATER | 4 }))
const LOW = terrain(() => -3000)

const LEVEL = 0
/** Down at 22.5 degrees. */
const DOWN = -AIM_UNITS / 16

const pigAt = (at: Point): Pig =>
  ({
    id: 2,
    name: 'GRUNT',
    index: 0,
    health: 100,
    carrying: [],
    holding: null,
    position: { ...at },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

const shooterOf = (skill: number): Pig => ({ ...pigAt({ x: 0, y: 0, z: 0 }), id: 1, holding: skill })

interface Ended {
  events: BattleEvent[]
  field: EffectField
  /** Where the round stood after each step it flew. */
  way: Point[]
}

/** Loose one round of `skill` and step it, a frame at a time, until it is over, with the
 * engine's own wiring of its end to the effects (lib/game/engine.ts): `detonated` in, a
 * puff out. A dart is FIRED, which alone gives it a dart's flight (lib/game/dart.ts);
 * a gun's round is let go by itself, one of its volley or burst. */
function shoot(
  skill: number,
  at: Point,
  aim: number,
  query: TerrainQuery,
  pigs: Pig[] = [],
  step: number = FRAME_SECONDS
): Ended {
  const events: BattleEvent[] = []
  const field = createEffectField(() => 0)
  const bullets = createBullets(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false },
      pose: { ...NO_POSE, boneToWorld: () => ({ ...at }) },
      random: () => 0.5
    },
    (event) => {
      events.push(event)
      if (event.kind === 'detonated') field.roundOver(event.projectile, event.at)
    }
  )
  const gone = DARTS.includes(skill) ? bullets.fire(shooterOf(skill), aim) : bullets.release(skill, at, 0, aim, undefined)
  expect(gone).toBe(true)
  const way = [{ ...at }]
  for (let frame = 0; bullets.live().length > 0; frame++) {
    expect(frame, `skill ${skill} never ended`).toBeLessThan(500)
    const [shot] = bullets.live()
    bullets.update(step)
    way.push({ x: shot.x, y: shot.y, z: shot.z })
  }
  return { events, field, way }
}

const ended = (events: BattleEvent[]): Extract<BattleEvent, { kind: 'shotLanded' }>[] =>
  events.flatMap((one) => (one.kind === 'shotLanded' ? [one] : []))

/** The rows of what is up, and where it stands. */
const puffs = (field: EffectField): { row: HitEffect | null; at: Point }[] => field.all().map(({ row, at }) => ({ row, at }))

/** The one puff of `row` that is up stands at `place`, in whole numbers, to the one a
 * sine off the exe's table may make of it. */
const expectPuff = (field: EffectField, row: HitEffect, place: Point, label: string): void => {
  const up = puffs(field)
  expect(up.map((one) => one.row), label).toEqual([row])
  const [{ at }] = up
  for (const axis of ['x', 'y', 'z'] as const) {
    expect(Number.isInteger(at[axis]), `${label}, ${axis} whole`).toBe(true)
    expect(Math.abs(at[axis] - place[axis]), `${label}, ${axis} ${at[axis]}`).toBeLessThanOrEqual(1)
  }
}

const FROM: Point = { x: 0.6, y: -160, z: 0.6 }
/** Two and a bit frames off, in the way of a level round. */
const TARGET: Point = { x: 0, y: 0, z: 700 }
/** 1000 short of the edge: a round of 299 a frame is past 15871 on its fourth frame. */
const NEAR_THE_EDGE: Point = { x: 0, y: -160, z: 14871 }

// exe: weapons/fire/blast-push-projectile.md § When it runs (0x4A8945, 0x4A8955, 0x4A8990)
// and movement/sweep-point-mover.md § How the fine walk steps it: the destructor reads the
// place (0x432862..0x4328A8) where the step that found the contact put the round, a whole
// frame of 299 on (0x4C2030's rows), and no one puts a point back.
/** Its second frame's end, down at 22.5 degrees: 2 x 299 x cos, and -160 + 2 x 299 x sin. */
const UNDER_THE_GROUND: Point = { x: 0, y: 69, z: 553 }
/** Its third frame's end, level, the pig's near face being 620 off: 3 x 299. */
const BEHIND_THE_PIG: Point = { x: 0, y: -160, z: 897 }
/** exe: 0x436110..0x43613E: the third frame's end again, the fourth being past the edge. */
const INSIDE_THE_EDGE: Point = { x: 0, y: -160, z: 14871 + 3 * 299 }

/** A round's three ends but the water, what the exe calls each, and where its puff is. */
const ENDS: { where: string; hit: string; place: Point; end: (skill: number) => Ended }[] = [
  // exe: 0x437F31 — dry ground.
  { where: 'the ground', hit: 'hard', place: UNDER_THE_GROUND, end: (skill) => shoot(skill, FROM, DOWN, FIELD) },
  // exe: 0x438462 — any body, a pig among them, in the update that finds the contact.
  { where: 'a pig', hit: 'flesh', place: BEHIND_THE_PIG, end: (skill) => shoot(skill, FROM, LEVEL, FIELD, [pigAt(TARGET)]) },
  // exe: 0x436110..0x43614C — past the edge, finished in the same update.
  { where: "the map's edge", hit: 'air', place: INSIDE_THE_EDGE, end: (skill) => shoot(skill, NEAR_THE_EDGE, LEVEL, LOW) }
]

for (const { where, hit, place, end } of ENDS) {
  test(`#1017 R1, R3, R4: a gun's round or a dart that ends at ${where} leaves effect 0x3F where its frame ended`, { tag: '@nodata' }, () => {
    for (const skill of [...GUNS, ...DARTS]) {
      const { events, field } = end(skill)
      expect(ended(events).map((one) => one.hit), `skill ${skill}`).toEqual([hit])
      // exe: weapons/round-arms.md, 0x434D73, 0x434D93..0x434DDB — one effect, 0x3F, at
      // the round's own place, whole (0x432862, 0x432889, 0x4328A8).
      expectPuff(field, ROUND_EFFECT, place, `skill ${skill}`)
    }
  })

  test(`#1017 R2: an 11 SNIPER RIFLE round that ends at ${where} leaves effect 0x40 where its frame ended`, { tag: '@nodata' }, () => {
    const { events, field } = end(SNIPER_RIFLE)
    expect(ended(events).map((one) => one.hit)).toEqual([hit])
    // exe: weapons/round-arms.md, 0x434DA2, 0x434DCD.
    expectPuff(field, SNIPER_ROUND_EFFECT, place, 'skill 11')
  })

  test(`#1017 UNCHANGED: a round of 10 or 13 that ends at ${where} leaves none`, { tag: '@nodata' }, () => {
    for (const skill of PUFFLESS) {
      const { events, field } = end(skill)
      expect(ended(events).map((one) => one.hit), `skill ${skill}`).toEqual([hit])
      // exe: weapons/round-arms.md, 0x434DEB.
      expect(puffs(field), `skill ${skill}`).toEqual([])
    }
  })
}

test('#1017 R4: at the edge it stands on the x and z of the frame before', { tag: '@nodata' }, () => {
  // exe: 0x436110..0x43613E — the stored x and z; 299 a frame (0x4C2030's rows), three
  // frames short of the one that took it over.
  for (const skill of [...GUNS, ...DARTS, SNIPER_RIFLE]) {
    const { field, way } = shoot(skill, NEAR_THE_EDGE, LEVEL, LOW)
    expect(way, `skill ${skill}`).toHaveLength(5)
    const [{ at }] = puffs(field)
    expect(at.x, `skill ${skill}`).toBe(0)
    expect(at.y, `skill ${skill}`).toBe(-160)
    expect(Math.abs(at.z - (14871 + 3 * 299)), `skill ${skill}`).toBeLessThanOrEqual(1)
  }
})

test('#1017 R1, R3: a battle stepped finer than a frame puts it in the same place', { tag: '@nodata' }, () => {
  for (const skill of [...GUNS, ...DARTS]) {
    const ground = shoot(skill, FROM, DOWN, FIELD, [], 1 / 60)
    expectPuff(ground.field, ROUND_EFFECT, UNDER_THE_GROUND, `skill ${skill}, the ground`)
    const pig = shoot(skill, FROM, LEVEL, FIELD, [pigAt(TARGET)], 1 / 60)
    expectPuff(pig.field, ROUND_EFFECT, BEHIND_THE_PIG, `skill ${skill}, a pig`)
  }
})

test('#1017 R3: a dart that meets the ground and a pig in one frame leaves it at that frame\'s end', { tag: '@nodata' }, () => {
  // A pig sunk 150 into the ground, its box from z 420: the dart crosses the ground at
  // z 387 and is in the box before its frame ends. The ground's response turns its
  // velocity there, and never moves it (weapons/fire/static-contact-response.md, 0x414480).
  for (const skill of DARTS) {
    const { events, field } = shoot(skill, FROM, DOWN, FIELD, [pigAt({ x: 0, y: 150, z: 500 })])
    expect(ended(events).map(({ hit, body }) => ({ hit, body })), `skill ${skill}`).toEqual([{ hit: 'hard', body: 'flesh' }])
    expectPuff(field, ROUND_EFFECT, UNDER_THE_GROUND, `skill ${skill}`)
  }
})

test('#1017 R1, R3, R4: a frame that met something and ends past the edge puts it back too', { tag: '@nodata' }, () => {
  // exe: 0x43600D..0x43601E — the edge is asked in every state but 0 and 5, the spent
  // round's 6 among them, before the destructor.
  for (const skill of [...GUNS, ...DARTS]) {
    const pig = shoot(skill, NEAR_THE_EDGE, LEVEL, LOW, [pigAt({ x: 0, y: 0, z: 15890 })])
    expect(ended(pig.events).map((one) => one.hit), `skill ${skill}`).toEqual(['flesh'])
    expectPuff(pig.field, ROUND_EFFECT, INSIDE_THE_EDGE, `skill ${skill}, a pig`)
    // Its first frame ends at 15400 + 299 x cos = 15676, its second at 15952.
    const ground = shoot(skill, { x: 0, y: -160, z: 15400 }, DOWN, FIELD)
    expect(ended(ground.events).map((one) => one.hit), `skill ${skill}`).toEqual(['hard'])
    expectPuff(ground.field, ROUND_EFFECT, { x: 0, y: 69, z: 15676 }, `skill ${skill}, the ground`)
  }
})

test('#1017 UNCHANGED: a round the water put out leaves none', { tag: '@nodata' }, () => {
  // Straight down, so that the two darts plunge and do not skim.
  for (const skill of [...GUNS, ...DARTS, SNIPER_RIFLE]) {
    const { events, field } = shoot(skill, FROM, -AIM_UNITS / 4, POND)
    expect(ended(events).map((one) => one.hit), `skill ${skill}`).toEqual(['water'])
    // exe: 0x4328C1..0x4328C9 — the quiet flag goes past the arm.
    expect(puffs(field), `skill ${skill}`).toEqual([])
  }
})

test('#1017 R2: effect 0x40 is row 18 — three rings, stages F, G and H, to the number', { tag: '@nodata' }, () => {
  // exe: 0x489075 — id 0x40's Init arm, row 18.
  expect(SNIPER_ROUND_EFFECT).toMatchObject({ id: 0x40, kind: 18 })
  // exe: effects/rows.md § Row 18 (`python effects/row4.py 18`) — when 0, 2 and 3, so on
  // frames 1, 3 and 4; radius 0, growth 40, drift 0, width 0, spread 10, step 8, lift 0.
  const alike = { radius: 0, growth: 40, drift: 0, width: 0, spread: 10, step: 8, lift: 0 }
  expect(SNIPER_ROUND_EFFECT.rings).toEqual([
    { at: 1, colour: [16, 0, 0], ...alike },
    { at: 3, colour: [17, 8, 0], ...alike },
    { at: 4, colour: [21, 20, 6], ...alike }
  ])
  // exe: § Row 18 — A, B, K and L are authored off, D, E, C, I and J hold nothing.
  expect(SNIPER_ROUND_EFFECT.clouds).toBeUndefined()
  expect(SNIPER_ROUND_EFFECT.bursts).toBeUndefined()
  expect(SNIPER_ROUND_EFFECT.jets).toBeUndefined()
})

test('#1017 R2: its rings open one behind another, and no wait counts them', { tag: '@nodata' }, () => {
  const { field } = shoot(SNIPER_RIFLE, FROM, DOWN, FIELD)
  const up: number[] = []
  for (let frame = 1; frame <= 16; frame++) {
    field.update(FRAME_SECONDS)
    up.push(field.rings())
    // exe: turns/aftermath.md § After a death — no wait asks after an effect.
    expect(field.busy(), `frame ${frame}`).toBe(false)
  }
  // exe: effects/ring.md — born on frames 1, 3 and 4, each out on the thirteenth step of
  // its age by 8, past 100. The first, made behind the last object, is first stepped on
  // frame 2; the other two, behind the first ring, on the frame they are made
  // (0x4A896B, effects/child-first-update.md § The two cases).
  expect(up).toEqual([1, 1, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 1, 0])
})
