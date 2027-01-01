// PHASE 002 (domain) — #1624: a blast's shake throws the CAMERA, and each view goes
// on from there: one that glides comes back, one that stands still is left where it
// was thrown, one whose place is written anew is back at once.
//
// The sources are the disasm repo's `weapons/fire/shake-and-tremor.md` (the throw)
// and `weapons/fire/shake-by-view.md` (what each view's handler does with its own
// place). The real rig is driven headless, a battle step at a time, and for the two
// places the engine keeps, a headless battle too.

import { test, expect } from '@playwright/test'
import * as THREE from 'three'

import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { TargetPose } from '../src/lib/game/homingAim'
import type { Visited } from '../src/lib/game/passCamera'
import { createStrikeCamera } from '../src/lib/game/strikeCamera'
import type { Point } from '../src/lib/game/pose'
import { createChase } from '../src/renderer/src/three/chase'
import type { Chase } from '../src/renderer/src/three/chase'
import { FIELD_OF_VIEW } from '../src/renderer/src/three/fieldOfView'
import { terrain } from './fixture'
import { LENS, letGo, shotBattle } from './shotBattle'

/** Every roll 99, odd: each throw is toward plus on every axis, 99 % the strength.
 * They add up, so a camera left where it was thrown is far from where it stood. */
const ODD = 99
const always = (): number => (ODD + 0.5) / 0x8000
/** exe: weapons/fire/shake-and-tremor.md, 0x49FF3B..0x4A0018 — beside the blast 100,
 * two less a step. */
const throwAt = (step: number): number => (step < 50 ? ODD % (100 - 2 * step) : 0)
/** What the throws come to, each axis. */
const THROWN = Array.from({ length: 50 }, (_, step) => throwAt(step)).reduce((sum, one) => sum + one, 0)
/** Steps until the last of them is in the camera's place: one to make it, and the
 * one after to take it. */
const SHAKEN = 52

/** Height up, the game's own z. */
interface Place {
  x: number
  up: number
  z: number
}
const off = (a: Place, b: Place): number => Math.hypot(a.x - b.x, a.up - b.up, a.z - b.z)

const rig = () => {
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, 4 / 3, 1, 1000000)
  const chase = createChase(camera, terrain(() => 0), null, undefined, always)
  return {
    camera,
    chase,
    stands: (): Place => ({ x: camera.position.x, up: camera.position.y, z: -camera.position.z }),
    /** Right at the lens, where it is strongest. */
    bang: (): void => chase.shake({ x: camera.position.x, y: -camera.position.y, z: -camera.position.z })
  }
}

type View = (chase: Chase, delta: number | null) => void

const PIG = { x: 0, y: 0, z: 0, heading: 0.7, swimming: false }
const BODY = { x: 0, y: 160, z: 0 }
const visited = (fallen: boolean): Visited => ({
  pig: 1,
  returns: 0,
  look: 0,
  lying: false,
  body: BODY,
  heading: 0.7,
  fallen,
  inside: false
})
const POSE: TargetPose = { camera: { x: 3000, y: 2000, z: -1000 }, yaw: 300, pitch: 3800 }
const SEAT = { x: 4096, y: -5000, z: 0 }

/** The view at rest, a blast at the lens, and the whole of its shake. */
const shaken = (view: View, settle = 200) => {
  const one = rig()
  // Some view was up before it: the ones that stand still only ever take one over.
  one.chase.seat(SEAT, { x: 0, y: 0, z: 0 }, null)
  view(one.chase, null)
  for (let step = 0; step < settle; step++) view(one.chase, FRAME_SECONDS)
  const stood = one.stands()
  one.bang()
  for (let step = 0; step < SHAKEN; step++) view(one.chase, FRAME_SECONDS)
  return { ...one, stood, step: () => view(one.chase, FRAME_SECONDS) }
}

test.describe('R1 a view that follows glides back from where the shake put it', () => {
  const views: [string, string, View][] = [
    // exe: weapons/fire/shake-by-view.md — each takes the camera's own place, and the
    // placer moves it on from there (0x4A0C54..0x4A0DC4).
    ['the weapon in hand, mode 4', '0x4A20B6, 0x4A24FB', (chase, delta) => chase.follow(PIG, -160, 0, delta, 'blade')],
    ['a thrown weapon in hand', '0x4A20B6, 0x4A24FB', (chase, delta) => chase.follow(PIG, -160, 0, delta, 'lob')],
    ['the throw view, mode 0x12', '0x4A4634, 0x4A492F', (chase, delta) => chase.follow(PIG, -160, 0, delta, 'throw')],
    ['hand to hand, mode 0x13', '0x4A4955, 0x4A4D22', (chase, delta) => chase.follow(PIG, -160, 0, delta, 'melee')],
    ['the jetpack, mode 0x0A', '0x4A43D4, 0x4A4611', (chase, delta) => chase.follow(PIG, -160, 0, delta, 'jet')],
    ['a crate, mode 0', '0x4A0EF6, 0x4A11C3', (chase, delta) => chase.ride({ x: 0, y: -60, z: 0 }, 0.7, false, delta)],
    ['the press view, mode 0x10', '0x4A3635, 0x4A3A02', (chase, delta) => chase.press(PIG, 0.7, false, delta)],
    ['the barrel cam, mode 0x11', '0x4A3F29, 0x4A43A0', (chase, delta) => chase.barrel({ x: 0, y: -500, z: 0 }, 0.7, 0, delta)],
    [
      'the ride round a thrown weapon, mode 0x0D',
      '0x4A3A61, 0x4A3ED1',
      (chase, delta) => chase.pursue({ x: 0, y: -400, z: 6000 }, { x: 0, y: 0, z: 0, heading: 0 }, 1, delta)
    ]
  ]
  for (const [name, source, view] of views) {
    test(`${name} (exe: ${source})`, { tag: '@nodata' }, () => {
      const one = shaken(view)
      // exe: weapons/fire/shake-and-tremor.md, 0x49FFFA..0x49FFFF — the last throws
      // are in the camera's place, so it is still on its way.
      const thrown = off(one.stands(), one.stood)
      expect(thrown).toBeGreaterThan(3)
      one.step()
      const next = off(one.stands(), one.stood)
      expect(next).toBeLessThan(thrown)
      expect(next, 'it is back at once').toBeGreaterThan(0.2 * thrown)
      for (let step = 0; step < 200; step++) one.step()
      // exe: 0x4A0C6D, 0x4A3A02 — a view may rest anywhere within 20 of its place,
      // and the ride on its circle, whose radius is the distance it lined up at.
      expect(off(one.stands(), one.stood)).toBeLessThan(40)
    })
  }

  test('a dying pig, mode 3 backing off (exe: 0x4A1E5F..0x4A208B)', { tag: '@nodata' }, () => {
    // Nothing else moves it in the line of the throw: beside a camera never shaken.
    const calm = rig()
    const one = rig()
    const view: View = (chase, delta) => void chase.visit(visited(true), delta)
    for (const each of [calm, one]) {
      view(each.chase, null)
      for (let step = 0; step < 20; step++) view(each.chase, FRAME_SECONDS)
    }
    one.bang()
    const apart: number[] = []
    for (let step = 0; step < SHAKEN + 120; step++) {
      view(calm.chase, FRAME_SECONDS)
      view(one.chase, FRAME_SECONDS)
      apart.push(off(calm.stands(), one.stands()))
    }
    expect(apart[SHAKEN - 1]).toBeGreaterThan(20)
    expect(apart[SHAKEN]).toBeGreaterThan(0.5 * apart[SHAKEN - 1])
    // exe: 0x4A0C6D — it stands still within 20 of the place it wants.
    expect(apart[apart.length - 1]).toBeLessThan(40)
  })
})

test.describe('R2 a view that stands still is left where the shake put it', () => {
  const at = { x: 0, y: -500, z: 3000 }
  const views: [string, string, View][] = [
    // exe: weapons/fire/shake-by-view.md — none of these handlers writes the place.
    ['a round looked after, mode 1', '0x4A11E0..0x4A1318', (chase, delta) => chase.watch(at, delta)],
    ['a strike from its seat, mode 1', '0x4A11E0..0x4A1318', (chase, delta) => chase.seat(SEAT, at, delta)],
    ['nobody to look at, modes 1 and 3', '0x4A125E, 0x4A19EE', (chase, delta) => chase.rest(delta)],
    [
      'the press view after a pause',
      '0x4A36C5',
      (chase, delta) => chase.stand({ eye: { x: 900, y: 768, z: 900 }, look: BODY }, delta)
    ],
    ['the blast view on nobody, mode 2', '0x4A1330, 0x4A1945..0x4A19D0', (chase, delta) => chase.blast(POSE, delta)]
  ]
  for (const [name, source, view] of views) {
    test(`${name} (exe: ${source})`, { tag: '@nodata' }, () => {
      const one = shaken(view, 5)
      const left = one.stands()
      // exe: weapons/fire/shake-and-tremor.md, 0x49FFFA..0x49FFFF — every throw is
      // added to the place, and nothing takes one off.
      expect(left.x - one.stood.x).toBeCloseTo(THROWN, 3)
      expect(left.up - one.stood.up).toBeCloseTo(THROWN, 3)
      expect(left.z - one.stood.z).toBeCloseTo(THROWN, 3)
      for (let step = 0; step < 100; step++) one.step()
      expect(off(one.stands(), left)).toBeLessThan(1e-6)
    })
  }

  test('…and the next view glides on from there', { tag: '@nodata' }, () => {
    const one = shaken((chase, delta) => chase.watch(at, delta), 5)
    const left = one.stands()
    one.chase.follow(PIG, -160, 0, FRAME_SECONDS / 1000, 'blade')
    // exe: 0x4A20B6 — mode 4 reads the place the camera has.
    expect(off(one.stands(), left)).toBeLessThan(5)
  })

  test('the targeting view keeps its new height and slides back over the ground (exe: 0x4A2D79..0x4A2E1A)', { tag: '@nodata' }, () => {
    const one = shaken((chase, delta) => chase.target(POSE, delta), 5)
    for (let step = 0; step < 100; step++) one.step()
    const now = one.stands()
    expect(now.x).toBeCloseTo(one.stood.x, 3)
    expect(now.z).toBeCloseTo(one.stood.z, 3)
    expect(now.up - one.stood.up).toBeCloseTo(THROWN, 3)
  })
})

test.describe('R2 a view whose place is written anew is back the step after', () => {
  test('a living pig looked at, mode 3 (exe: 0x4A1AB9..0x4A1C7F)', { tag: '@nodata' }, () => {
    const one = rig()
    const view: View = (chase, delta) => void chase.visit(visited(false), delta)
    view(one.chase, null)
    const stood = one.stands()
    one.bang()
    for (let step = 0; step < 40; step++) {
      view(one.chase, FRAME_SECONDS)
      // No further than one throw, however many there were.
      expect(off(one.stands(), stood), `step ${step}`).toBeLessThan(Math.sqrt(3) * 100)
    }
    for (let step = 40; step < SHAKEN + 1; step++) view(one.chase, FRAME_SECONDS)
    expect(off(one.stands(), stood)).toBeLessThan(1e-6)
  })

  test('the pig an airship let go, mode 0x0A asked for with a cut (exe: 0x49B1C5, 0x4A0C1F..0x4A0C4F)', { tag: '@nodata' }, () => {
    const one = rig()
    const view: View = (chase, delta) => chase.follow(PIG, -160, 0, delta, 'jetCut')
    view(one.chase, null)
    for (let step = 0; step < 100; step++) view(one.chase, FRAME_SECONDS)
    const stood = one.stands()
    one.bang()
    let furthest = 0
    for (let step = 0; step < SHAKEN + 1; step++) {
      view(one.chase, FRAME_SECONDS)
      furthest = Math.max(furthest, off(one.stands(), stood))
    }
    expect(furthest, 'it is shaken').toBeGreaterThan(50)
    // No further than one throw, however many there were, and back after the last.
    expect(furthest).toBeLessThan(Math.sqrt(3) * 100)
    expect(off(one.stands(), stood)).toBeLessThan(1e-6)
  })

  test('the scope: at the hand over the ground, its height a third of the way back a step (exe: 0x4A304E..0x4A3092)', { tag: '@nodata' }, () => {
    const eye = { x: 50, y: -300, z: 20 }
    const one = shaken((chase, delta) => chase.follow(PIG, -160, 0, delta, 'scope', 0, 0, eye), 5)
    one.step()
    const now = one.stands()
    expect(now.x).toBeCloseTo(eye.x, 6)
    expect(now.z).toBeCloseTo(eye.z, 6)
    const high = now.up + eye.y
    expect(high).toBeGreaterThan(0.01)
    one.step()
    expect(one.stands().up + eye.y).toBeCloseTo(high * (1 - 0.333), 6)
  })
})

test.describe('R3 once a battle step, whatever the screen’s rate', () => {
  const drawn = (pictures: number, steps: number): { places: Place[]; left: Place } => {
    const one = rig()
    one.chase.seat(SEAT, { x: 0, y: 0, z: 0 }, null)
    one.bang()
    const places: Place[] = []
    for (let picture = 0; picture < pictures * steps; picture++) {
      one.chase.watch({ x: 0, y: 0, z: 0 }, FRAME_SECONDS / pictures)
      places.push(one.stands())
    }
    return { places, left: one.stands() }
  }

  test('the same throws and the same place at 25, 50 and 150 pictures a second', { tag: '@nodata' }, () => {
    // In the middle of the shake, and when it is over.
    for (const steps of [10, SHAKEN]) {
      const { left } = drawn(1, steps)
      for (const pictures of [2, 6]) {
        expect(off(drawn(pictures, steps).left, left), `${pictures} a step, ${steps} steps`).toBeLessThan(1e-6)
      }
    }
  })

  test('between two steps the picture goes evenly from one throw to the next', { tag: '@nodata' }, () => {
    const { places } = drawn(5, 4)
    // The second step's throw, 99, drawn over the third; then the next, 99 % 98.
    const steps = places.map((one, at) => (at === 0 ? 0 : one.x - places[at - 1].x))
    for (const at of [5, 6, 7, 8]) expect(steps[at], `picture ${at}`).toBeCloseTo(throwAt(0) / 5, 6)
    for (const at of [10, 11, 12, 13]) expect(steps[at], `picture ${at}`).toBeCloseTo(throwAt(1) / 5, 6)
  })
})

test('the camera is turned before it is thrown, so the picture slides with it', { tag: '@nodata' }, () => {
  const one = rig()
  const look = new THREE.Vector3(0, 0, 0)
  one.chase.seat(SEAT, { x: 0, y: 0, z: 0 }, null)
  const stood = one.camera.position.clone()
  one.bang()
  one.chase.watch({ x: 0, y: 0, z: 0 }, FRAME_SECONDS)
  one.chase.watch({ x: 0, y: 0, z: 0 }, FRAME_SECONDS * 0.999)
  const forward = one.camera.getWorldDirection(new THREE.Vector3())
  // exe: weapons/fire/shake-and-tremor.md, 0x49FEAA then 0x49FFFA — the handler's
  // turn is from the place before the throw.
  expect(one.camera.position.distanceTo(stood)).toBeGreaterThan(100)
  expect(forward.angleTo(look.clone().sub(stood))).toBeLessThan(1e-6)
})

test.describe('the places the engine keeps', () => {
  const BY = { x: 30, y: -12, z: 7 }

  test('mode 2 goes on from where the shake put the camera (exe: 0x4A1330)', { tag: '@nodata' }, () => {
    const one = shotBattle({ others: [{ x: -14000, z: -14000 }] })
    letGo(one, 19, 0x200)
    one.step()
    one.until('mode 2', () => one.now().blast !== null)
    one.engine.battle.jolt(BY)
    const { x, y, z } = LENS.camera
    expect(one.now().blast?.camera).toEqual({ x: x + BY.x, y: y + BY.y, z: z + BY.z })
    one.step(10)
    expect(one.now().blast?.camera).toEqual({ x: x + BY.x, y: y + BY.y, z: z + BY.z })
  })

  test('a strike’s bomb hands mode 2 the seat as the shake left it (exe: 0x4A11E0, 0x434221)', { tag: '@nodata' }, () => {
    const eyes: Point[] = []
    const camera = createStrikeCamera({ blast: { marker: (eye) => eyes.push(eye) } })
    camera.seat(0, { x: 0, y: 0, z: 0 }, 0, -500)
    const view = camera.view()
    if (view === null || !('seat' in view)) throw new Error('no seat')
    const { seat } = view
    camera.jolt(BY)
    const bomb = { id: 1, x: 0, y: 0, z: 0 } as unknown as Parameters<typeof camera.bombAway>[1]
    camera.bombAway(0, bomb)
    camera.update({ all: () => [], heir: () => null })
    expect(eyes).toEqual([{ x: seat.x + BY.x, y: seat.y - BY.y, z: seat.z + BY.z }])
  })

  test('a battle shaken on one screen and not on another stays the same battle', { tag: '@nodata' }, () => {
    const play = (shakes: boolean): unknown => {
      const one = shotBattle({ others: [{ x: 0, z: 2500 }] })
      letGo(one, 19, 0x200)
      for (let step = 0; step < 300; step++) {
        one.step()
        if (shakes && one.now().blast !== null) one.engine.battle.jolt(BY)
      }
      // All but where the two cameras are.
      const { blast: _blast, ...rest } = one.now()
      return rest
    }
    expect(play(true)).toEqual(play(false))
  })
})
