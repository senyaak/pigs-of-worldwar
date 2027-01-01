// PHASE 002 (domain) — the camera a strike airship takes: the seat beside the
// target, the third bomb, its burst, and 57's pig. Pure.
//
// `objects/airship-camera.md` (the disasm repo): the sender 0x470430 seats
// the camera (0x4705AB..0x47064E) on the airship in mode 1 (0x4705D1,
// 0x4705E0); 58's cargo arm hands it the third bomb (0x49B5E1..0x49B616); that
// bomb's destructor puts it on a marker at the burst in mode 2
// (0x4341A5..0x434221), and a bomb the water took does the same at the end of
// its sink (§ When the third bomb comes down on water); mode 2 is
// lib/game/blastCamera.ts. `objects/airship.md`: 57's cargo arm hands it the
// pig in mode 0x0A (0x49B1B6..0x49B1C5). lib/game/strikeCamera.ts,
// lib/game/airships.ts.

import { test, expect } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import type { TerrainTile } from '../src/lib/formats/pmg'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBlastCamera } from '../src/lib/game/blastCamera'
import type { BlastCamera } from '../src/lib/game/blastCamera'
import { ROW_REACH } from '../src/lib/game/blastView'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { STEP_SECONDS } from '../src/lib/game/engine'
import { BOMB_LOADS, Cargo, STRIKE_BACK, STRIKE_HEIGHT } from '../src/lib/game/airship'
import { createAirships } from '../src/lib/game/airships'
import type { Airships } from '../src/lib/game/airships'
import { AIRSHIP_BOMB } from '../src/lib/game/grenade'
import type { Lobbed } from '../src/lib/game/grenade'
import { createLobs } from '../src/lib/game/lobs'
import type { Lobs } from '../src/lib/game/lobs'
import { ObstacleField } from '../src/lib/game/obstacles'
import type { Point } from '../src/lib/game/pose'
import { STILL_STICK } from '../src/lib/game/stick'
import {
  SEAT_RANGE,
  StrikeLook,
  createStrikeCamera,
  seatOf,
  strikeShot
} from '../src/lib/game/strikeCamera'
import type { StrikeCamera } from '../src/lib/game/strikeCamera'
import { along, bearingPitch, ftol } from '../src/lib/game/targetView'
import { SINK_FRAMES, SINK_STEP } from '../src/lib/game/waterSink'
import { terrain } from './fixture'

/** Which bomb of 58's five the camera goes down with: `[veh+0x14C] == 2`
 * (0x49B5E1), the third. */
const FOLLOWED_BOMB = BOMB_LOADS[Cargo.Bombs].followed

/** Flat ground at height 0, so the ceiling is 0 too. */
const field = terrain(() => 0)
const ceiling = field.peak
const target = { x: 1000, y: 0, z: -2000 }

const pigAt = (x: number, z: number): Pig => {
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    spawns: [{ x, z, heading: 0, pigClass: 14 }]
  })
  return game.players[0].pigs[0]
}

/** What the strike camera handed mode 2: a marker, from where it stood. */
interface Marked {
  eye: Point
  at: Point
}

interface Strike {
  lobs: Lobs
  airships: Airships
  camera: StrikeCamera
  released: Pig[]
  events: BattleEvent[]
  markers: Marked[]
}

/** A battle of lobs on the flat ground with nobody in it — its tiles
 * `tile`'s — an airship sender whose bombs go into it, and the camera between
 * them; what it hands mode 2 is kept, and passed on to `blast` when given. */
const strike = (
  tile: (x: number, z: number) => Partial<TerrainTile> = () => ({}),
  blast: Pick<BlastCamera, 'marker'> | null = null
): Strike => {
  const events: BattleEvent[] = []
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0, tile),
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    (event) => events.push(event)
  )
  const markers: Marked[] = []
  const camera = createStrikeCamera({
    blast: {
      marker: (eye, at) => {
        markers.push({ eye: { ...eye }, at: { ...at } })
        if (blast !== null) blast.marker(eye, at)
      }
    }
  })
  const released: Pig[] = []
  const airships = createAirships(
    { ceiling, lobs, camera, release: (pig) => released.push(pig), finished: () => {} },
    () => {}
  )
  return { lobs, airships, camera, released, events, markers }
}

/** One engine step of everything, in the engine's order: the lobs, the
 * airships, then the camera (lib/game/engine.ts). */
const step = ({ lobs, airships, camera }: Strike): void => {
  lobs.update(STEP_SECONDS)
  airships.update(STEP_SECONDS)
  camera.update(lobs)
}

test.describe('the seat', () => {
  test('4096 from the aimed point along (−bearing), level with the airship', { tag: '@nodata' }, () => {
    for (const bearing of [0, 0x123, 0x400, 0xa00, 0xfff]) {
      const seat = seatOf(target, bearing, ceiling)
      // exe: objects/airship-camera.md, 0x4705AB..0x4705C7 — 0x44E620(0x1000,
      // (−[pig+0x30E]) & 0xFFF) added to the aimed point.
      expect(SEAT_RANGE).toBe(0x1000)
      const off = along(SEAT_RANGE, -bearing & 0xfff)
      expect(seat.x).toBe(target.x + off.x)
      expect(seat.z).toBe(target.z + off.z)
      expect(Math.hypot(seat.x - target.x, seat.z - target.z)).toBeCloseTo(SEAT_RANGE, -1)
      // exe: 0x4705EB..0x470612 — the ceiling + 0x800 for kind 5, the height
      // the sender puts the airship at (0x4704A8).
      expect(seat.y).toBe(ceiling - STRIKE_HEIGHT)
      // A quarter turn round from where the airship comes in: it starts
      // 16384 back along (−0x400 − bearing) (0x470472), +0x400 from the seat's.
      const start = along(STRIKE_BACK, (-0x400 - bearing) & 0xfff)
      const dot = off.x * start.x + off.z * start.z
      expect(Math.abs(dot) / (SEAT_RANGE * STRIKE_BACK)).toBeLessThan(1e-3)
    }
  })

  test('sending the airship puts the camera there, on the airship', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0x123, Cargo.Bombs)
    // exe: 0x4705D1 — 0x49EC20(cam, airship); 0x4705E0 — mode 1.
    const view = world.camera.view()
    expect(view).toEqual({ look: StrikeLook.Ship, seat: seatOf(target, 0x123, ceiling), ship: 0 })
  })
})

test.describe('the third bomb', () => {
  test('the camera goes down with the third, straight down; the seat stays', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0, Cargo.Bombs)
    const seat = seatOf(target, 0, ceiling)
    const bombs: Lobbed[] = []
    let followed: Lobbed | null = null
    for (let n = 0; n < 4000 && world.airships.flights()[0].dropped < 5; n++) {
      step(world)
      const view = world.camera.view()
      // Each new one is made in this step's airship update, after the lobs
      // have moved, so it is still in the list.
      for (const bomb of world.lobs.all()) {
        if (bomb.skill === AIRSHIP_BOMB && !bombs.includes(bomb)) bombs.push(bomb)
      }
      if (bombs.length <= FOLLOWED_BOMB) {
        // exe: 0x49B5E1 — only `[veh+0x14C] == 2`; before it, still the airship.
        expect(view?.look).toBe(StrikeLook.Ship)
      } else if (view?.look === StrikeLook.Bomb) {
        followed = bombs[FOLLOWED_BOMB]
        // exe: 0x49B616 — 0x49EC20(cam, the bomb), the mode untouched: the
        // seat is where it stands still.
        expect(view.bomb).toBe(followed.id)
        expect(view.seat).toEqual(seat)
      }
    }
    expect(bombs).toHaveLength(5)
    expect(followed).toBe(bombs[2])
    // exe: objects/airship.md § Over the target — the third leaves with aim
    // 0xC00, straight down (aim (n − 4) << 9 at 0x49B35C..0x49B37D).
    expect(Math.abs(bombs[2].vx) + Math.abs(bombs[2].vz)).toBeLessThan(1e-6)
  })

  test('R2: at its burst the camera goes to mode 2 on a marker there, from the seat', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0, Cargo.Bombs)
    const seat = seatOf(target, 0, ceiling)
    let riding: Lobbed | null = null
    for (let n = 0; n < 8000 && world.markers.length === 0; n++) {
      step(world)
      const view = world.camera.view()
      if (view?.look === StrikeLook.Bomb) riding = world.lobs.all().find((one) => one.id === view.bomb) ?? riding
    }
    if (riding === null) throw new Error('the camera never rode the bomb')
    // exe: objects/airship-camera.md, 0x4341A5..0x434221 — the bomb the camera
    // is on, bursting, puts it on a marker at the bomb's own point (0x434212)
    // in mode 2 (0x434221); the camera stands where mode 1 left it, the seat.
    expect(world.markers).toEqual([{ eye: seat, at: { x: riding.x, y: riding.y, z: riding.z } }])
    // On the ground under the airship, which stopped over the target.
    const [{ at }] = world.markers
    expect(Math.abs(at.y)).toBeLessThan(200)
    expect(Math.hypot(at.x - target.x, at.z - target.z)).toBeLessThan(0x88 + 1)
    // The strike has let the camera go: mode 2 has it.
    expect(world.camera.view()).toBeNull()
    // …and the other two bombs, still to burst, take nothing (0x4341A5: only
    // the bomb the camera is on).
    for (let n = 0; n < 4000 && world.lobs.all().length > 0; n++) step(world)
    expect(world.markers).toHaveLength(1)
    expect(world.camera.view()).toBeNull()
  })

  test('R2: mode 2 holds on the burst while nothing moves, then swings onto the thrown pig', { tag: '@nodata' }, () => {
    const game = new Game({
      players: [{ name: 'A', pigNames: ['one'] }],
      spawns: [{ x: target.x + 3000, z: target.z + 1500, heading: 0, pigClass: 14 }]
    })
    const [thrown] = game.players[0].pigs
    let aloft = false
    const blast = createBlastCamera({
      pigs: () => [thrown],
      height: () => 0,
      surface: () => 0,
      aloft: () => aloft,
      lastMove: () => (aloft ? 24 ** 2 + 36 ** 2 : 0),
      motion: () => (aloft ? { vx: 600, vy: -900, vz: 0 } : { vx: 0, vy: 0, vz: 0 }),
      walkingHome: () => false,
      inside: () => false,
      pressCut: () => null
    })
    const world = strike(() => ({}), blast)
    world.airships.launch(target, 0x300, Cargo.Bombs)
    for (let n = 0; n < 8000 && world.markers.length === 0; n++) step(world)
    const [{ eye, at }] = world.markers
    const opened = blast.pose()
    if (opened === null) throw new Error('mode 2 did not open')
    // exe: objects/airship-camera.md § Mode 1 — the camera stands at the seat
    // and turns on its subject every frame: 0x44E8E0 on the two positions as
    // words (0x4A11E9..0x4A12F6), written by the camera's setter vtable +0x48
    // = 0x4A0220 into `[cam+0x88]`/`[cam+0x8C]`, which mode 2 reads
    // (weapons/fire/follow-camera.md, 0x4A139B, 0x4A13A1). Height up here.
    const up = (p: Point): Point => ({ x: ftol(p.x), y: ftol(-p.y), z: ftol(p.z) })
    expect(opened.camera).toEqual(up(eye))
    expect({ yaw: opened.yaw, pitch: opened.pitch }).toEqual(bearingPitch(up(eye), up(at)))
    // exe: 0x4A166D — nothing moving, the handler returns once its latch is
    // up: the camera stays at the seat, looking at the burst.
    const still = { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK }
    blast.update(1, still)
    expect(blast.pose()).toEqual(opened)
    // exe: 0x4A0250 — the pig the blast threw, its body awake and moving, is
    // picked and the view swings onto it a sixth of the gap a frame
    // (0x4A1764..0x4A1846).
    aloft = true
    for (let k = 0; k < 50; k++) {
      thrown.position.x += 24
      thrown.position.y -= 36
      blast.update(FRAME_SECONDS, still)
    }
    const swung = blast.pose()
    if (swung === null) throw new Error('mode 2 let go')
    const toPig = bearingPitch(up(eye), { x: thrown.position.x, y: -thrown.position.y, z: thrown.position.z }).yaw
    const off = (yaw: number): number => Math.abs((((yaw - toPig) % 4096) + 6144) % 4096 - 2048)
    expect(off(swung.yaw)).toBeLessThan(off(opened.yaw))
    expect(off(swung.yaw)).toBeLessThan(0x40)
  })

  test('R2: the marker\'s probe reaches row 2\'s 7500', { tag: '@nodata' }, () => {
    // exe: objects/airship-camera.md, mode 2's row 0x4D9534 = 7500; SetSubject
    // zeroes `[cam+0x7A]` for the marker (0x49ED5C) and nothing sets it before
    // SetMode(2, 0) (weapons/fire/shockwave-camera.md § The probe reaches 7500).
    expect(ROW_REACH).toBe(7500)
  })

  test('the third is not followed once the camera is off this airship', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0, Cargo.Bombs)
    const [first] = world.airships.flights()
    for (let n = 0; n < 4000 && !first.hovering; n++) step(world)
    // A second airship, sent while the first hovers, seats the camera on
    // itself (0x4705D1): the first's arm finds the camera not on it
    // (0x49B611) and leaves it be.
    world.airships.launch({ x: -9000, y: 0, z: 9000 }, 0x800, Cargo.Bombs)
    for (let n = 0; n < 4000 && first.dropped < 3; n++) step(world)
    expect(first.dropped).toBe(3)
    expect(world.camera.view()).toEqual({ look: StrikeLook.Ship, seat: seatOf({ x: -9000, y: 0, z: 9000 }, 0x800, ceiling), ship: 1 })
  })

  test('R4: over water the third is doused, the camera turns down after it as it sinks, then mode 2 on where it sank', { tag: '@nodata' }, () => {
    // Water on the tiles round the target alone: the bombs fanned ahead and
    // behind come down on dry ground and burst.
    const near = (x: number, z: number): boolean => Math.abs(x - target.x) < 600 && Math.abs(z - target.z) < 600
    const world = strike((x, z) => (near(x, z) ? { type: TILE_WATER | 4 } : {}))
    world.airships.launch(target, 0, Cargo.Bombs)
    const seat = seatOf(target, 0, ceiling)
    let third: Lobbed | null = null
    let touch: number | null = null
    const sunk: number[] = []
    let burstsWhileSinking = 0
    for (let n = 0; n < 8000 && world.markers.length === 0; n++) {
      const heard = world.events.length
      step(world)
      const view = world.camera.view()
      if (view?.look === StrikeLook.Bomb) third = world.lobs.all().find((one) => one.id === view.bomb) ?? third
      if (third === null || !third.doused || world.markers.length > 0) continue
      // Where the water touched it: the douse's own report. The body is never
      // there after a step (water-douse.md § Step by step).
      if (touch === null) {
        const doused = world.events.slice(heard).find((event) => event.kind === 'doused')
        if (doused === undefined || doused.kind !== 'doused') throw new Error('the third was doused untold')
        touch = doused.at.y
      }
      // exe: objects/airship-camera.md § When the third bomb comes down on
      // water — the douse touches no camera for kind 2 (0x437D69, 0x437D8C):
      // mode 1 stays on the bomb, and the handler reads the body the sink
      // lowers (0x4A1254..0x4A12D7, 0x435FC5).
      expect(view).toEqual({ look: StrikeLook.Bomb, seat, bomb: third.id })
      if (sunk[sunk.length - 1] !== third.y) sunk.push(third.y)
      // exe: 0x4341A5, 0x435814 — another bomb bursting is not the subject,
      // and takes nothing.
      burstsWhileSinking += world.events.slice(heard).filter((event) => event.kind === 'blasted').length
    }
    if (third === null || touch === null) throw new Error('the third bomb was not doused')
    // exe: 0x437C92 — straight down it plunges, class 0, and is doused
    // whatever its speed, never skimmed.
    expect(world.events.filter((event) => event.kind === 'skimmed')).toHaveLength(0)
    // exe: weapons/fire/water-douse.md § Step by step — 0x20 a frame
    // (0x435FCA) for 0x19 frames (0x437D3B), the first in the douse's own step
    // (0x4A8955, then 0x4A895A): mode 1, updated after each step, turned onto
    // 32, 64, … 800 under the touch, never onto the touch itself.
    expect(sunk.map((y) => y - touch)).toEqual(Array.from({ length: SINK_FRAMES }, (_, k) => (k + 1) * SINK_STEP))
    expect(burstsWhileSinking).toBeGreaterThan(0)
    // exe: 0x4357F9..0x435886 — at the sink's end, step 26, the common tail
    // puts the marker where the body is, 800 under the touch where mode 1 last
    // looked, in mode 2.
    expect(world.markers).toEqual([{ eye: seat, at: { x: third.x, y: touch + SINK_FRAMES * SINK_STEP, z: third.z } }])
    expect(world.camera.view()).toBeNull()
  })
})

test.describe('57 SPECIAL OPS', () => {
  test('the airlift seats the camera the same way, and the drop hands it the pig', { tag: '@nodata' }, () => {
    const world = strike()
    const hero = pigAt(0, 0)
    world.airships.airlift(target, 0x300, hero)
    // exe: objects/airship-camera.md — 57 reaches the same sender 0x470430
    // (0x469B58), whose tail seats the camera (0x4705D1).
    expect(world.camera.view()).toEqual({ look: StrikeLook.Ship, seat: seatOf(target, 0x300, ceiling), ship: 0 })
    for (let n = 0; n < 4000 && world.released.length === 0; n++) {
      step(world)
      if (world.released.length === 0) expect(world.camera.view()?.look).toBe(StrikeLook.Ship)
    }
    expect(world.released).toEqual([hero])
    // exe: objects/airship.md, 0x49B1B6..0x49B1C5 — 0x49EC20(pig), mode 0x0A.
    expect(world.camera.view()).toEqual({ look: StrikeLook.Pig, pig: hero.id })
  })
})

test('the turn handed over, the camera is the turn\'s again', { tag: '@nodata' }, () => {
  const camera = createStrikeCamera({ blast: { marker: () => {} } })
  camera.seat(0, target, 0, ceiling)
  // exe: objects/airship-camera.md § When it hands back — the pass 0x497760
  // at the end of mode 13's wait moves the camera on.
  camera.clear()
  expect(camera.view()).toBeNull()
})

test('a snapshot\'s copy is data: the live camera moving does not move it', { tag: '@nodata' }, () => {
  const camera = createStrikeCamera({ blast: { marker: () => {} } })
  camera.seat(0, target, 0, ceiling)
  const shot = strikeShot(camera.view())
  camera.clear()
  expect(shot).toEqual({ look: StrikeLook.Ship, seat: seatOf(target, 0, ceiling), ship: 0 })
})
