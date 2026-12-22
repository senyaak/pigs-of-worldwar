// A HURT PIG INSIDE A BUILDING OR A VEHICLE (#778) — it smokes on, about the
// mount's body and not its own height, and nothing starts a smoke on it in
// there. In a whole headless engine on fixture ground; the smoke of a pig outside
// is unit/hurtSmoke.spec.ts, what a puff looks like unit/hurtPuff.spec.ts.
//
// `[exe]`, the disasm repo: `objects/inside-update.md` § The smoke for a pig
// inside — the update 0x46CB50 runs for a pig in every state (0x4A8982), its
// smoke block 0x46CC0C..0x46CD01 tests no state, the seats 0x4400B0 and 0x49A490
// put the pig's body at the mount's, and a pig inside is in no sweep (0x406A3F).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BodyExtent } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { DROPLET } from '../src/lib/game/grenade'
import { createLocomotion } from '../src/lib/game/locomotion'
import type { Point } from '../src/lib/game/pose'
import { fromExeY } from '../src/lib/game/terrain'
import { terrain, terrainBlocks } from './fixture'

const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * BONE_FLOATS)
}))

/** A pig's body point is half its box's 320 over its feet (0x466F19, 0x479860;
 * lib/game/pigBox.ts). */
const BODY: BodyExtent = { footOffset: 160 }

const GRENADE = 19
const FLAME_THROWER = 14
/** The pillbox's own flame thrower (`weapons/fire/hit-by-projectile.md`). */
const PILLBOX_FLAME = 46

/** Every shipped vehicle record's box is 384 high, a TANK's 640 by 384, and it
 * stands on the ground (measured over the 61 POGs' records). */
const HULL_HIGH = 384
/** A SHELTER record's box, 832 by 384 by 640 (measured the same way). */
const SHELTER_HIGH = 384

/** A mount standing on the ground at (0, 0). */
const mount = (name: 'TANK' | 'SHELTER'): MapObject =>
  ({
    id: 1,
    name,
    x: 0,
    y: (name === 'TANK' ? HULL_HIGH : SHELTER_HIGH) / 2,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: name === 'TANK' ? { x: 640, y: HULL_HIGH, z: 384 } : { x: 832, y: SHELTER_HIGH, z: 640 },
    contents: null,
    fields: []
  }) as unknown as MapObject

type Puff = Extract<BattleEvent, { kind: 'smoked' }>

interface Scene {
  engine: Engine
  pig: Pig
  friend: Pig
  heard: BattleEvent[]
  emit: (event: BattleEvent) => void
  enter: () => void
  step: (count?: number) => void
  puffs: () => Puff[]
  health: number
}

const scene = (name: 'TANK' | 'SHELTER'): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pig', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 600, z: 0, heading: -Math.PI / 2, body: BODY },
      { x: 9000, z: 9000, heading: 0, body: BODY },
      { x: -9000, z: -9000, heading: 0, body: BODY }
    ]
  })
  game.cutTurnStart()
  const [pig, friend] = game.players[0].pigs
  // Enough to live through every round of a volley.
  pig.health = 5000
  const flat = (): number => 0
  const query = terrain(flat)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(flat),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: () => false
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(2)
  return {
    engine,
    pig,
    friend,
    heard,
    emit: bus.emit,
    enter: () => {
      const at = createLocomotion(query, pig.position.x, pig.position.z, pig.heading)
      engine.indoors.seat(pig, engine.indoors.all()[0], at)
    },
    step,
    puffs: () => heard.filter((event): event is Puff => event.kind === 'smoked' && event.pig === pig.id),
    health: pig.health
  }
}

/** exe: effects/hurt-smoke.md, 0x46CC63..0x46CC9E — how far a puff may lie from
 * the body's point: −64..+63 across, −128..+127 up (game space is Y-down, and an
 * exe height comes in through `fromExeY`). */
const boxed = (at: Point, body: Point): boolean =>
  at.x >= body.x - 64 && at.x <= body.x + 63 &&
  at.z >= body.z - 64 && at.z <= body.z + 63 &&
  at.y >= body.y - fromExeY(127) && at.y <= body.y + fromExeY(128)

test.describe('R1 a smoking pig that goes inside smokes on, at the mount', () => {
  for (const [name, up, seat] of [
    // exe: objects/vehicle-collision.md § Setting the hull down, 0x49E720 — a
    // hull's body is half its depth of 192, 96, over the ground it stands on; the
    // seat 0x49A490 writes that body's x, y and z on the pig (0x49A64D..0x49A652).
    ['TANK', 96, '0x49A490'],
    // exe: 0x440179..0x44018D — a building's seat writes the building's own body,
    // the record's stored centre: half its height over the ground here.
    ['SHELTER', SHELTER_HIGH / 2, '0x4400B0']
  ] as const) {
    test(`WHEN it is in a ${name} THEN its puffs rise about the body ${seat} seats it at, until the count is out`, { tag: '@nodata' }, () => {
      const one = scene(name)
      const { engine, pig } = one
      // A long word, so that one frame in sixteen makes enough puffs to see the
      // whole box: 1600 frames, about a hundred of them.
      one.emit({ kind: 'scorched', pig: pig.id, frames: 1600 })
      one.enter()
      // exe: 0x46CCFA — the count goes on falling inside, one a frame of 40 ms
      // (scale/frame-rate.md), so 125 of them are five seconds.
      const left = engine.hurtSmoke.left(pig)
      one.step(5 / STEP_SECONDS)
      expect(engine.hurtSmoke.left(pig)).toBe(left - 125)
      one.step(Math.ceil(((left - 125) * FRAME_SECONDS) / STEP_SECONDS))
      expect(engine.indoors.inside(pig), 'inside the whole time').not.toBeNull()
      expect(engine.hurtSmoke.left(pig)).toBe(0)
      const puffs = one.puffs()
      expect(puffs.length).toBeGreaterThan(50)
      const body = { x: 0, y: -up, z: 0 }
      expect(puffs.filter((puff) => !boxed(puff.at, body))).toEqual([])
      // …which is not where the pig's own height would have them.
      expect(puffs.some((puff) => !boxed(puff.at, { x: 0, y: -BODY.footOffset, z: 0 }))).toBe(true)
      // …and not one more once it is out (0x46CC0C).
      one.step(100)
      expect(one.puffs()).toHaveLength(puffs.length)
    })
  }

  test('WHEN the hull moves THEN the puffs after it come up where the hull now is', { tag: '@nodata' }, () => {
    const one = scene('TANK')
    const { engine, pig, friend } = one
    one.emit({ kind: 'scorched', pig: pig.id, frames: 1600 })
    one.enter()
    one.step(600)
    const before = one.puffs().length
    const tank = engine.indoors.all()[0]
    // Three tiles along and 300 up a hill.
    engine.indoors.driveTo(
      tank,
      { ...tank.box, x: 1536, top: tank.box.top - 300, bottom: tank.box.bottom - 300 },
      [pig, friend]
    )
    one.step(1200)
    const after = one.puffs().slice(before)
    expect(after.length).toBeGreaterThan(5)
    // exe: 0x49A5F2..0x49A652 — the seat follows the hull on every axis.
    expect(after.filter((puff) => !boxed(puff.at, { x: 1536, y: -96 - 300, z: 0 }))).toEqual([])
  })

  test('UNCHANGED: a pig outside, or out again, puffs about its own body', { tag: '@nodata' }, () => {
    const one = scene('TANK')
    const { engine, pig } = one
    expect(engine.indoors.seatedAt(pig)).toBeNull()
    one.emit({ kind: 'scorched', pig: pig.id, frames: 800 })
    one.enter()
    engine.indoors.leave(pig)
    one.step((800 * FRAME_SECONDS) / STEP_SECONDS)
    const puffs = one.puffs()
    expect(puffs.length).toBeGreaterThan(20)
    // exe: effects/hurt-smoke.md, 0x46CC26 — the pig's own body, back at its door.
    expect(puffs.filter((puff) => !boxed(puff.at, { x: 600, y: -BODY.footOffset, z: 0 }))).toEqual([])
  })
})

/** A round is let go this high over the ground, over a TANK's roof at 288
 * (0x499D1F, 0x49E720) and under the top of the pig standing at 320 (0x466F19):
 * what is left of the pig out of the hull's box. */
const OVER_THE_ROOF = 304
/** A bank a pig can climb in from: it keeps that height inside, which stands it
 * clear of the hull's box and of what the hull hides. */
const BANK = -500

/** What reaches a pig, by the three raisers of its smoke word
 * (effects/hurt-smoke.md § Every writer of `[pig+0x1B4]`), each aimed at the TANK
 * at the origin with the engine's own rounds, lobs and blasts. */
const RAISERS: { what: string; feet: Point['y']; at: (one: Scene, feet: Point['y']) => void }[] = [
  {
    // 0x478781, kind 0x17.
    what: 'a flame-thrower round',
    feet: 0,
    at: ({ engine, friend }, feet) => {
      expect(engine.shots.release(FLAME_THROWER, { x: 0, y: feet - OVER_THE_ROOF, z: -400 }, 0, 0, friend.id)).toBe(true)
    }
  },
  {
    // 0x478781, kind 0x2D.
    what: 'a round of a pillbox\'s flame thrower',
    feet: 0,
    at: ({ engine, friend }, feet) => {
      expect(engine.shots.release(PILLBOX_FLAME, { x: 0, y: feet - OVER_THE_ROOF, z: -400 }, 0, 0, friend.id)).toBe(true)
    }
  },
  {
    // 0x477E13, kind 0x15.
    what: 'a fire-rain droplet',
    feet: BANK,
    at: ({ engine }, feet) => {
      expect(engine.grenades.drop(DROPLET, { x: 0, y: feet - 100, z: 0 }, 0, 0, 0)).not.toBeNull()
    }
  }
]

/** What the pig has taken: every event that names it as struck. */
const taken = (one: Scene): BattleEvent[] =>
  one.heard.filter(
    (event) =>
      (event.kind === 'scorched' || event.kind === 'damaged' || event.kind === 'hit' || event.kind === 'flung') &&
      event.pig === one.pig.id
  )

test.describe('R2 no smoke starts on a pig inside', () => {
  for (const { what, feet, at } of RAISERS) {
    test(`WHEN ${what} comes to where it sits THEN nothing touches it and no count starts`, { tag: '@nodata' }, () => {
      const one = scene('TANK')
      one.pig.position.y = feet
      one.enter()
      at(one, feet)
      one.step(200)
      // exe: objects/inside-update.md § The smoke for a pig inside — the raisers
      // 0x477E13 and 0x478781 are reached through `Pig::OnHit` 0x477390 alone, by
      // the contacts a sweep found, and a body with bit 0 of `[body+0x44]` is in no
      // sweep (0x406A3F; set by the IN arms 0x46A0ED, 0x46A3F4).
      expect(taken(one)).toEqual([])
      expect(one.engine.hurtSmoke.left(one.pig)).toBe(0)
      expect(one.pig.health).toBe(one.health)
      expect(one.engine.indoors.inside(one.pig), 'still inside').not.toBeNull()
    })

    test(`UNCHANGED: ${what} still sets a pig standing there smoking`, { tag: '@nodata' }, () => {
      const one = scene('TANK')
      // The same spot with the hull out of the way.
      one.engine.obstacles.moveTo(1, { ...one.engine.indoors.all()[0].box, x: 5000, z: 5000 })
      one.pig.position = { x: 0, y: 0, z: 0 }
      at(one, 0)
      let most = 0
      for (let k = 0; k < 200; k++) {
        one.step()
        most = Math.max(most, one.engine.hurtSmoke.left(one.pig))
      }
      // exe: 0x477E05, 0x478773 — to 125; the update of the same step takes one.
      expect(most).toBeGreaterThanOrEqual(124)
      expect(one.pig.health).toBeLessThan(one.health)
    })
  }

  test('WHEN a grenade goes off beside the hull THEN no count starts and the one it carried in is not raised', { tag: '@nodata' }, () => {
    const one = scene('TANK')
    const { engine, pig, friend } = one
    // The control: a pig outside, on the grenade's other side.
    friend.position = { x: 0, y: 0, z: 900 }
    friend.health = 5000
    pig.position.y = BANK
    one.enter()
    expect(engine.grenades.drop(GRENADE, { x: 0, y: -40, z: 500 }, 0, 0, 0)).not.toBeNull()
    const blown = (): boolean => one.heard.some((event) => event.kind === 'blasted')
    for (let k = 0; k < 600 && !blown(); k++) {
      // A word of 10 frames carried in, held there until the blast comes.
      one.emit({ kind: 'scorched', pig: pig.id, frames: 10 })
      one.heard.pop()
      one.step()
    }
    expect(blown(), 'it went off').toBe(true)
    // exe: 0x477C90, weapons/fire/blast-throw-not-in-onhit.md — the pig outside
    // is raised by its share of the thirty points…
    expect(one.heard.some((event) => event.kind === 'scorched' && event.pig === friend.id)).toBe(true)
    // exe: 0x46A0ED, 0x406A3F — …and the one inside is not in the sweep.
    expect(taken(one)).toEqual([])
    expect(engine.hurtSmoke.left(pig)).toBeLessThanOrEqual(10)
    expect(pig.health).toBe(one.health)
  })
})
