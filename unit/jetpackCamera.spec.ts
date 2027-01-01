// PHASE 002 (domain) — THE CAMERA AS A JETPACK BURSTS (#1614 R5..R6): the follow camera
// on the pilot the burst throws, whom it goes to after him, and nothing at all for a
// pack its pilot has let go. Headless; what is asserted is what the snapshot tells the
// screen, and for the picks the follow camera alone.
//
// Read in `weapons/jetpack-landing-camera.md` and `movement/last-move.md` (the disasm
// repo). lib/game/battle/endTurnCamera.ts, lib/game/blastCamera.ts,
// lib/game/lastMoves.ts.

import { test, expect } from '@playwright/test'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { createBlastCamera } from '../src/lib/game/blastCamera'
import type { BlastCamera, BlastLook } from '../src/lib/game/blastCamera'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import type { TargetPose } from '../src/lib/game/homingAim'
import { createLastMoves } from '../src/lib/game/lastMoves'
import { SKILL } from '../src/lib/game/skills'
import { bearingPitch } from '../src/lib/game/targetView'
import { LENS, offTheMark, press, pressFire, shotBattle } from './shotBattle'
import type { ShotBattle } from './shotBattle'
import { STILL_STICK } from '../src/lib/game/stick'

/** The pilot on his pack, launched by the fire button. */
const ride = (one: ShotBattle): void => {
  press(one, SKILL.JETPACK)
  one.until('the ride', () => one.now().jetpack.pilot !== null)
  one.heard.length = 0
}

const resets = (one: ShotBattle): number => one.heard.filter((event) => event.kind === 'cameraReset').length

test('R5 WHEN the pack bursts with its pilot on THEN the follow camera takes him from where the view stands, with no weapon view after it', { tag: '@nodata' }, () => {
  const one = shotBattle()
  ride(one)
  // exe: 0x434F81 before 0x434FDB — ahead of the blast and of any blow it deals him.
  const upAt: string[] = []
  one.bus.on(({ kind }) => {
    if ((kind === 'pilotThrown' || kind === 'blasted') && one.now().blast !== null) upAt.push(kind)
  })
  one.until('the burst', () => {
    if (one.now().jetpack.pack === null) return true
    expect(one.now().blast).toBeNull()
    return false
  })
  // exe: 0x434F81, 0x49445E — from where the ride has the camera…
  expect(one.now().blast?.camera).toEqual(LENS.camera)
  expect(upAt).toEqual(['pilotThrown', 'blasted'])
  // …and 0x493D20: 50's press is still under way, so its put-away asks for no cut.
  expect(resets(one)).toBe(0)
  const off = offTheMark(one, one.shooter)
  one.step(40)
  // exe: 0x4A17DB — it turns onto him.
  expect(offTheMark(one, one.shooter)).toBeLessThan(Math.max(60, off / 3))
  one.until('the turn over', () => {
    if (one.game.currentPig !== one.shooter) return true
    expect(one.now().visited !== null || one.now().blast !== null).toBe(true)
    return false
  })
})

test('R6 WHEN a pack its pilot let go of bursts THEN the view stays on him', { tag: '@nodata' }, () => {
  const one = shotBattle()
  ride(one)
  // High enough for the burst not to reach him.
  one.step(60)
  pressFire(one)
  one.until('the pack let go', () => one.heard.some((event) => event.kind === 'packLetGo'))
  one.until('the burst', () => one.now().jetpack.pack === null)
  expect(one.heard.some((event) => event.kind === 'blasted')).toBe(true)
  expect(one.now().jetpack.pilot, 'he is still up').not.toBeNull()
  // exe: 0x434EFF — no pilot, no end of turn; 0x434E73..0x434EF2 — and no marker.
  for (let step = 0; step < 20 && one.now().jetpack.pilot !== null; step++) {
    const { blast, aftermath, shot, visited } = one.now()
    expect({ blast, aftermath, shot, visited }).toEqual({ blast: null, aftermath: null, shot: null, visited: null })
    expect(resets(one)).toBe(0)
    one.step()
  }
})

// WHOM THE VIEW TAKES: the follow camera alone, over pigs put where a case needs them.

interface Body {
  /** In flight, and how far it goes a frame along x. */
  speed: number
  /** The square of its last move awake. */
  move: number
  home?: boolean
}

/** The pilot and two more, far apart in yaw from the camera, and who the view is on. */
const picks = (bodies: [Body, Body, Body]) => {
  const spots = [
    { x: 4000, z: 0, heading: 0 },
    { x: 0, z: 4000, heading: 0 },
    { x: 0, z: -4000, heading: 0 }
  ]
  const game = new Game({ players: [{ name: 'A', pigNames: ['pilot', 'b', 'c'] }], spawns: spots })
  const pigs = game.players[0].pigs
  const of = (pig: Pig): Body => bodies[pigs.indexOf(pig)]
  const camera: BlastCamera = createBlastCamera({
    pigs: () => pigs,
    height: () => 0,
    surface: () => 0,
    aloft: (pig) => of(pig).speed > 0,
    lastMove: (pig) => of(pig).move,
    motion: (pig) => ({ vx: of(pig).speed / FRAME_SECONDS, vy: 0, vz: 0 }),
    walkingHome: (pig) => of(pig).home === true,
    inside: () => false,
    pressCut: () => null
  })
  const from: TargetPose = { camera: { x: 0, y: 1500, z: 0 }, yaw: 2048, pitch: 4000 }
  camera.setLens(from)
  const idle: BlastLook = { sighting: false, walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK }
  return {
    bodies,
    pigs,
    burst: () => camera.follow(pigs[0]),
    frames: (count: number) => {
      for (let n = 0; n < count; n++) camera.update(FRAME_SECONDS, idle)
    },
    /** The pig the view is turned on, to within two degrees, or null on its way. */
    on: (): string | null => {
      const pose = camera.pose()
      if (pose === null) throw new Error('mode 2 is not up')
      const found = pigs.find((pig) => {
        const { yaw } = bearingPitch(pose.camera, { x: pig.position.x, y: 160, z: pig.position.z })
        return Math.abs(((pose.yaw - yaw + 0x1800) & 0xfff) - 0x800) < 24
      })
      return found?.name ?? null
    }
  }
}

/** Frames enough to swing right round onto a pig. */
const SWING = 40
/** 300 hundredths, in frames of four (exe: 0x4A0360). */
const KEPT = 75

const flying = (speed: number, move: number): Body => ({ speed, move })
const standing = (move = 0): Body => ({ speed: 0, move })

test('R5 the pilot has the view for three seconds and until he slows, however fast another goes', { tag: '@nodata' }, () => {
  const one = picks([flying(60, 1300), standing(900), standing()])
  one.burst()
  // The blast throws the other one harder.
  one.bodies[1] = flying(400, 400 ** 2)
  one.frames(KEPT + SWING)
  // exe: 0x4A034C — at 50 a step or more he is kept past the three seconds.
  expect(one.on()).toBe('pilot')
  one.bodies[0] = flying(49, 49 ** 2)
  one.frames(SWING)
  // exe: 0x4A02CE — then whoever is moving fastest.
  expect(one.on()).toBe('b')
})

test('R5 a slow pilot is still kept for the three seconds, and after them with nobody else moving', { tag: '@nodata' }, () => {
  const one = picks([flying(20, 1300), standing(), standing()])
  one.burst()
  one.bodies[1] = flying(400, 400 ** 2)
  one.frames(KEPT - 2)
  // exe: 0x4A0360.
  expect(one.on()).toBe('pilot')
  one.bodies[1] = standing(400 ** 2)
  one.bodies[0] = standing(400)
  one.frames(SWING * 3)
  // exe: 0x4A1668..0x4A1682 — none awake: the subject again.
  expect(one.on()).toBe('pilot')
})

test('R5 his death alone ends it sooner, and a pig walking home comes before any flying', { tag: '@nodata' }, () => {
  const one = picks([flying(60, 1300), flying(400, 400 ** 2), { speed: 0, move: 0, home: false }])
  one.bodies[1] = standing(900)
  one.burst()
  one.frames(10)
  one.bodies[1] = flying(400, 400 ** 2)
  one.bodies[2] = { speed: 0, move: 0, home: true }
  one.frames(SWING)
  expect(one.on()).toBe('pilot')
  // exe: 0x4A033A; 0x4A02DC..0x4A0307.
  one.pigs[0].gone = true
  one.frames(SWING)
  expect(one.on()).toBe('c')
})

for (const [name, bodies, taken] of [
  // exe: weapons/jetpack-landing-camera.md § Three ways past the pilot.
  ['a pig walking home at the burst', [flying(60, 1300), standing(), { speed: 0, move: 0, home: true }], 'c'],
  ['one in motion whose last move is longer than his old one', [flying(60, 1300), flying(40, 1600), standing()], 'b'],
  ['not one in motion whose last move is shorter', [flying(60, 1300), flying(30, 900), standing()], 'pilot']
] as [string, [Body, Body, Body], string][]) {
  test(`R5a taken from the start: ${name}`, { tag: '@nodata' }, () => {
    const one = picks(bodies)
    one.burst()
    one.frames(SWING)
    expect(one.on()).toBe(taken)
  })
}

test('R5a WHEN his own last move was under 1 THEN the thrown pig with the largest old one of 1 or more is taken, else he is', { tag: '@nodata' }, () => {
  const one = picks([flying(60, 0.9), standing(700), standing(1200)])
  one.burst()
  // The blast has woken them: the old moves stand for the burst's own frame
  // (exe: 0x40A309, 0x4A161E).
  one.bodies[1] = flying(400, 700)
  one.bodies[2] = flying(100, 1200)
  one.frames(1)
  one.bodies[1].move = 400 ** 2
  one.bodies[2].move = 100 ** 2
  one.frames(SWING)
  expect(one.on()).toBe('c')

  const none = picks([flying(60, 0.9), standing(), standing()])
  none.burst()
  none.bodies[1] = flying(400, 0)
  none.frames(1)
  none.bodies[1].move = 400 ** 2
  none.bodies[0].move = 60 ** 2
  none.frames(SWING)
  // exe: 0x4A1668..0x4A1682.
  expect(none.on()).toBe('pilot')
})

test('R5a a pig keeps the move of its last frame off the ground, and its next throw is weighed by it until it has flown one', { tag: '@nodata' }, () => {
  const game = new Game({ players: [{ name: 'A', pigNames: ['a'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const [pig] = game.players[0].pigs
  let awake = false
  const moves = createLastMoves({ pigs: () => [pig], awake: () => awake })
  const go = (by: number): void => {
    pig.position = { ...pig.position, x: pig.position.x + by }
    moves.update(FRAME_SECONDS)
  }
  // exe: movement/last-move.md — a walk moves a sleeping body and writes nothing.
  go(50)
  go(50)
  expect(moves.of(pig)).toBe(0)
  awake = true
  go(0)
  go(30)
  // …the step that meets the ground is the last one written (0x4169D4).
  awake = false
  go(40)
  expect(moves.of(pig)).toBe(1600)
  go(50)
  expect(moves.of(pig)).toBe(1600)
  awake = true
  go(200)
  expect(moves.of(pig), 'just thrown').toBe(1600)
  go(200)
  expect(moves.of(pig)).toBe(40000)
})
