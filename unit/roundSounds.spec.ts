// PHASE 002 (audio) — A GUN'S ROUND ARRIVING (#1563): on the ground, on what stands on
// it, and in a pig. From the trigger to what `Sound::Play` is asked for. Pure, no
// Electron. What is heard of a round that goes into two things in one step is in
// `bodyAndGround.spec.ts`, and of a flame's end in `roundFlight.spec.ts`.
//
// Read in `weapons/fire/hit-by-projectile.md` § The sounds and `anim/moment-sounds.md`
// § The grenade's bounce (the disasm repo). Indices of Audio/sfxday.srl: 27 I_BUILD,
// 28 I_BULIT1, 87 P_SNORT1.

import { expect, test } from '@playwright/test'

import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { die } from '../src/lib/game/health'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { projectileOf, roundsOf } from '../src/lib/game/projectile'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { Place } from '../src/renderer/src/audio/ears'
import type { Ask, From } from '../src/renderer/src/audio/ears'
import { terrain } from './fixture'
import { earsThat } from './listening'
import { block, fieldOf } from './roundWorld'

const SHOTGUNS = [12, 13]
const FLAME_THROWER = 14
const ROCKET = 15
const MEDIC_DART = 17
const TRANQUILLISER_DART = 18
const MOUNTED_GUN = 45
const MOUNTED_FLAME = 46
/** Every gun whose round is heard on the ground: kinds 12..19, 44 and 54, and 36. */
const SOUNDING = [6, 7, 8, 9, 10, 11, ...SHOTGUNS, MEDIC_DART, TRANQUILLISER_DART, MOUNTED_GUN]
const DOWN = -AIM_UNITS / 8

const pigAt = (id: number, z: number, health = 100): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health,
    carrying: [],
    holding: null,
    position: { x: 0, y: 0, z },
    body: NO_BODY,
    heading: 0,
    pigClass: 0,
    record: 0,
    gone: false,
    drop: null
  }) as unknown as Pig

interface Heard extends Ask {
  from: From
}

/** One press of `skill` along +z, its rounds flown to their ends: the events, and what
 * the round's own arms have played — the report, the squeal and a flame's end apart. */
function shoot(skill: number, aim: number, pigs: Pig[] = [], obstacles: Obstruction = NO_OBSTACLES): { events: BattleEvent[]; heard: Heard[] } {
  const events: BattleEvent[] = []
  const shooter = { ...pigAt(99, 0), holding: skill }
  const bullets = createBullets(
    {
      pigs: () => pigs,
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles,
      mines: { tread: () => false },
      pose: { boneToWorld: () => ({ x: 0, y: -160, z: 0 }) },
      // No jitter: every pellet on the sights' own line.
      random: () => 0.5
    },
    (event) => events.push(event)
  )
  expect(bullets.fire(shooter, aim)).toBe(true)
  for (let frame = 0; frame < 1000 && bullets.busy(); frame++) bullets.update(FRAME_SECONDS)
  expect(bullets.busy()).toBe(false)
  const heard: Heard[] = []
  const audio = createBattleAudio(earsThat((ask, from) => void heard.push({ ...ask, from })))
  for (const event of events) audio.listen(event)
  return { events, heard: heard.filter(({ sound }) => ['I_BUILD', 'I_BULIT1', 'P_SNORT1'].includes(sound)) }
}

const names = (heard: readonly Heard[]): string[] => heard.map(({ sound }) => sound)

test('R1 WHEN a round ends on the ground THEN I_BULIT1 at 100/100 where it ended, once a round', { tag: '@nodata' }, () => {
  for (const skill of SOUNDING) {
    const { events, heard } = shoot(skill, DOWN)
    const ends = events.flatMap((event) => (event.kind === 'shotLanded' ? [event.at] : []))
    expect(ends.length, `skill ${skill}`).toBeGreaterThan(0)
    // exe: 0x4380FC — sound 0x1C at 100, pitch 100, at the contact, for the kinds the
    // map 0x4381C4 sends there.
    expect(heard, `skill ${skill}`).toEqual(
      ends.map((from) => ({ sound: 'I_BULIT1', volume: 100, pitch: 100, place: Place.Point, from }))
    )
  }
})

test('R1 …and a flame and the 15 ROCKET have none there', { tag: '@nodata' }, () => {
  // exe: bytes 11, 33 and 34 of 0x4381C4 — no sound of the contact's own.
  for (const skill of [FLAME_THROWER, MOUNTED_FLAME, ROCKET]) {
    const { events, heard } = shoot(skill, DOWN)
    expect(events.some((event) => event.kind === 'shotLanded' && event.hit === 'hard'), `skill ${skill}`).toBe(true)
    expect(heard, `skill ${skill}`).toEqual([])
  }
})

test('R1 UNCHANGED: a round on what stands on the ground is I_BUILD at 100/100', { tag: '@nodata' }, () => {
  const wall = fieldOf(block(5, { x: [-200, 200], y: [-400, 0], z: [600, 1000] }))
  const { heard } = shoot(7, 0, [], wall)
  // exe: 0x438371 — sound 0x1B at 100, pitch 100.
  expect(heard).toMatchObject([{ sound: 'I_BUILD', volume: 100, pitch: 100 }])
})

test('R2, R3 WHEN a round lands in a pig THEN P_SNORT1 at 100/100 and I_BULIT1 at a pitch of 0 to 7, rolled each time', { tag: '@nodata' }, () => {
  const pitches = new Set<number>()
  for (let shot = 0; shot < 300; shot++) {
    const { events, heard } = shoot(7, 0, [pigAt(1, 600)])
    const [from] = events.flatMap((event) => (event.kind === 'shotLanded' ? [event.at] : []))
    // exe: 0x47890C — sound 0x57 at 100, pitch 100; 0x478925..0x478939 — 0x1C at 100,
    // pitch rand & 7; neither has an object: a point on the ring.
    const at = { volume: 100, place: Place.Point, from }
    expect(heard).toEqual([
      { sound: 'P_SNORT1', pitch: 100, ...at },
      { sound: 'I_BULIT1', pitch: heard[1].pitch, ...at }
    ])
    pitches.add(heard[1].pitch)
  }
  expect([...pitches].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7])
})

test('R2 …in a dead one still lying too', { tag: '@nodata' }, () => {
  const corpse = pigAt(1, 600)
  die(corpse)
  const events: BattleEvent[] = []
  const bullets = createBullets(
    {
      pigs: () => [corpse],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      mines: { tread: () => false },
      pose: { boneToWorld: () => null },
      random: () => 0.5,
      dead: { lying: () => true, revive: () => {} }
    } as unknown as Parameters<typeof createBullets>[0],
    (event) => events.push(event)
  )
  expect(bullets.release(7, { x: 0, y: -160, z: 0 }, 0, 0, undefined)).toBe(true)
  for (let frame = 0; frame < 100 && bullets.busy(); frame++) bullets.update(FRAME_SECONDS)
  // exe: 0x4788EC..0x478939 — the arm asks nothing of the pig's state.
  expect(events.map(({ kind }) => kind)).toEqual(expect.arrayContaining(['squealed', 'roundInPig']))
})

test('R4 WHEN a shotgun lands all ten pellets in a pig THEN the first alone is heard, in each pig', { tag: '@nodata' }, () => {
  for (const skill of SHOTGUNS) {
    const pig = pigAt(1, 600)
    const { events, heard } = shoot(skill, 0, [pig])
    expect(events.filter((event) => event.kind === 'hit'), `skill ${skill}`).toHaveLength(10)
    // exe: 0x4788CF..0x4788EA — kinds 18 and 19 pass both with the counter over 0.
    expect(names(heard), `skill ${skill}`).toEqual(['P_SNORT1', 'I_BULIT1'])
  }
})

test('R4, R5 every other kind is heard each time, an absorbed round too: machine guns, flames, the tranquilliser dart', { tag: '@nodata' }, () => {
  for (const skill of [9, 10, FLAME_THROWER, MOUNTED_GUN, MOUNTED_FLAME, TRANQUILLISER_DART]) {
    const { events, heard } = shoot(skill, 0, [pigAt(1, 600, 1000)])
    const landed = events.filter((event) => event.kind === 'hit').length
    const row = projectileOf(skill)
    const rounds = row === null ? 0 : roundsOf(row)
    expect(landed, `skill ${skill}`).toBe(skill === TRANQUILLISER_DART ? 1 : rounds)
    // exe: 0x47890C, 0x478939 — no test of the counter but a shotgun's.
    expect(names(heard), `skill ${skill}`).toEqual(Array.from({ length: landed }, () => ['P_SNORT1', 'I_BULIT1']).flat())
  }
})

test('R5 WHEN a medic dart lands in a pig THEN neither is heard', { tag: '@nodata' }, () => {
  expect(projectileOf(MEDIC_DART)?.kind).toBe(36)
  const { events, heard } = shoot(MEDIC_DART, 0, [pigAt(1, 600, 50)])
  expect(events.some((event) => event.kind === 'healed')).toBe(true)
  // exe: 0x47880C — the heal arm jumps past both.
  expect(heard).toEqual([])
})
