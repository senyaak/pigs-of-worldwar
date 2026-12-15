// PHASE 002 (domain) — A BLAST SPINS THE PIG IT THROWS.
//
// Play: "Летящая свинья вроде ещё крутится вокруг своей оси." The exe agrees,
// and the whole of it is one dword on the pig (`movement/flight-spin.md`): a
// blast's sweep adds twice its push to it under a coin's sign, the flying arm
// turns the pig by it every frame, every contact in flight halves it and the
// settle zeroes it. Nothing else writes it, so a blade's or a bullet's throw
// does not turn the pig at all (lib/game/spin.ts).

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { PIG_MASS, burst, flingSpeed } from '../src/lib/game/blast'
import { blastReach } from '../src/lib/game/grenade'
import { DAMAGE_UNIT } from '../src/lib/game/projectile'
import { FRAME_SECONDS, fromExeSpeed } from '../src/lib/game/ballistics'
import { createTumbles, flingVelocity } from '../src/lib/game/tumble'
import type { Tumbles } from '../src/lib/game/tumble'
import { createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import type { LocomotionState } from '../src/lib/game/locomotion'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import { SPIN_UNITS, blastSpin, halveSpin, spinTurn } from '../src/lib/game/spin'
import type { Spin } from '../src/lib/game/spin'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { NO_BODY } from '../src/lib/game/body'
import { createBus } from '../src/lib/game/events'
import { die } from '../src/lib/game/health'
import { createChase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'

const STILL = { walk: 0, turn: 0, jump: false }

/** A grenade's row: 30 points over 1024, FORCE 2600 (`weapons/fire/phantom-sweep.md`,
 * the force column). */
const GRENADE_FORCE = 2600
const GRENADE = { damage: 30 * DAMAGE_UNIT, reach: blastReach(1024), force: GRENADE_FORCE }

/** A body whose centre stands 100 over its soles. */
const BODY = { footOffset: 100, crownRise: 80 }

const pigAt = (x: number, z: number, id = 1): Pig =>
  ({
    id,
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

/** The flight `tumbles` keeps for this pig; a spec that asks for one expects it. */
const flightOf = (tumbles: Tumbles, pig: Pig): LocomotionState => {
  const flight = tumbles.flight(pig)
  if (flight === undefined) throw new Error(`pig ${pig.id} is not being thrown`)
  return flight
}

/** One pig standing at the origin, a burst at `at`, and every spin the blast
 * handed out — with how many coins it rolled. */
function spun(
  at: { x: number; y: number; z: number },
  coin: number,
  charge: { damage: number; reach: number; force?: number } = GRENADE,
  dead = false
): { spins: Spin[]; rolls: number; flung: number } {
  const game = new Game({
    players: [{ name: 'Tommy', pigNames: ['Nobby'] }],
    spawns: [{ x: 0, z: 0, y: 0, body: BODY }]
  })
  const pig = game.currentPig
  if (dead) die(pig)
  const spins: Spin[] = []
  let rolls = 0
  let flung = 0
  burst(
    at,
    charge,
    {
      pigs: () => [pig],
      targets: [],
      present: () => true,
      training: false,
      fling: () => void flung++,
      wake: () => true,
      spin: {
        coin: () => {
          rolls++
          return coin
        },
        add: (_pig, amount) => void spins.push(amount)
      }
    },
    createBus().emit
  )
  return { spins, rolls, flung }
}

test('a grenade under the trotters spins the pig by twice its doubled push, the sign a coin', { tag: '@nodata' }, () => {
  // The burst at the soles, the body centre 100 over it. The push falls off
  // from the burst itself, `1 − 3d/4R` with R the row's 1024
  // (`weapons/fire/blast-push-projectile.md`, 0x40A726..0x40A7D5), so it is
  // 2600/30 · (1 − 300/4096) = 80.3 a frame; the exe's add puts TWICE that in
  // the vertical whatever the direction (`weapons/fire/phantom-sweep.md`,
  // 0x40A82A..0x40A83A), so its length is 160.6 and the spin twice the
  // truncated 160 (`movement/flight-spin.md`, 0x40A3CF..0x40A3D6, 0x40A3F4..0x40A414).
  const push = (GRENADE_FORCE / PIG_MASS) * (1 - (3 * 100) / (4 * 1024))
  expect(Math.trunc(push * 2)).toBe(160)
  // exe: movement/flight-spin.md, 0x40A3EB — the coin's bit clear takes it away…
  expect(spun({ x: 0, y: 0, z: 0 }, 0.25).spins).toEqual([-320])
  // …and set adds it.
  expect(spun({ x: 0, y: 0, z: 0 }, 0.75).spins).toEqual([320])
})

test('a burst beside the pig spins it by the length of the whole add, sideways and up', { tag: '@nodata' }, () => {
  // Level with the centre and 300 out: the unit line is along x, the add is
  // (M, 2M, 0)/30 with M/30 = 86.67 · (1 − 900/4096) = 67.6, whose length is
  // √5 × 67.6 = 151.2 — 302 a frame (exe: weapons/fire/phantom-sweep.md,
  // 0x40A500; weapons/fire/blast-push-projectile.md, 0x40A726..0x40A7D5;
  // movement/flight-spin.md, 0x40A3CF..0x40A414).
  expect(spun({ x: -300, y: -100, z: 0 }, 0.75).spins).toEqual([302])
  // …and the whole 2600's push sideways, √5 × 86.67 = 193.8, spins 386.
  expect(blastSpin(GRENADE_FORCE / PIG_MASS, { x: 300, y: 0, z: 0 }, 0.75)).toBe(386)
  // Straight up from a zero distance: the exe's direction is (0, 1, 0).
  expect(blastSpin(GRENADE_FORCE / PIG_MASS, { x: 0, y: 0, z: 0 }, 0.75)).toBe(346)
})

test('a blast with no force pushes nothing and rolls no coin; a corpse is pushed and not spun', { tag: '@nodata' }, () => {
  // A gas's phantom stops before the push half (`weapons/fire/phantom-sweep.md`,
  // the push gate), and the spin is inside the push half (0x40A3B1).
  const gas = spun({ x: 0, y: 0, z: 0 }, 0.75, { damage: 30 * DAMAGE_UNIT, reach: blastReach(512), force: 0 })
  expect(gas.spins).toEqual([])
  expect(gas.rolls).toBe(0)
  // A dead pig takes the spin in the exe but never flies, and only the flying
  // arm turns it (`movement/flight-spin.md` § Open, 0x46EA9F): nothing shows.
  const corpse = spun({ x: 0, y: 0, z: 0 }, 0.75, GRENADE, true)
  expect(corpse.flung).toBe(1)
  expect(corpse.spins).toEqual([])
})

test('a contact halves the spin toward zero', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md, 0x47724B..0x47725C and 0x4776D2..0x4776DF —
  // a signed halving that rounds toward zero, so 1 and −1 both become 0.
  expect(halveSpin(346)).toBe(173)
  expect(halveSpin(173)).toBe(86)
  expect(halveSpin(-173)).toBe(-86)
  expect(halveSpin(1)).toBe(0)
  expect(halveSpin(-1)).toBe(0)
  // exe: 0x46EACA — the yaw moves by the spin once a frame, 4096ths of a turn.
  expect(spinTurn(SPIN_UNITS, FRAME_SECONDS)).toBeCloseTo(2 * Math.PI, 12)
})

/**
 * A pig thrown 45° along +z at a grenade's core push on flat ground, with
 * `spin` on its flight, stepped to the end of the get-up: every frame's turn,
 * the spin before and after it, whether the frame was a contact and whether it
 * began in the air. The flight `tumbles` steps for a pig (lib/game/tumble.ts)
 * is this same state; it is stepped bare here so the contact record survives
 * the frame.
 */
function flight(
  spin: Spin,
  ejected = false,
  struck = false
): { turned: number; before: Spin; after: Spin; contact: boolean; aloft: boolean; settled: boolean }[] {
  const flat = terrain(() => 0)
  const state = createLocomotion(flat, 0, 0, 0)
  const { vx, vy, vz } = flingVelocity(flingSpeed(GRENADE_FORCE, 1), 0)
  state.airborne = { vx, vy, vz, bouncing: true, pushIn: null, ejected, touched: struck, hurled: true }
  state.spin = spin
  const frames: { turned: number; before: Spin; after: Spin; contact: boolean; aloft: boolean; settled: boolean }[] = []
  while ((state.airborne !== null || state.getUp > 0) && frames.length < 400) {
    const was = state.heading
    const before = state.spin
    const aloft = state.airborne !== null
    updateLocomotion(state, flat, STILL, FRAME_SECONDS)
    frames.push({
      turned: state.heading - was,
      before,
      after: state.spin,
      contact: state.impact !== null,
      aloft,
      settled: aloft && state.airborne === null
    })
  }
  expect(state.airborne, 'the flight ended').toBeNull()
  return frames
}

test('a thrown pig turns by its spin every frame in the air, halved at each contact, still once it settles', { tag: '@nodata' }, () => {
  const frames = flight(346)
  const contacts = frames.filter((frame) => frame.contact)
  expect(contacts.length, 'the toss bounces at least once before it settles').toBeGreaterThan(1)
  for (const frame of frames) {
    // exe: movement/flight-spin.md, 0x46EA9F..0x46EADC — every frame the pig is
    // flying, the yaw moves by the spin; on the ground it does not move at all.
    expect(frame.turned).toBeCloseTo(frame.aloft ? spinTurn(frame.before, FRAME_SECONDS) : 0, 9)
    // exe: 0x47724B..0x47725C — every contact halves it; 0x471600 — the settle,
    // the contact that ends the flight, zeroes what is left.
    const expected = frame.settled ? 0 : frame.contact ? halveSpin(frame.before) : frame.before
    expect(frame.after).toBe(expected)
  }
  // The first contact took 346 to 173, and the pig ends still.
  expect(contacts[0].after).toBe(173)
  expect(frames[frames.length - 1].after).toBe(0)
})

test('a pig nobody is driving faces the way its flight turns it', { tag: '@nodata' }, () => {
  // The flight `tumbles` keeps is the pig's one owner while it flies, so the
  // turn the spin makes is the pig's own facing, which is what is drawn
  // (three/squad.ts `place`).
  const flat = terrain(() => 0)
  const pig = pigAt(0, 0)
  const tumbles = createTumbles(
    { query: flat, pigs: () => [pig], obstacles: new ObstacleField([]), mines: { tread: () => false }, training: false, random: () => 0 },
    () => {}
  )
  tumbles.fling(pig, flingVelocity(flingSpeed(GRENADE_FORCE, 1), 0))
  const state = flightOf(tumbles, pig)
  state.spin = 346
  tumbles.update(FRAME_SECONDS)
  // exe: movement/flight-spin.md, 0x46EACA — one frame of a spin of 346.
  expect(pig.heading).toBeCloseTo(spinTurn(346, FRAME_SECONDS), 9)
  expect(pig.heading).toBe(state.heading)
})

test('a blade’s throw and a bullet’s knockdown do not turn the pig at all', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md § Every place the dword 0x220 occurs — the
  // blast's sweep is the only writer of a non-zero spin, so a melee throw
  // (`ejected`) and a bullet's (`struck`) fly with none.
  for (const thrown of [flight(0, true), flight(0, false, true)]) {
    for (const frame of thrown) expect(frame.turned).toBe(0)
  }
})

test('a landing the wall throws back out carries the halved spin into the hop', { tag: '@nodata' }, () => {
  // A whole-tile wall: blocked ground, where an arrival under 50 a frame is
  // thrown out on the landing frame without a settle (`movement/landing.md`,
  // 0x471045), so the spin the contact halved flies on
  // (`movement/flight-spin.md` § The settle zeroes it).
  const wall = terrain(
    () => 0,
    () => ({ type: 0x80, slip: 0 })
  )
  const state = createLocomotion(wall, 0, 0, 0)
  state.y = -5
  state.airborne = { vx: 0, vy: fromExeSpeed(10), vz: 0, bouncing: true, pushIn: null, hurled: true }
  state.spin = 100
  updateLocomotion(state, wall, STILL, FRAME_SECONDS)
  expect(state.airborne?.ejected, 'thrown back out of the wall').toBe(true)
  // exe: 0x47724B..0x47725C — halved by the contact, and not zeroed.
  expect(state.spin).toBe(50)
  const was = state.heading
  updateLocomotion(state, wall, STILL, FRAME_SECONDS)
  // exe: 0x46EACA — the hop is flying, and turns by what is left.
  expect(state.heading - was).toBeCloseTo(spinTurn(50, FRAME_SECONDS), 9)
})

test('a flight that meets an object halves its spin once, however long it is held there', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md, 0x4776D2..0x4776DF — a contact with an object
  // in flight halves it; movement/pig-contact.md — the exe's pig bounces off
  // the face, one contact, so one halving. Here everything in the way of the
  // step is an object, and the flight stays held against it (the stall, a
  // `[gap]` in docs/facts/movement.md), its frames no contacts.
  const flat = terrain(() => 0)
  const wallOfBoxes: Obstruction = { ...NO_OBSTACLES, blocks: () => true }
  const state = createLocomotion(flat, 0, 0, 0)
  state.y = -2000
  state.airborne = { vx: 0, vy: 0, vz: fromExeSpeed(40), bouncing: true, pushIn: null, hurled: true }
  state.spin = 100
  updateLocomotion(state, flat, STILL, FRAME_SECONDS, wallOfBoxes)
  expect(state.spin).toBe(50)
  for (let frame = 0; frame < 5; frame++) updateLocomotion(state, flat, STILL, FRAME_SECONDS, wallOfBoxes)
  expect(state.spin, 'the stall is one meeting').toBe(50)
})

test('an airship’s drop does not turn until it first touches', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md — only the flying arm, `[pig+0x21C]`, turns the
  // pig; the drop's `[pig+0x224]` becomes flying at its first touch
  // (`objects/airship.md`, 0x477287..0x477299).
  const flat = terrain(() => 0)
  const state = createLocomotion(flat, 0, 0, 0)
  state.y = -5000
  state.airborne = { vx: 0, vy: 250, vz: 0, bouncing: true, pushIn: null, hurled: true, dropped: true }
  state.spin = 100
  updateLocomotion(state, flat, STILL, FRAME_SECONDS)
  expect(state.heading).toBe(0)
})

test('a flyer that bowls a pig over has met an object, and its spin halves', { tag: '@nodata' }, () => {
  // exe: movement/flight-spin.md, 0x4776D2..0x4776DF — the object contact, which
  // is where a flying pig meets another (lib/game/tumble.ts `BARGE_SPEED`, 0x477842).
  const flat = terrain(() => 0)
  const flyer = pigAt(0, 0, 1)
  flyer.position.y = -150
  const stander = pigAt(0, 100, 2)
  const shoved: number[] = []
  const tumbles = createTumbles(
    {
      query: flat,
      pigs: () => [flyer, stander],
      obstacles: new ObstacleField([]),
      mines: { tread: () => false },
      training: false,
      random: () => 0,
      shove: (pig) => void shoved.push(pig.id)
    },
    () => {}
  )
  // A flyer a little over the ground and inside the other pig's reach: the
  // first frame meets it, well before any landing.
  tumbles.fling(flyer, { vx: 0, vy: 0, vz: fromExeSpeed(5) })
  const state = flightOf(tumbles, flyer)
  state.spin = 200
  tumbles.update(FRAME_SECONDS)
  expect(state.airborne, 'still in the air').not.toBeNull()
  expect(state.spin).toBe(halveSpin(200))
  expect(shoved, 'the flyer met the pig standing in its way').toEqual([2])
})

test('the camera on a thrown pig aims at where it is, never at which way it faces', { tag: '@nodata' }, () => {
  // exe: weapons/fire/shot-camera-modes.md, 0x4A11E0..0x4A1318 — mode 1 writes no
  // position and aims along the line from the camera to the subject
  // (0x44E8E0 at 0x4A12F6); weapons/fire/follow-camera.md, 0x4A1764 — mode 2
  // turns onto the bearing from the camera to the pig. Neither reads the
  // pig's yaw, so a spinning subject turns no camera. The remake's thrown-pig
  // camera is `watch` (three/battle/watch.ts, `flungWatch`).
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 100000)
  const chase = createChase(camera, terrain(() => 0))
  chase.follow({ x: 0, y: 0, z: -3000, heading: 0, swimming: false }, 0, 0, null, 'chase')
  const stood = camera.position.clone()
  const flat = terrain(() => 0)
  const pig = pigAt(0, 0)
  const tumbles = createTumbles(
    { query: flat, pigs: () => [pig], obstacles: new ObstacleField([]), mines: { tread: () => false }, training: false, random: () => 0 },
    () => {}
  )
  tumbles.fling(pig, flingVelocity(flingSpeed(GRENADE_FORCE, 1), 0))
  flightOf(tumbles, pig).spin = 346
  for (let frame = 0; frame < 20; frame++) {
    tumbles.update(FRAME_SECONDS)
    chase.watch(pig.position, FRAME_SECONDS)
    expect(camera.position.distanceTo(stood)).toBeLessThan(1e-6)
    const forward = camera.getWorldDirection(new THREE.Vector3())
    const to = new THREE.Vector3(pig.position.x, -pig.position.y, -pig.position.z).sub(camera.position).normalize()
    expect(forward.angleTo(to)).toBeLessThan(1e-6)
  }
  expect(Math.abs(pig.heading), 'the pig did spin meanwhile').toBeGreaterThan(1)
})
