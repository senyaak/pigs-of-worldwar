// PHASE 002 (domain) — the camera a strike airship takes: the seat beside the
// target, the third bomb, its burst, and 57's pig. Pure.
//
// `objects/airship-camera.md` (the disasm repo): the sender 0x470430 seats
// the camera (0x4705AB..0x47064E) on the airship in mode 1 (0x4705D1,
// 0x4705E0); 58's cargo arm hands it the third bomb (0x49B5E1..0x49B616); that
// bomb's destructor puts it on the burst in mode 2 (0x4341A5..0x434221).
// `objects/airship.md`: 57's cargo arm hands it the pig in mode 0x0A
// (0x49B1B6..0x49B1C5). lib/game/strikeCamera.ts, lib/game/airships.ts.

import { test, expect } from '@playwright/test'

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
import {
  SEAT_RANGE,
  StrikeLook,
  createStrikeCamera,
  seatOf,
  strikeShot
} from '../src/lib/game/strikeCamera'
import type { StrikeCamera } from '../src/lib/game/strikeCamera'
import { along } from '../src/lib/game/targetView'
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

/** A battle of lobs on the flat ground with nobody in it, an airship sender
 * whose bombs go into it, and the camera between them. */
const strike = (): { lobs: Lobs; airships: Airships; camera: StrikeCamera; released: Pig[] } => {
  const lobs = createLobs(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: field,
      obstacles: new ObstacleField([]),
      mines: { tread: () => false } as never,
      pose: { boneToWorld: () => null },
      random: () => 0
    },
    () => {}
  )
  const camera = createStrikeCamera()
  const released: Pig[] = []
  const airships = createAirships(
    { ceiling, lobs, camera, release: (pig) => released.push(pig) },
    () => {}
  )
  return { lobs, airships, camera, released }
}

/** One engine step of everything, in the engine's order: the lobs, the
 * airships, then the camera (lib/game/engine.ts). */
const step = ({ lobs, airships, camera }: ReturnType<typeof strike>): void => {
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

  test('at its burst the camera holds on the point it went off at', { tag: '@nodata' }, () => {
    const world = strike()
    world.airships.launch(target, 0, Cargo.Bombs)
    const seat = seatOf(target, 0, ceiling)
    let last: { x: number; y: number; z: number } | null = null
    for (let n = 0; n < 8000; n++) {
      step(world)
      const view = world.camera.view()
      if (view?.look === StrikeLook.Bomb) {
        const bomb = world.lobs.all().find((one) => one.id === view.bomb)
        if (bomb) last = { x: bomb.x, y: bomb.y, z: bomb.z }
      }
      if (view?.look === StrikeLook.Burst) break
    }
    const view = world.camera.view()
    // exe: 0x4341A5..0x434221 — the bomb the camera is on, bursting, puts it
    // on a marker at the bomb's own point in mode 2; with no pig moving mode
    // 2 writes back where it stands (0x4A166D, 0x4A1986..0x4A19D0).
    expect(view?.look).toBe(StrikeLook.Burst)
    if (view?.look !== StrikeLook.Burst || last === null) throw new Error('no burst seen')
    expect(view.seat).toEqual(seat)
    // On the ground under the airship, which stopped over the target.
    expect(Math.abs(view.at.y)).toBeLessThan(200)
    expect(Math.hypot(view.at.x - target.x, view.at.z - target.z)).toBeLessThan(0x88 + 1)
    // …and the other two bombs, still to burst, take nothing (0x4341A5: only
    // the bomb the camera is on).
    for (let n = 0; n < 4000 && world.lobs.all().length > 0; n++) step(world)
    expect(world.camera.view()).toEqual(view)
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

  test('a third bomb the water takes hands the camera on as a burst does', { tag: '@nodata' }, () => {
    const camera = createStrikeCamera()
    camera.seat(0, target, 0, ceiling)
    const bomb = { id: 7, x: 1, y: 2, z: 3, doused: true } as Lobbed
    camera.bombAway(0, bomb)
    camera.update({ all: () => [], heir: () => null })
    // exe: 0x4328C9 — a doused shot leaves the destructor through the quiet
    // flag's test to its common tail, 0x4357F9..0x435886: the camera on this
    // shot and not in mode 2, with the gate set at 0x4327FE that only the
    // arms moving the camera themselves clear (the kind-2 arm at 0x434226),
    // it puts a marker at the shot's place as the subject (0x435878) in mode
    // 2 (0x435886) — the burst's own view (senyaak/pigs-disasm#267).
    expect(camera.view()).toEqual({ look: StrikeLook.Burst, seat: seatOf(target, 0, ceiling), at: { x: 1, y: 2, z: 3 } })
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
  const camera = createStrikeCamera()
  camera.seat(0, target, 0, ceiling)
  // exe: objects/airship-camera.md § When it hands back — the pass 0x497760
  // at the end of mode 13's wait moves the camera on.
  camera.clear()
  expect(camera.view()).toBeNull()
})

test('a snapshot\'s copy is data: the live camera moving does not move it', { tag: '@nodata' }, () => {
  const camera = createStrikeCamera()
  camera.seat(0, target, 0, ceiling)
  const shot = strikeShot(camera.view())
  camera.clear()
  expect(shot).toEqual({ look: StrikeLook.Ship, seat: seatOf(target, 0, ceiling), ship: 0 })
})
