// A DRIVEN VEHICLE'S ENGINE: a hull driven or turned runs a tank-engine loop
// that revs with how long a key is held and winds down on release; a TANK's or
// AM_TANK's gun whines on a second loop; a hull crossing the water's edge
// splashes and starts its note again (lib/game/hullEngine.ts, its keys raised
// by lib/game/battle/hull.ts and lib/game/battle/gun.ts, heard through
// audio/battleAudio.ts). Driven through the real `driveHull` and `tiltBarrel`
// on a flat map.
//
// Every number here is `anim/engine-sound.md` in the disasm repo: the drive
// wrapper 0x49D4C0, its engine arm 0x49D71B..0x49DD11 and its turret arm
// 0x49DD14..0x49DF0F, the play `Sound::Play` 0x43A9D0 of index 0x0B `EN_TANK`.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BattleCore } from '../src/lib/game/battle/core'
import { tiltBarrel } from '../src/lib/game/battle/gun'
import { driveHull } from '../src/lib/game/battle/hull'
import { hullTurn } from '../src/lib/game/drive'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { MotorAxis } from '../src/lib/game/gunMotor'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { colliderBox } from '../src/lib/game/hullCollider'
import { createHullEngines } from '../src/lib/game/hullEngine'
import type { HullEngines } from '../src/lib/game/hullEngine'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { createLocomotion } from '../src/lib/game/locomotion'
import { ObstacleField } from '../src/lib/game/obstacles'
import { createOwnAim } from '../src/lib/game/ownAim'
import type { TerrainQuery } from '../src/lib/game/terrain'
import type { MapObject } from '../src/lib/formats/pog'
import { ThingKind } from '../src/renderer/src/contracts/sound'
import type { Ask, From, Sounding } from '../src/renderer/src/audio/ears'
import { Place } from '../src/renderer/src/audio/ears'
import { createBattleAudio } from '../src/renderer/src/audio/battleAudio'
import { terrain } from './fixture'
import { earsThat } from './listening'

/** Type 4, water, under the water bit 0x20 (lib/game/terrain.ts). */
const WATER = 0x24

/** A record of this model at (x, z), field 12 "use the row" (255). */
const record = (id: number, name: string, x: number, z: number): MapObject => {
  const fields = new Array<number>(31).fill(0)
  fields[12] = 255
  return {
    id,
    name,
    type: 0,
    x,
    y: 0,
    z,
    yaw: 0,
    pitch: 0,
    roll: 0,
    shape: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields
  } as unknown as MapObject
}

type Engine = Extract<BattleEvent, { kind: 'hullEngine' }>
type Splash = Extract<BattleEvent, { kind: 'hullSplashed' }>

interface Rig {
  game: Game
  query: TerrainQuery
  indoors: ReturnType<typeof createIndoors>
  obstacles: ObstacleField
  engines: HullEngines
  events: BattleEvent[]
}

/** Flat ground whose tiles are `tile`, a lone pig far off, and these hulls on
 * it, each facing −z. */
function rig(objects: MapObject[], tile: (x: number, z: number) => number | null = () => null): Rig {
  const events: BattleEvent[] = []
  const emit = (event: BattleEvent): void => void events.push(event)
  const query = terrain(
    () => 0,
    (x, z) => {
      const type = tile(x, z)
      return type === null ? {} : { type }
    }
  )
  const game = new Game({
    players: [{ name: 'A', pigNames: ['driver'] }],
    spawns: [{ x: 9000, z: 9000, heading: 0, pigClass: 0 }]
  })
  const indoors = createIndoors(objects, emit, () => 0)
  const obstacles = new ObstacleField(objects)
  for (const one of indoors.all()) {
    indoors.driveTo(one, { ...setDownInPlace(one, () => 0), turn: hullTurn(Math.PI) }, [])
    obstacles.moveTo(one.id, colliderBox(one))
  }
  const engines = createHullEngines({ mounts: () => indoors.all(), query }, emit)
  return { game, query, indoors, obstacles, engines, events }
}

/** The hull with this record id. */
const hullOf = (one: Rig, id: number): Building => {
  const hull = one.indoors.all().find((each) => each.id === id)
  if (hull === undefined) throw new Error(`no hull ${id} on the map`)
  return hull
}

/** The rig's lone pig, seated at the wheel of this hull. */
const driverOf = (one: Rig, hull: Building): Pig => {
  const driver = one.game.players[0].pigs[0]
  one.indoors.seat(driver, hull, createLocomotion(one.query, driver.position.x, driver.position.z, driver.heading))
  return driver
}

/** The battle around the rig, as the hull's frame asks it: these keys, and
 * sights that hand on `aim` at this angle with a weapon that aims in hand. */
const coreOf = (one: Rig, keys: { walk: number; turn: number }, aim = 0): BattleCore =>
  ({
    game: one.game,
    query: one.query,
    scenery: { obstacles: one.obstacles, remaining: (): never[] => [], pickupModel: () => null },
    woken: { drawn: (): never[] => [] },
    targets: [],
    airDrops: { live: (): never[] => [] },
    corpses: { playingOut: (): boolean => false },
    indoors: one.indoors,
    tumbles: { fling: () => {} },
    walkHome: { walking: (): boolean => false },
    everyone: () => one.game.players.flatMap((player) => player.pigs),
    intent: { ...keys },
    sights: { handed: () => aim, angle: () => 0x400 },
    emit: () => {},
    training: false,
    // 48, a tank shell: its record aims (weapons/emplaced.md).
    state: { spent: false, holding: 48 },
    ownAim: createOwnAim()
  }) as unknown as BattleCore

/** One exe frame: the drive on these keys, the barrel on this aim, then the
 * wrapper's sound. */
const frame = (one: Rig, hull: Building, driver: Pig, keys: { walk: number; turn: number }, aim = 0): void => {
  const core = coreOf(one, keys, aim)
  driveHull(core, driver, hull, FRAME_SECONDS)
  tiltBarrel(core, driver)
  one.engines.update(FRAME_SECONDS)
}

const HELD = { walk: 1, turn: 0 }
const UP = { walk: 0, turn: 0 }

/** One loop's last word: its volume and pitch, or null once stopped. */
const level = (events: readonly BattleEvent[], axis: MotorAxis): { volume: number; pitch: number } | null => {
  const last = events.filter((one): one is Engine => one.kind === 'hullEngine' && one.axis === axis).at(-1)
  if (last === undefined || !last.playing) return null
  return { volume: last.volume, pitch: last.pitch }
}

const engineEvents = (events: readonly BattleEvent[]): Engine[] =>
  events.filter((one): one is Engine => one.kind === 'hullEngine')

/** Ears that keep every ask and every loop's fate. */
const listening = (): {
  asks: { ask: Ask; from: From; stopped: boolean; tuned: number[][] }[]
  audio: ReturnType<typeof createBattleAudio>
} => {
  const asks: { ask: Ask; from: From; stopped: boolean; tuned: number[][] }[] = []
  const audio = createBattleAudio(
    earsThat((ask, from): Sounding => {
      const one = { ask, from, stopped: false, tuned: [] as number[][] }
      asks.push(one)
      return { tune: (volume, pitch) => void one.tuned.push([volume, pitch]), stop: () => void (one.stopped = true), done: () => one.stopped }
    })
  )
  return { asks, audio }
}

test.describe('R1 rev up', () => {
  test('WHEN a pig drives a TANK THEN EN_TANK starts looping at the hull, volume 0 and pitch 50', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    frame(one, tank, driverOf(one, tank), HELD)
    // exe: anim/engine-sound.md, 0x49D8FA..0x49D9B7 — the first frame of bits 0x0F
    // with no engine: Sound::Play(0x0B, volume 0, pitch 50, loop).
    expect(engineEvents(one.events)).toEqual([
      { kind: 'hullEngine', hull: tank.id, axis: MotorAxis.Drive, playing: true, volume: 0, pitch: 50, restart: false }
    ])
    const { asks, audio } = listening()
    for (const event of one.events) audio.listen(event)
    // exe: 0x49D9B7 — index 0x0B is EN_TANK, looping (argument 4 = 1, 0x43AEE2).
    expect(asks.map((each) => each.ask)).toEqual([expect.objectContaining({ sound: 'EN_TANK', volume: 0, pitch: 50, loop: true })])
  })

  test('WHEN it is held THEN the volume rises 5 a frame to 100 and the pitch 4 a frame to 150', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    for (let u = 0; u < 30; u++) {
      frame(one, tank, driver, HELD)
      // exe: anim/engine-sound.md, 0x49DC72..0x49DCCF — volume 5 × min(u, 20),
      // pitch 50 + 4 × min(u, 25), u 0 on the hold's first frame.
      expect(level(one.events, MotorAxis.Drive), `frame ${u}`).toEqual({ volume: 5 * Math.min(u, 20), pitch: 50 + 4 * Math.min(u, 25) })
    }
    // exe: § The ramp — full volume from the 21st frame, full pitch, 1.5×, from the 26th.
    expect(engineEvents(one.events).filter((event) => event.volume === 0 && event.playing).length, 'one start').toBe(1)
  })

  test('…every direction and every ground kind is the same sound; a turn that halves to nought raises nothing', { tag: '@nodata' }, () => {
    const keys = [
      { walk: 1, turn: 0 },
      { walk: -1, turn: 0 },
      { walk: 0, turn: 1 },
      { walk: 0, turn: -1 }
    ]
    for (const name of ['AMLAUNCH', 'AM_TANK', 'BOAT', 'TANK', 'CARRY']) {
      for (const key of keys) {
        const one = rig([record(1, name, 0, 0)])
        const hull = hullOf(one, 1)
        const driver = driverOf(one, hull)
        for (let u = 0; u < 10; u++) frame(one, hull, driver, key)
        // exe: anim/engine-sound.md § Which vehicles — no test of the kind between
        // 0x49D733 and 0x49DD11; bits 0x0F are drive forward or back and turn
        // either way (0x49D7FD), one sound for all.
        expect(level(one.events, MotorAxis.Drive), `${name} ${JSON.stringify(key)}`).toEqual({ volume: 45, pitch: 86 })
      }
    }
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    // exe: objects/vehicle-drive.md, 0x49B9E5..0x49B9E9 — the turn request halved
    // toward zero; nought returns before bit 4 or 8 is raised. A key's 32 × 0.03 is
    // 0.96, half of which is nought.
    frame(one, tank, driverOf(one, tank), { walk: 0, turn: 0.03 })
    expect(engineEvents(one.events)).toEqual([])
  })
})

test.describe('R2 wind down', () => {
  test('WHEN the keys are let go after a long hold THEN the note falls back and is stopped 25 frames later', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    for (let u = 0; u < 30; u++) frame(one, tank, driver, HELD)
    const fade: ({ volume: number; pitch: number } | null)[] = []
    for (let t = 0; t < 27; t++) {
      frame(one, tank, driver, UP)
      fade.push(level(one.events, MotorAxis.Drive))
    }
    for (let t = 0; t < 25; t++) {
      // exe: anim/engine-sound.md, 0x49D80F..0x49D843 — t = 25 − min(u, 25) on the
      // release frame, then t + 1; 0x49D888..0x49D8E8 — volume 5 × (20 − min(t, 20)),
      // pitch 150 − 4 × min(t, 25).
      expect(fade[t], `frame ${t} of the fade`).toEqual({ volume: 5 * (20 - Math.min(t, 20)), pitch: 150 - 4 * t })
    }
    // exe: 0x49D859..0x49D86D — at t = 25 the loop is stopped.
    expect(fade[25], 'stopped on the 26th frame after the release').toBeNull()
    let stopped = 0
    const audio = createBattleAudio(earsThat(() => ({ tune: () => {}, stop: () => void stopped++, done: () => stopped > 0 })))
    for (const event of one.events) audio.listen(event)
    expect(stopped, 'the loop the engine started is the one stopped').toBe(1)
  })

  test('…let go before full pitch, it drops at once by a quarter; pressed again, the pitch picks up and the loudness jumps back', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    for (let u = 0; u <= 10; u++) frame(one, tank, driver, HELD)
    expect(level(one.events, MotorAxis.Drive)).toEqual({ volume: 50, pitch: 90 })
    frame(one, tank, driver, UP)
    // exe: anim/engine-sound.md § The ramp, 0x49D80F..0x49D841 — t = 25 − 10 = 15:
    // volume 5 × (20 − 15) = 25, a drop of 25 at once; pitch 150 − 60 = 90, where it was.
    expect(level(one.events, MotorAxis.Drive)).toEqual({ volume: 25, pitch: 90 })
    frame(one, tank, driver, UP)
    expect(level(one.events, MotorAxis.Drive)).toEqual({ volume: 20, pitch: 86 })
    frame(one, tank, driver, HELD)
    // exe: 0x49DA0D..0x49DA3F — pressed again with the loop still sounding,
    // u = 25 − min(16, 25) = 9: volume 45, pitch 86, the same loop.
    expect(level(one.events, MotorAxis.Drive)).toEqual({ volume: 45, pitch: 86 })
    expect(engineEvents(one.events).filter((event) => event.volume === 0 && event.playing).length, 'no second start').toBe(1)
    expect(engineEvents(one.events).some((event) => !event.playing)).toBe(false)
  })

  test('…and a one-frame tap is stopped on the release frame', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    frame(one, tank, driver, HELD)
    frame(one, tank, driver, UP)
    // exe: anim/engine-sound.md § The ramp — u = 0, so t = 25 at once and 0x49D86D stops it.
    expect(engineEvents(one.events).map((event) => event.playing)).toEqual([true, false])
  })
})

test.describe('R3 gun', () => {
  test('WHEN a TANK’s gun is raised THEN the same note whines on a second loop, held against the stop', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    frame(one, tank, driver, UP, 1)
    // exe: anim/engine-sound.md § The turret's motor, 0x49DE28..0x49DE5F — bits 0x30
    // start their own EN_TANK at volume 0, pitch 50.
    expect(engineEvents(one.events)).toEqual([
      { kind: 'hullEngine', hull: tank.id, axis: MotorAxis.Aim, playing: true, volume: 0, pitch: 50, restart: false }
    ])
    // The sights at the turret's top (0x400) and the key still held: Vehicle::ChangeAim
    // raises the bit by the sign of the change after its clamp
    // (objects/vehicle-turret.md, 0x49B740..0x49B771).
    for (let u = 1; u < 30; u++) frame(one, tank, driver, UP, 1)
    // exe: 0x49DEB8..0x49DF0F — the same ramp up.
    expect(level(one.events, MotorAxis.Aim)).toEqual({ volume: 100, pitch: 150 })
    expect(level(one.events, MotorAxis.Drive), 'the engine never started').toBeNull()
    // Driven too: the engine's own loop beside it.
    frame(one, tank, driver, HELD, 1)
    expect(level(one.events, MotorAxis.Drive)).toEqual({ volume: 0, pitch: 50 })
    expect(level(one.events, MotorAxis.Aim)).toEqual({ volume: 100, pitch: 150 })
    const { asks, audio } = listening()
    for (const event of one.events) audio.listen(event)
    expect(asks.map((each) => each.ask.sound), 'two loops').toEqual(['EN_TANK', 'EN_TANK'])
  })

  test('…an AM_TANK’s too, and no other kind’s, whatever its keys', { tag: '@nodata' }, () => {
    const amTank = rig([record(1, 'AM_TANK', 0, 0)])
    const hull = hullOf(amTank, 1)
    frame(amTank, hull, driverOf(amTank, hull), UP, -1)
    // exe: 0x49DD1A — kind 1 runs the turret's arm like 3.
    expect(level(amTank.events, MotorAxis.Aim)).toEqual({ volume: 0, pitch: 50 })
    for (const name of ['AMLAUNCH', 'BOAT', 'CARRY']) {
      const one = rig([record(1, name, 0, 0)])
      const other = hullOf(one, 1)
      for (let u = 0; u < 5; u++) {
        other.motorKeys.add(MotorAxis.Aim)
        one.engines.update(FRAME_SECONDS)
      }
      // exe: 0x49DD14..0x49DD22 — any other kind jumps to 0x49DF14; the register is
      // cleared at the wrapper's end all the same (0x49DF1B..0x49DF47).
      expect(engineEvents(one.events), name).toEqual([])
      expect(other.motorKeys.size).toBe(0)
    }
  })
})

test.describe('R4 placed', () => {
  test('the note rides its own hull on a world channel; every hull, the computer’s too, has its own', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0), record(2, 'CARRY', 3000, 0)])
    const tank = hullOf(one, 1)
    const carry = hullOf(one, 2)
    const driver = driverOf(one, tank)
    // A second driver's keys on the CARRY on the first frame only: nothing tests
    // the side but the pattern call (anim/engine-sound.md § Which vehicles, 0x49DCE1).
    carry.motorKeys.add(MotorAxis.Drive)
    frame(one, tank, driver, HELD)
    frame(one, tank, driver, HELD)
    const { asks, audio } = listening()
    for (const event of one.events) audio.listen(event)
    // exe: anim/engine-sound.md § The play — argument 7, the vehicle, is the emitter
    // and [ch+0x18] = 1 (0x43AB8D), so every step re-places it at the hull, from the
    // camera, ducked under speech (0x43C460); argument 5 0xFFFF takes a channel of
    // 4..11 (0x43AA4C) — the ears' `Place.Riding`.
    expect(asks.map((each) => [each.ask.place, each.from])).toEqual([
      [Place.Riding, { kind: ThingKind.Mount, id: tank.id }],
      [Place.Riding, { kind: ThingKind.Mount, id: carry.id }]
    ])
    // The TANK's second frame retunes its own loop; the CARRY's one-frame tap
    // stops its own (0x49D86D).
    expect([asks[0].tuned, asks[0].stopped]).toEqual([[[5, 54]], false])
    expect([asks[1].tuned, asks[1].stopped]).toEqual([[], true])
  })
})

test.describe('R5 water', () => {
  /** An AM_TANK on dry ground 120 short of the water below z 512 (a tile keys
   * off its low corner), facing it. */
  const shore = (): { one: Rig; hull: Building; driver: Pig } => {
    const one = rig([record(1, 'AM_TANK', 0, 632)], (_x, z) => (z < 512 ? WATER : null))
    const hull = hullOf(one, 1)
    return { one, hull, driver: driverOf(one, hull) }
  }

  test('WHEN the hull crosses into water THEN the splash at the water line, I_SPLASH at 60, and the note starts again at the same level', { tag: '@nodata' }, () => {
    const { one, hull, driver } = shore()
    expect(one.query.isWater(hull.box.x, hull.box.z)).toBe(false)
    let frames = 0
    while (!one.query.isWater(hull.box.x, hull.box.z)) {
      frame(one, hull, driver, HELD)
      if (++frames > 20) throw new Error('the AM_TANK never reached the water')
    }
    const splashes = one.events.filter((event): event is Splash => event.kind === 'hullSplashed')
    // exe: anim/engine-sound.md § Crossing the water's edge — the effect 0x0E at the
    // hull's point (0x49DC49), its Init on the water line (0x488C19).
    expect(splashes).toEqual([{ kind: 'hullSplashed', hull: hull.id, at: { x: hull.box.x, y: one.query.surface(hull.box.x, hull.box.z), z: hull.box.z } }])
    const last = engineEvents(one.events).at(-1)
    // exe: 0x49DAF5, 0x49DB28..0x49DB50 — the engine stopped and EN_TANK started
    // again at 5 × min(u, 20), 50 + 4 × min(u, 25).
    const u = frames - 1
    expect(last).toEqual({ kind: 'hullEngine', hull: hull.id, axis: MotorAxis.Drive, playing: true, volume: 5 * Math.min(u, 20), pitch: 50 + 4 * Math.min(u, 25), restart: true })
    const { asks, audio } = listening()
    for (const event of one.events) audio.listen(event)
    // exe: 0x49DC4E..0x49DC6D — Sound::Play(0x1F I_SPLASH, 60, 100), no emitter, a
    // one-shot on the 2D ring at the point.
    expect(asks.map((each) => [each.ask.sound, each.ask.volume, each.ask.pitch, each.ask.place, each.stopped])).toEqual([
      ['EN_TANK', 0, 50, Place.Riding, true],
      ['I_SPLASH', 60, 100, Place.Point, false],
      ['EN_TANK', last?.volume, last?.pitch, Place.Riding, false]
    ])
    expect(asks[1].from).toEqual(splashes[0].at)
    // Driven on in the water: no second splash.
    for (let n = 0; n < 5; n++) frame(one, hull, driver, HELD)
    expect(one.events.filter((event) => event.kind === 'hullSplashed').length).toBe(1)
  })

  test('…and out of it again; but starting on water splashes nothing', { tag: '@nodata' }, () => {
    const { one, hull, driver } = shore()
    while (!one.query.isWater(hull.box.x, hull.box.z)) frame(one, hull, driver, HELD)
    // Backed out again, the key held.
    for (let n = 0; n < 20 && one.query.isWater(hull.box.x, hull.box.z); n++) frame(one, hull, driver, { walk: -1, turn: 0 })
    expect(one.query.isWater(hull.box.x, hull.box.z), 'ashore again').toBe(false)
    // exe: 0x49DB91..0x49DC6D — out of water, the same restart and splash.
    expect(one.events.filter((event) => event.kind === 'hullSplashed').length).toBe(2)
    expect(engineEvents(one.events).filter((event) => event.restart).length).toBe(2)

    const wet = rig([record(1, 'AM_TANK', 0, 200)], (_x, z) => (z < 512 ? WATER : null))
    const afloat = hullOf(wet, 1)
    const pilot = driverOf(wet, afloat)
    for (let n = 0; n < 5; n++) frame(wet, afloat, pilot, HELD)
    // exe: 0x49D9C5 — the first frame of the hold sets the flag to the water it is on.
    expect(wet.events.filter((event) => event.kind === 'hullSplashed')).toEqual([])
    expect(engineEvents(wet.events).some((event) => event.restart)).toBe(false)
  })
})

test.describe('R6 destroyed', () => {
  test('WHEN a vehicle goes while it drives THEN both its loops stop', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    for (let u = 0; u < 5; u++) frame(one, tank, driver, HELD, 1)
    // The wreck takes it off the map (lib/game/hullWreck.ts, the evict).
    one.indoors.remove(tank.id)
    one.engines.update(FRAME_SECONDS)
    // exe: anim/engine-sound.md § What stops each loop — the destructor stops both
    // handles that are not −1 (0x49A121..0x49A144).
    expect(engineEvents(one.events).slice(-2).map((event) => [event.axis, event.playing])).toEqual([
      [MotorAxis.Drive, false],
      [MotorAxis.Aim, false]
    ])
    const { asks, audio } = listening()
    for (const event of one.events) audio.listen(event)
    expect(asks.map((each) => each.stopped)).toEqual([true, true])
  })

  test('…while a thrown hull keeps its level, its ramp waiting', { tag: '@nodata' }, () => {
    const one = rig([record(1, 'TANK', 0, 0)])
    const tank = hullOf(one, 1)
    const driver = driverOf(one, tank)
    for (let u = 0; u < 5; u++) frame(one, tank, driver, HELD)
    const before = one.events.length
    tank.flight = {} as Building['flight']
    for (let n = 0; n < 40; n++) one.engines.update(FRAME_SECONDS)
    // exe: anim/engine-sound.md § What stops each loop — with the body awake the
    // wrapper is not called (0x49A86D): no fade, no stop.
    expect(one.events.length).toBe(before)
    tank.flight = null
    one.engines.update(FRAME_SECONDS)
    // The release is taken up on the next frame the wrapper runs: u = 4, t = 21.
    expect(level(one.events, MotorAxis.Drive)).toEqual({ volume: 0, pitch: 66 })
  })
})
