// PHASE 002 (domain) — A GUN'S ROUND PAST ITS LIFE: it flies straight for its
// life, then falls under plain gravity until something ends it; the two flame
// throwers' flames go out there instead, with FT_GRASS. Pure, no Electron.
//
// Read in `weapons/fire/past-its-life.md` (the disasm repo). A dart's flight is
// unit/dart.spec.ts's.

import { test, expect } from '@playwright/test'

import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import { createBullets, SHOT_SHOVE } from '../src/lib/game/bullets'
import { burstPoint } from '../src/lib/game/burstPoint'
import type { Bullets, BulletWorld } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { projectileOf } from '../src/lib/game/projectile'
import type { Shot } from '../src/lib/game/projectile'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { Velocity } from '../src/lib/game/tumble'
import { TILE_WATER } from '../src/lib/formats/pmg'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { earsThat, noted } from './listening'
import type { Noted } from './listening'

const PISTOL = 6
const RIFLE = 7
const SNIPER_RIFLE = 11
const FLAME_THROWER = 14
const ROCKET = 15
const PILLBOX_M_GUN = 45
const PILLBOX_FLAME = 46
const FLAMES = [FLAME_THROWER, PILLBOX_FLAME]

/** Every gun of the hand and the pillbox whose round falls past its life, with
 * the life the switch at 0x4320D5 gives its kind.
 * exe: weapons/fire/past-its-life.md. */
const LIVES: readonly (readonly [skill: number, life: number])[] = [
  [PISTOL, 20],
  [RIFLE, 30],
  [8, 30],
  [9, 25],
  [10, 25],
  [SNIPER_RIFLE, 90],
  [12, 15],
  [13, 15],
  // exe: 0x432112, kind 44.
  [PILLBOX_M_GUN, 80]
]
/** exe: 0x4AA0EC — plain gravity, 10 a frame squared. */
const GRAVITY = 10
/** exe: 0x4320E2, kinds 23 and 45 — a flame's life. */
const FLAME_LIFE = 20

const UP = AIM_UNITS / 4
const LEVEL = 0

/** Flat dry ground at 0, and flat open water. */
const FIELD = terrain(() => 0)
const POND = terrain(() => 0, () => ({ type: TILE_WATER | 4 }))
/** Flat ground so far down that a level round is still in the air at its life
 * and well past it. */
const LOW = terrain(() => -3000)

const pigAt = (at: Point, id: number): Pig =>
  ({
    id,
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

interface Rig {
  bullets: Bullets
  events: BattleEvent[]
  knocks: Velocity[]
  /** Let one round go, as a barrel at `at` looses it, and hand it back. */
  loose: (skill: number, at: Point, aim: number, heading?: number) => Shot
}

function rig(query: TerrainQuery, more: Partial<BulletWorld> = {}): Rig {
  const events: BattleEvent[] = []
  const knocks: Velocity[] = []
  const bullets = createBullets(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      pose: { boneToWorld: () => null },
      random: () => 0.5,
      knock: { moving: () => ({ vx: 0, vy: 0, vz: 0 }), fling: (_pig, velocity) => void knocks.push(velocity) },
      ...more
    },
    (event) => events.push(event)
  )
  const loose = (skill: number, at: Point, aim: number, heading = 0): Shot => {
    expect(bullets.release(skill, at, heading, aim, undefined)).toBe(true)
    const [shot] = bullets.live()
    return shot
  }
  return { bullets, events, knocks, loose }
}

const of = <K extends BattleEvent['kind']>(events: BattleEvent[], kind: K): Extract<BattleEvent, { kind: K }>[] =>
  events.filter((one): one is Extract<BattleEvent, { kind: K }> => one.kind === kind)

/** Twenty seconds in exe frames, far longer than a round can stay up. */
const COMES_DOWN_WITHIN = 500

/** Step exe frames until nothing is in the air, and how many it took. */
function flyOut({ bullets }: Rig): number {
  let frames = 0
  while (bullets.busy()) {
    expect(frames, 'the round came down').toBeLessThan(COMES_DOWN_WITHIN)
    bullets.update(FRAME_SECONDS)
    frames++
  }
  return frames
}

/** A speed of ours as the exe's units a frame. */
const perFrame = (speed: number): number => speed * FRAME_SECONDS

/** What the ear asks the bank for when these events are told. */
function heard(events: BattleEvent[]): Noted[] {
  const played: Noted[] = []
  const audio = createBattleAudio(earsThat((ask) => void played.push(noted(ask))))
  for (const event of events) audio.listen(event)
  return played
}

/** exe: weapons/fire/past-its-life.md, 0x434E1E — sound 14 at 100, pitch 100;
 * index 14 of Audio/sfxday.srl is FT_GRASS. */
const GOING_OUT: Noted = { name: 'FT_GRASS', gain: 1, rate: 1 }
/** exe: 0x47890C, 0x478939 — what a round in a pig sounds. */
const IN_A_PIG = ['P_SNORT1', 'I_BULIT1']

test('R1: a rifle fired straight up does not vanish at its life: it falls back to the ground', { tag: '@nodata' }, () => {
  const range = rig(FIELD)
  const shot = range.loose(RIFLE, { x: 0, y: -160, z: 0 }, UP)
  // The issue's repro. exe: weapons/fire/past-its-life.md, 0x436917 — past its
  // life of 30 the round is handed gravity and state 6 is not set.
  for (let frame = 0; frame < 40; frame++) range.bullets.update(FRAME_SECONDS)
  expect(range.bullets.live()).toEqual([shot])
  expect(of(range.events, 'shotLanded')).toHaveLength(0)
  flyOut(range)
  const [end, ...rest] = of(range.events, 'shotLanded')
  expect(rest).toHaveLength(0)
  // It ends on the ground it was fired from, the way any round ends there.
  expect(end).toMatchObject({ hit: 'hard', ownSound: true })
  expect(end.at.x).toBeCloseTo(0, 6)
  expect(end.at.z).toBeCloseTo(0, 6)
  expect(end.at.y).toBeGreaterThanOrEqual(0)
})

for (const [skill, life] of LIVES) {
  test(`R1: a round of skill ${skill} flies straight for ${life} frames, then drops 10 a frame squared`, { tag: '@nodata' }, () => {
    const range = rig(LOW)
    const shot = range.loose(skill, { x: 0, y: -160, z: -15000 }, LEVEL)
    const speed = perFrame(shot.vz)
    // exe: weapons/fire/past-its-life.md — the life by kind, the switch at
    // 0x4320D5.
    expect(shot.life).toBe(life)
    // exe: 0x4368F5..0x436917 — `age > life`, strictly, so the update that
    // turns gravity on is the one that brings the age to life + 1; the step
    // adds it after the move (0x410EAD), so the frame after that one still
    // moves level.
    for (let frame = 1; frame <= life + 2; frame++) {
      range.bullets.update(FRAME_SECONDS)
      expect(shot.y).toBeCloseTo(-160, 6)
      expect(perFrame(shot.vy)).toBeCloseTo(frame === life + 2 ? GRAVITY : 0, 6)
    }
    let fallen = 0
    for (let frame = 1; frame <= 10; frame++) {
      range.bullets.update(FRAME_SECONDS)
      fallen += GRAVITY * frame
      expect(shot.y + 160).toBeCloseTo(fallen, 4)
      expect(perFrame(shot.vy)).toBeCloseTo(GRAVITY * (frame + 1), 6)
    }
    // exe: 0x410DEA..0x410DF1 — the drag is skipped for a projectile: it keeps
    // every bit of its speed along the ground.
    expect(perFrame(shot.vz)).toBeCloseTo(speed, 6)
    expect(shot.z).toBeCloseTo(-15000 + speed * (life + 12), 3)
  })
}

test('UNCHANGED: the lives of the rows that do not fall like a bullet', { tag: '@nodata' }, () => {
  // exe: weapons/fire/past-its-life.md, the switch at 0x4320D5 — 20 for kinds
  // 23 and 45 (0x4320E2), 30 for the darts' 36 and 54 (0x4320EE), 1000 for the
  // ROCKET's 46 (0x432148). The bullets' lives are asserted above.
  const lives = [FLAME_THROWER, PILLBOX_FLAME, 17, 18, ROCKET].map((skill) => [skill, projectileOf(skill)?.life])
  expect(lives).toEqual([[FLAME_THROWER, 20], [PILLBOX_FLAME, 20], [17, 30], [18, 30], [ROCKET, 1000]])
})

test('R1: gravity lands on the exe\'s frames whatever the battle\'s step', { tag: '@nodata' }, () => {
  const whole = rig(LOW)
  const cut = rig(LOW)
  const one = whole.loose(RIFLE, { x: 0, y: -160, z: -15000 }, LEVEL)
  const other = cut.loose(RIFLE, { x: 0, y: -160, z: -15000 }, LEVEL)
  for (let frame = 0; frame < 45; frame++) whole.bullets.update(FRAME_SECONDS)
  // 45 frames of 1/25 s are 108 steps of 1/60 s.
  for (let step = 0; step < 108; step++) cut.bullets.update(1 / 60)
  expect(other.y).toBeCloseTo(one.y, 4)
  expect(other.z).toBeCloseTo(one.z, 4)
  expect(other.vy).toBeCloseTo(one.vy, 6)
})

test('R1: a round falling on a pig hurts it, and knocks it along the line it was fired on', { tag: '@nodata' }, () => {
  // Where a level rifle round is 48 frames out: 14 frames into its drop, going
  // down 150 a frame, 1050 under its muzzle.
  const muzzle: Point = { x: 0, y: -4000, z: -15000 }
  const dry = rig(LOW)
  const probe = dry.loose(RIFLE, muzzle, LEVEL)
  for (let frame = 0; frame < 46; frame++) dry.bullets.update(FRAME_SECONDS)
  expect(probe.y).toBeGreaterThan(muzzle.y + 1000)
  const victim = pigAt({ x: probe.x, y: probe.y + 160, z: probe.z }, 1)
  const range = rig(LOW, { pigs: () => [victim] })
  range.loose(RIFLE, muzzle, LEVEL)
  flyOut(range)
  expect(of(range.events, 'shotLanded').map((one) => one.hit)).toEqual(['flesh'])
  // The contact's own result: the rifle's row, as at any other age.
  expect(of(range.events, 'damaged').map((one) => one.pig)).toEqual([victim.id])
  // exe: weapons/fire/hit-by-projectile.md, 0x478AA1 — 48 a frame along
  // [proj+0x90] and [proj+0x94], the pitch and bearing it was launched on
  // (0x432382, 0x432388) and not the way it is falling: level, down +z.
  expect(range.knocks).toHaveLength(1)
  expect(range.knocks[0].vz).toBeCloseTo(SHOT_SHOVE, 5)
  expect(range.knocks[0].vy).toBeCloseTo(0, 5)
})

test('R1: a round falling into water is put out by it', { tag: '@nodata' }, () => {
  const range = rig(POND)
  range.loose(PISTOL, { x: 0, y: -160, z: 0 }, UP)
  flyOut(range)
  // exe: weapons/fire/past-its-life.md — water ends it (0x437D29), with the
  // douse's own result and no other.
  expect(of(range.events, 'shotLanded').map((one) => one.hit)).toEqual(['water'])
  expect(of(range.events, 'doused')).toHaveLength(1)
})

test('R1: a round that leaves the map ends at its edge, on the x and z it had a frame before', { tag: '@nodata' }, () => {
  const range = rig(LOW)
  // From 1000 short of it: 299 a frame is over 15871 on the fourth frame.
  range.loose(RIFLE, { x: 0, y: -160, z: 14871 }, LEVEL)
  expect(flyOut(range)).toBe(4)
  // exe: 0x4360C6..0x43610E — past 15871 it is over; 0x436110..0x43613E — put
  // back on its stored x and z, where it stood a frame before.
  expect(of(range.events, 'shotLanded')).toEqual([
    { kind: 'shotLanded', at: { x: 0, y: -160, z: 14871 + 3 * 299 }, hit: 'air', ownSound: false }
  ])
  // …and it plays nothing.
  expect(heard(range.events)).toEqual([])
})

test('R1: every gun\'s round comes to an end, straight up, steeply and level, on the way out and back', { tag: '@nodata' }, () => {
  for (const skill of [...LIVES.map(([one]) => one), ROCKET, ...FLAMES]) {
    for (const aim of [UP, AIM_UNITS / 6, AIM_UNITS / 12, LEVEL]) {
      for (const query of [FIELD, POND, LOW]) {
        const range = rig(query)
        range.loose(skill, { x: 0, y: -160, z: 0 }, aim)
        flyOut(range)
        expect(of(range.events, 'shotLanded'), `skill ${skill}, aim ${aim}`).toHaveLength(1)
      }
    }
  }
})

test('R1: at the top of the world a bullet is held and falls back; the 15 ROCKET is over', { tag: '@nodata' }, () => {
  // exe: 0x435F6A..0x435F7C — a height over 31766 is put at 31766.
  const top = -31766
  const range = rig(FIELD)
  const shot = range.loose(SNIPER_RIFLE, { x: 0, y: top + 1000, z: 0 }, UP)
  for (let frame = 0; frame < 20; frame++) range.bullets.update(FRAME_SECONDS)
  expect(shot.y).toBeCloseTo(top, 6)
  flyOut(range)
  expect(of(range.events, 'shotLanded').map((one) => one.hit)).toEqual(['hard'])
  // exe: 0x435F85 — kind 0x2E at that height is finished there. Its blast is
  // senyaak/pigs-of-worldwar#899's.
  const rocket = rig(FIELD)
  rocket.loose(ROCKET, { x: 0, y: top + 1000, z: 0 }, UP)
  flyOut(rocket)
  const [end] = of(rocket.events, 'shotLanded')
  expect(end.hit).toBe('air')
  expect(end.at.y).toBeCloseTo(top, 6)
})

for (const skill of FLAMES) {
  test(`R2: a flame of skill ${skill} goes out past its life of 20 frames, with FT_GRASS and nothing else`, { tag: '@nodata' }, () => {
    expect(projectileOf(skill)?.life).toBe(FLAME_LIFE)
    const range = rig(LOW)
    const shot = range.loose(skill, { x: 0, y: -160, z: 0 }, LEVEL)
    const speed = perFrame(shot.vz)
    // exe: 0x4368F5..0x436925 — state 6 on the update that takes its age past
    // its life, its 21st.
    expect(flyOut(range)).toBe(FLAME_LIFE + 1)
    const [out] = of(range.events, 'flameOut')
    expect(out.at.z).toBeCloseTo(speed * (FLAME_LIFE + 1), 3)
    // It never fell: it went out before gravity could be added.
    expect(out.at.y).toBeCloseTo(-160, 6)
    // exe: 0x434E1E — the sound at the flame, and no effect; then the tail every
    // destructor runs into, which marks the ground (effects/blast-scorch.md § Kind
    // by kind, 0x4358E5).
    expect(range.events.filter((event) => event.kind !== 'detonated')).toEqual([
      { kind: 'shotLanded', at: out.at, hit: 'air', ownSound: true },
      { kind: 'flameOut', at: out.at }
    ])
    expect(of(range.events, 'detonated')).toEqual([
      expect.objectContaining({ at: burstPoint(out.at), damage: skill === 14 ? 768 : 512 })
    ])
    expect(heard(range.events)).toEqual([GOING_OUT])
  })

  test(`R2a: a flame of skill ${skill} on the ground, a wall, a laid mine or a droplet makes the same end`, { tag: '@nodata' }, () => {
    const from: Point = { x: 0, y: -160, z: 0 }
    const wall = { id: 7, name: 'PILLBOX', shape: SHAPE_BOX, x: 0, y: 160, z: 900, yaw: 0, box: { x: 640, y: 384, z: 384 }, contents: null } as unknown as MapObject
    const ends: [string, Rig, number][] = [
      // exe: 0x437F31 — the ground; bytes 11 and 33 of the map 0x4381C4 are 6,
      // no sound of the contact's own.
      ['the ground', rig(FIELD), -AIM_UNITS / 32],
      // exe: 0x438462..0x43847B — a body, bytes 11 and 33 of 0x43856C likewise.
      ['a wall', rig(LOW, { obstacles: new ObstacleField([wall]) }), LEVEL],
      // exe: 0x438429 → 0x43845C — a laid mine, kinds 38..41.
      ['a laid mine', rig(LOW, { laid: () => [{ x: 0, y: -160 + 32, z: 900 }] }), LEVEL],
      // exe: 0x43841E → 0x43845C — a fire-rain droplet, kind 21.
      ['a droplet', rig(LOW, { droplets: () => [{ sphere: { x: 0, y: -160, z: 900 }, radius: 128 }] }), LEVEL]
    ]
    for (const [what, range, aim] of ends) {
      range.loose(skill, from, aim)
      expect(flyOut(range), what).toBeLessThan(FLAME_LIFE)
      const [end] = of(range.events, 'shotLanded')
      expect(end, what).toMatchObject({ hit: 'hard', ownSound: true })
      expect(of(range.events, 'flameOut'), what).toEqual([{ kind: 'flameOut', at: end.at }])
      // exe: 0x434E1E — sound 14 at 100/100 and no effect.
      expect(heard(range.events), what).toEqual([GOING_OUT])
    }
  })

  test(`R2a: a flame of skill ${skill} on a pig is heard beside the round in the pig`, { tag: '@nodata' }, () => {
    const victim = pigAt({ x: 0, y: 0, z: 900 }, 1)
    const range = rig(FIELD, { pigs: () => [victim] })
    range.loose(skill, { x: 0, y: -160, z: 0 }, LEVEL)
    flyOut(range)
    const [end] = of(range.events, 'shotLanded')
    expect(end).toMatchObject({ hit: 'flesh', ownSound: false })
    // exe: 0x43847B — a pig ends it in the same arm 0x434E1E.
    expect(of(range.events, 'flameOut')).toEqual([{ kind: 'flameOut', at: end.at }])
    // exe: 0x47890C, 0x478939 — the pig's own routine sounds every round that lands
    // in it, a flame's included.
    const told = heard(range.events.filter((one) => one.kind === 'shotLanded' || one.kind === 'roundInPig' || one.kind === 'flameOut'))
    expect(told.map((one) => one.name)).toEqual([...IN_A_PIG, GOING_OUT.name])
    // It still burns the pig.
    expect(of(range.events, 'scorched').map((one) => one.pig)).toEqual([victim.id])
  })

  test(`R2a: a flame of skill ${skill} put out by water does not make that end`, { tag: '@nodata' }, () => {
    const range = rig(POND)
    range.loose(skill, { x: 0, y: -160, z: 0 }, -AIM_UNITS / 32)
    flyOut(range)
    // exe: 0x4328C1..0x4328C9 — the douse's quiet flag passes the destructor's
    // arms.
    expect(of(range.events, 'shotLanded').map((one) => one.hit)).toEqual(['water'])
    expect(of(range.events, 'flameOut')).toHaveLength(0)
    expect(heard(range.events).map((one) => one.name)).not.toContain(GOING_OUT.name)
  })

  test(`R2a: a flame of skill ${skill} makes the same end at the map's edge`, { tag: '@nodata' }, () => {
    const range = rig(LOW)
    range.loose(skill, { x: 0, y: -160, z: 15500 }, LEVEL)
    expect(flyOut(range)).toBeLessThan(FLAME_LIFE)
    // exe: 0x436110..0x43614C — the round is put back inside and finished at
    // once, with no state 6, and so in the same arm.
    expect(of(range.events, 'flameOut')).toHaveLength(1)
    expect(heard(range.events)).toEqual([GOING_OUT])
  })
}
