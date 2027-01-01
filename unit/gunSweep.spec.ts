// A TURNING GUN BATS AWAY THE PIGS IT SWINGS INTO, and anything else stops it
// (lib/game/gunSweep.ts, wired by lib/game/battle/gun.ts). Pure, driven through
// the real `turnGun` on a flat map.
//
// Every number here is `objects/buildings.md` § It turns whole: the sweep round
// the box at the new yaw (0x4403F0), the twenty points (0x44044E), the throw
// (0x44050C), the squeal (0x440531), the block (0x44053F) and the old yaw put
// back (0x440571).

import { createLaunchHolds } from '../src/lib/game/launchHold'
import { test, expect } from '@playwright/test'

import { turnGun } from '../src/lib/game/battle/gun'
import type { BattleCore } from '../src/lib/game/battle/core'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { Anim } from '../src/lib/game/anim'
import { createCorpses } from '../src/lib/game/corpses'
import type { Corpses } from '../src/lib/game/corpses'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GUN_TURN, buildingTurns } from '../src/lib/game/gunTurn'
import { batReaches, boxesOverlap } from '../src/lib/game/gunSweep'
import { die } from '../src/lib/game/health'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField, boxOf } from '../src/lib/game/obstacles'
import type { Obstacle } from '../src/lib/game/obstacles'
import { pickupsOf } from '../src/lib/game/pickups'
import { provingGroundObjects } from '../src/lib/game/provingGround'
import type { Velocity } from '../src/lib/game/tumble'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { earsThat, noted } from './listening'

/** One long step of the turn key, so a single sweep swings the box well round. */
const DELTA = 2
/** How far out along the turned barrel the thing in the way stands. */
const OUT = 480

const record = (
  id: number,
  name: string,
  x: number,
  z: number,
  box: { x: number; y: number; z: number },
  extra: Partial<MapObject> = {}
): MapObject =>
  ({
    id,
    name,
    type: 0,
    x,
    y: 176,
    z,
    yaw: 0.3,
    shape: SHAPE_BOX,
    flags: 0,
    box,
    contents: null,
    ...extra
  }) as unknown as MapObject

/** A long thin BIG_GUN at the origin: 1024 along its barrel, 64 across. */
const GUN = record(1, 'BIG_GUN', 0, 0, { x: 1024, y: 352, z: 64 })

/** Where the gun's box will be once the turn key has run `DELTA` seconds. */
const turnedOf = (box: Obstacle): number => box.turn + GUN_TURN * DELTA

/** A spot inside the turned box and outside the box at rest. */
const sweptSpot = (box: Obstacle): { x: number; z: number } => {
  const turned = turnedOf(box)
  return { x: box.x + OUT * Math.cos(turned), z: box.z - OUT * Math.sin(turned) }
}

interface Scene {
  core: BattleCore
  gun: Building
  gunner: Pig
  target: Pig
  heard: BattleEvent[]
  flung: { pig: Pig['id']; velocity: Velocity; struck: boolean }[]
  flying: Set<Pig['id']>
  corpses: Corpses
}

/**
 * A gunner seated in the BIG_GUN, a target of the other side standing at the
 * swept spot, and `more` records on the map.
 */
const scene = (more: (spot: { x: number; z: number }) => MapObject[] = () => []): Scene => {
  const probe = boxOf(GUN)
  const spot = sweptSpot(probe)
  const objects = [GUN, ...more(spot)]
  const query = terrain(() => 0)
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['gunner'] },
      { name: 'B', pigNames: ['target'] }
    ],
    spawns: [
      { x: 2000, z: 0, heading: 0 },
      { x: spot.x, z: spot.z, heading: 0 }
    ]
  })
  const gunner = game.players[0].pigs[0]
  const target = game.players[1].pigs[0]
  const indoors = createIndoors(objects, () => {}, () => 0)
  const gun = indoors.all()[0]
  // The target's feet on the ground the box stands on.
  target.position.y = gun.box.bottom
  indoors.seat(gunner, gun, createLocomotion(query, gunner.position.x, gunner.position.z, gunner.heading))
  const heard: BattleEvent[] = []
  const flung: Scene['flung'] = []
  const flying = new Set<Pig['id']>()
  const pickups = pickupsOf(objects)
  // The real deaths (lib/game/corpses.ts), with a dying clip
  // that never runs out: what state a corpse is in is theirs to say.
  const corpses = createCorpses(
    {
      anim: {
        setClip: () => {},
        overlay: () => {},
        playOnce: () => {},
        animating: () => true
      } as unknown as Anim,
      query,
      tumbling: () => false,
      still: () => {},
      roll: () => 0,
      seatedAt: () => null,
      acting: () => false,
      sideOf: () => 0,
      poisoned: () => false,
      sweep: () => {},
      blast: () => {},
      handOut: () => {},
      leaveBoots: () => 0,
      runScript: () => {},
      scoreGame: null,
      respawn: () => {}
    },
    () => {}
  )
  const core = {
    game,
    query,
    scenery: { obstacles: new ObstacleField(objects), remaining: () => pickups },
    indoors,
    corpses,
    holds: createLaunchHolds(),
    ejects: { climbingIn: (): boolean => false },
    state: { climbing: null, climbThrown: false },
    tumbles: {
      aloft: (pig: Pig) => flying.has(pig.id),
      fling: (pig: Pig, velocity: Velocity, _ejected: boolean, struck: boolean) =>
        void flung.push({ pig: pig.id, velocity, struck })
    },
    everyone: () => game.players.flatMap((player) => player.pigs),
    intent: { walk: 0, turn: 1 },
    emit: (event: BattleEvent) => void heard.push(event),
    training: false
  } as unknown as BattleCore
  return { core, gun, gunner, target, heard, flung, flying, corpses }
}

/** The throw the note gives: 0x40 a frame at 0x200 (45° up), along the
 * bearing from the building's centre to the pig. */
const expectThrownAway = (velocity: Velocity, from: Obstacle, pig: Pig): void => {
  // exe: objects/buildings.md, 0x440503..0x440508 — 0x4A9100(0x40, 0x200, …):
  // 64 units a frame, 0x200 of 4096 = 45° up (Y-down, so vy is negative).
  const speed = 0x40 / FRAME_SECONDS
  expect(Math.hypot(velocity.vx, velocity.vz), 'flat part').toBeCloseTo(speed * Math.SQRT1_2, 6)
  expect(velocity.vy, 'up part').toBeCloseTo(-speed * Math.SQRT1_2, 6)
  // exe: 0x4404F7 — the bearing is the line from the building's centre to the pig.
  const away = Math.atan2(pig.position.x - from.x, pig.position.z - from.z)
  expect(Math.cos(Math.atan2(velocity.vx, velocity.vz) - away), 'along the bearing').toBeCloseTo(1, 9)
}

test.describe('R1 the bat', () => {
  test('a standing pig swept by the turn loses twenty points and is thrown away', { tag: '@nodata' }, () => {
    const { core, gun, gunner, target, heard, flung } = scene()
    const rest = { ...gun.box }
    expect(batReaches(rest, target), 'clear of the gun at rest').toBe(false)
    const health = target.health
    const gunnerHealth = gunner.health
    turnGun(core, gun, core.intent.turn, DELTA)
    // exe: objects/buildings.md, 0x44045B — TakeDamage(0xA00): 2560 128ths, twenty points.
    expect(target.health).toBeCloseTo(health - 20, 9)
    // exe: 0x406A3C..0x406A42 (movement/sweep.md § The candidates, objects/buildings.md
    // § It turns whole) — the pig inside carries [body+0x44] bit 0 (0x46A3F4), and the
    // candidate builder leaves it out of the turn's sweep.
    expect(gunner.health, 'the gunner untouched').toBe(gunnerHealth)
    expect(flung.map((one) => one.pig)).toEqual([target.id])
    expectThrownAway(flung[0].velocity, gun.box, target)
    // exe: 0x440459 — TakeDamage's second argument is 0, a blow.
    expect(heard).toContainEqual(expect.objectContaining({ kind: 'damaged', pig: target.id, amount: 20, blow: true }))
    expect(heard).toContainEqual(expect.objectContaining({ kind: 'batted', pig: target.id }))
    // exe: 0x440596 — nothing blocked it, so the turn stands.
    expect(gun.box.turn).toBeCloseTo(turnedOf(rest), 9)
  })

  test('…and squeals: P_SQUEA2 at 100/100, and no second squeal off the damage', { tag: '@nodata' }, () => {
    const { core, gun, heard } = scene()
    turnGun(core, gun, core.intent.turn, DELTA)
    const played: { name: string; gain: number; rate: number }[] = []
    const ears = earsThat((ask) => void played.push(noted(ask)))
    const audio = createBattleAudio(ears)
    for (const event of heard) audio.listen(event)
    // exe: objects/buildings.md, 0x44052B..0x440531 — Sound::Play(0x5A, 0x64, 0x64);
    // index 0x5A of Audio/sfxday.srl is P_SQUEA2 (audio/battle.ts, the squeal pair).
    expect(played).toEqual([{ name: 'P_SQUEA2', gain: 1, rate: 1 }])
  })

  test('a pig already flying is thrown the same way and loses nothing', { tag: '@nodata' }, () => {
    const { core, gun, target, heard, flung, flying } = scene()
    flying.add(target.id)
    const health = target.health
    turnGun(core, gun, core.intent.turn, DELTA)
    // exe: objects/buildings.md, 0x44044E — a body already flying skips the damage…
    expect(target.health).toBe(health)
    expect(heard.some((event) => event.kind === 'damaged')).toBe(false)
    // exe: 0x44050C, 0x440531 — …and is thrown and squeals all the same.
    expect(flung.map((one) => one.pig)).toEqual([target.id])
    expectThrownAway(flung[0].velocity, gun.box, target)
    expect(heard).toContainEqual(expect.objectContaining({ kind: 'batted', pig: target.id }))
  })

  test('a pig in disguise is out of the physics and not swept', { tag: '@nodata' }, () => {
    const { core, gun, target, flung } = scene()
    target.hidden = true
    const health = target.health
    turnGun(core, gun, core.intent.turn, DELTA)
    // exe: 0x406A3C..0x406A42 (movement/sweep.md § The candidates, weapons/espionage.md)
    // — a hidden pig's body has `[body+0x44] & 1` set (0x47D3B0), and the candidate
    // builder of the turn's sweep drops it.
    expect(target.health).toBe(health)
    expect(flung).toEqual([])
  })
})

test.describe('R1 the bat, on the dead', () => {
  test('a corpse still lying is thrown and squeals, and loses nothing', { tag: '@nodata' }, () => {
    const { core, gun, target, heard, flung, corpses } = scene()
    die(target)
    // Dead and unmarked, as a lost turn leaves it (turns/lost-turn-corpse.md):
    // the exe's state 6 (lib/game/corpses.ts).
    corpses.claim(target, null)
    expect(corpses.playingOut(target), 'still lying').toBe(false)
    turnGun(core, gun, core.intent.turn, DELTA)
    // exe: objects/buildings.md § It turns whole, damage/notes.md — TakeDamage
    // returns at once in states 6..8 (0x467AC9): no points off, no number.
    expect(target.health).toBe(0)
    expect(heard.some((event) => event.kind === 'damaged' || event.kind === 'killed')).toBe(false)
    // exe: 0x440405..0x440554 — the loop tests no state, so it is thrown
    // (0x44050C) and squeals (0x440531) like any pig.
    expect(flung.map((one) => one.pig)).toEqual([target.id])
    expectThrownAway(flung[0].velocity, gun.box, target)
    expect(heard).toContainEqual(expect.objectContaining({ kind: 'batted', pig: target.id }))
  })

  test('a corpse at rest whose dying plays is out of the physics and not swept', { tag: '@nodata' }, () => {
    const { core, gun, target, heard, flung, corpses } = scene()
    die(target)
    corpses.claim(target, null)
    // The turn-end pass marks it and the dying starts: state 7.
    corpses.mark(target)
    corpses.update(DELTA)
    expect(corpses.playingOut(target), 'its dying plays').toBe(true)
    turnGun(core, gun, core.intent.turn, DELTA)
    // exe: objects/buildings.md § It turns whole — the state-6 arm sets
    // [body+0x44] bit 0 at 0x46F6F4 before it writes state 7 (0x46F732), and
    // the candidate builder drops such a body (0x406A3C..0x406A42).
    expect(flung).toEqual([])
    expect(heard.some((event) => event.kind === 'batted')).toBe(false)
  })

  test('a pig gone from the map is not swept', { tag: '@nodata' }, () => {
    const { core, gun, target, heard, flung } = scene()
    die(target)
    target.gone = true
    turnGun(core, gun, core.intent.turn, DELTA)
    // exe: damage/remains.md — the death dispatcher sets [body+0x44] bit 0 as
    // it writes state 8 (0x4682D5, 0x468232); the builder drops it (0x406A3C).
    expect(flung).toEqual([])
    expect(heard.some((event) => event.kind === 'batted')).toBe(false)
  })
})

test.describe('R2 the block', () => {
  /** A thing in the way of the turn, at the swept spot, 128 square. */
  const inTheWay = (name: string, extra: Partial<MapObject> = {}) => (spot: { x: number; z: number }) => [
    record(2, name, spot.x, spot.z, { x: 128, y: 352, z: 128 }, extra)
  ]

  for (const [what, more] of [
    ['a prop', inTheWay('SIGN')],
    ['a crate', inTheWay('CRATE1', { type: 67, contents: { weapon: null, amount: 25 } } as Partial<MapObject>)],
    ['a vehicle', inTheWay('TANK')]
  ] as const) {
    test(`${what} in the swept box keeps the old yaw, and the pig thrown stays thrown`, { tag: '@nodata' }, () => {
      const { core, gun, target, flung } = scene(more)
      const rest = { ...gun.box }
      const health = target.health
      turnGun(core, gun, core.intent.turn, DELTA)
      // exe: objects/buildings.md, 0x44053F then 0x440571 — anything but a pig, a
      // projectile or the world blocks, and the old yaw is put back.
      expect(gun.box.turn).toBe(rest.turn)
      // exe: 0x440544..0x440554 — the blocker only sets a flag and the walk goes
      // on, so the pig in the sweep is thrown and hurt all the same.
      expect(target.health).toBeCloseTo(health - 20, 9)
      expect(flung.map((one) => one.pig)).toEqual([target.id])
    })
  }

  test('a thing that is NOT in the swept box does not stop the turn', { tag: '@nodata' }, () => {
    const { core, gun } = scene((spot) => [record(2, 'SIGN', spot.x + 2000, spot.z, { x: 128, y: 352, z: 128 })])
    const rest = { ...gun.box }
    turnGun(core, gun, core.intent.turn, DELTA)
    expect(gun.box.turn).toBeCloseTo(turnedOf(rest), 9)
  })

  test('UNCHANGED: the proving ground\'s BIG_GUN and PILLBOX turn, nothing round them', { tag: '@nodata' }, () => {
    const objects = provingGroundObjects()
    const field = new ObstacleField(objects)
    const crates = pickupsOf(objects).map((crate) => crate.body)
    for (const name of ['BIG_GUN', 'PILLBOX']) {
      const found = objects.find((one) => one.name === name)
      if (!found) throw new Error(`the proving ground places no ${name}`)
      const box = boxOf(found)
      // lib/game/gunTurn.ts (#67) — the two buildings that turn at all.
      expect(buildingTurns(name === 'BIG_GUN' ? 1 : 4)).toBe(true)
      // A full turn round, in sixteen steps: nothing on the strip is in its way.
      for (let step = 0; step < 16; step++) {
        const swept = { ...box, turn: box.turn + (step * Math.PI) / 8 }
        const others = [
          ...field.around(box.x, box.z, Math.hypot(box.halfX, box.halfZ)).filter((one) => one.id !== found.id),
          ...crates
        ]
        expect(others.filter((one) => boxesOverlap(swept, one)).map((one) => one.id), `${name} at step ${step}`).toEqual(
          []
        )
      }
    }
  })
})
