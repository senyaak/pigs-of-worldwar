// PHASE 002 (domain) — EVERY SHOT OF A GUN OR A LAUNCHER MAKES ITS MUZZLE EFFECT (#1695):
// 7, 8, 9 or 0x0C, on the muzzle, along the barrel. Which skill makes which, and what each
// of the four is from the shot to its last picture, through the whole headless engine;
// what the canvas shows of one is e2e/002/muzzle-flash.spec.ts.
//
// `[exe]`, the disasm repo: `effects/muzzle.md`; the tail that makes them is 0x47CD88.
// lib/game/muzzleFlash.ts.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { barrelBearing, barrelOf, barrelTip, hullHeading } from '../src/lib/game/barrel'
import type { BodyExtent } from '../src/lib/game/body'
import type { ClipFrames } from '../src/lib/game/clipPose'
import type { Effect } from '../src/lib/game/effects'
import { STEP_SECONDS, createEngine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { GAUGE_FULL } from '../src/lib/game/gauge'
import type { HullTilt } from '../src/lib/game/hullFrame'
import { trailMotes } from '../src/lib/game/hungEffect'
import { leanStep } from '../src/lib/game/hullLean'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountCentre } from '../src/lib/game/mountCentre'
import { MuzzleId, advanceMuzzle, beginMuzzle, muzzleDirection } from '../src/lib/game/muzzleFlash'
import type { MuzzleFlash } from '../src/lib/game/muzzleFlash'
import type { Obstacle } from '../src/lib/game/obstacles'
import { liveMotes, particleArray } from '../src/lib/game/particleSlots'
import type { Point } from '../src/lib/game/pose'
import { SKILL } from '../src/lib/game/skills'
import { yawOfHeading } from '../src/lib/game/targeting'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import { terrain, terrainBlocks } from './fixture'

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * 15 * 3)
}))
const BODY: BodyExtent = { footOffset: 160 }
/** The most steps one of the exe's frames takes here (docs/facts/time.md). */
const FRAME = Math.ceil(FRAME_SECONDS / STEP_SECONDS)
/** 45 degrees, in 4096ths of a turn. */
const HALF_UP = 0x200

interface Setting {
  mount?: string
  /** How steeply the ground falls away toward +x and toward +z. */
  fall?: { x: number; z: number }
}

/** A pig at the origin facing +z, its hand 160 over its soles and the model's axes the
 * world's; or in a mount standing there. */
const scene = ({ mount, fall = { x: 0, z: 0 } }: Setting = {}) => {
  const ground = (x: number, z: number): number => 4000 - x * fall.x - z * fall.z
  const on = (x: number, z: number) => ({ x, z, y: -ground(x, z), heading: 0, body: BODY })
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['pig'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [on(0, 0), on(9000, 9000)],
    turnSeconds: 30
  })
  const record = {
    id: 1,
    name: mount,
    x: 0,
    y: ground(0, 0) + 192,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields: []
  } as unknown as MapObject
  const query = terrain(ground)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(ground),
      terrainArt: [],
      objects: mount === undefined ? [] : [record],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: () => false,
    networkGame: true,
    seed: 7,
    pose: { boneToWorld: ({ position }, _bone, off) => ({ x: position.x + off.x, y: position.y - 160 + off.y, z: position.z + off.z }) }
  })
  const [pig] = game.players[0].pigs
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  step(5)
  game.cutTurnStart()
  /** The muzzle effects up now. */
  const flashes = (): { effect: Effect; flash: MuzzleFlash }[] =>
    engine.snapshot().effects.flatMap((effect) => (effect.muzzle === null ? [] : [{ effect, flash: effect.muzzle }]))
  const until = (what: string, done: () => boolean, limit = 800): void => {
    for (let k = 0; k < limit && !done(); k++) step()
    expect(done(), what).toBe(true)
  }
  return { engine, game, pig, heard, query, step, until, flashes }
}

type Scene = ReturnType<typeof scene>

/** The pig fires `skill` on foot, whatever lets it go. */
const fire = ({ engine, pig }: Scene, skill: number, aim = 0): void => {
  pig.holding = skill
  const gone =
    skill === SKILL.GUIDED_MISSILE
      ? engine.guided.launch(pig, aim)
      : skill === 34
        ? engine.homing.fire(pig, aim, GAUGE_FULL, { x: 0, y: -4000, z: 6000 })
        : engine.shots.fire(pig, aim) || engine.grenades.throwOne(pig, aim, GAUGE_FULL)
  expect(gone, `skill ${skill} is fired`).toBe(true)
}

const SKILL_ROCKET = 15

/** Where the pistol's muzzle is off bone 5, its row (exe: 0x4D0EE0, weapons/shoot.md § The head). */
const PISTOL_ROW = { x: 44, y: 32, z: 230 }

const flat = (of: Point): number => Math.hypot(of.x, of.z)

/** One effect alone, and every particle up in each picture of its life: the shake is off,
 * a draw of a half being none. */
const life = (id: MuzzleId, along: Point) => {
  let draws = 0
  const half = (): number => {
    draws++
    return 0.5
  }
  const flash = beginMuzzle(id, { x: 0, y: 0, z: 0 }, along, particleArray({ 7: 15, 8: 35, 9: 4, 12: 15 }[id]))
  const drawnToLay = draws
  const pictures = []
  for (let tick = 1; flash.live > 0; tick++) {
    if (tick > 50) throw new Error('it never ends')
    const before = draws
    advanceMuzzle(flash, tick, { x: 0, y: 0, z: 0 }, half)
    const up = liveMotes(flash.slots).map((one) => ({ ...one, type: one.kind.type }))
    pictures.push({ up, draws: draws - before })
  }
  return { drawnToLay, pictures }
}

const count = (up: readonly { type: number }[], type: number): number => up.filter((one) => one.type === type).length

// ── R1 ──────────────────────────────────────────────────────────────────────

test.describe('#1695 R1: a pistol, a rifle or a dart makes effect 7 at its muzzle', () => {
  for (const skill of [6, 7, 8, 11, 17, 18]) {
    test(`WHEN ${skill} is fired THEN one 7 is up, on the muzzle`, { tag: '@nodata' }, () => {
      const one = scene()
      fire(one, skill, HALF_UP)
      // exe: 0x47CDA1, 0x47CDF2 — one of id 7 for the round. 8's first leaves at the press.
      const [{ effect, flash }, ...more] = one.flashes()
      expect(more).toEqual([])
      expect(flash.id).toBe(7)
      if (skill === 6) {
        // exe: 0x47CDDD..0x47CDEB — bone 5 plus the pistol's row.
        const { x, y, z } = one.pig.position
        expect(effect.at).toEqual({ x: x + PISTOL_ROW.x, y: Math.trunc(y - 160 + PISTOL_ROW.y), z: z + PISTOL_ROW.z })
      }
      // exe: 0x487780..0x48789A — 128 long, up its aim along its heading: 128·cos 45° cut.
      expect(flash.along).toEqual({ x: 0, y: -90, z: 90 })
    })
  }

  test('WHEN 8 looses its three THEN each makes its own', { tag: '@nodata' }, () => {
    const one = scene()
    fire(one, SKILL.RIFLE_BURST)
    one.step(40 * FRAME)
    // exe: weapons/fire/burst.md — each round is a whole call of the fire routine.
    expect(one.heard.filter((event) => event.kind === 'flashed')).toHaveLength(3)
  })

  test('THEN it is fifteen flames in eight pictures, along the barrel', { tag: '@nodata' }, () => {
    const { drawnToLay, pictures } = life(MuzzleId.Flash, { x: 0, y: 0, z: 128 })
    // exe: effects/muzzle.md § Update — three by Init and three a step (0x48B3C7), the
    // fifteen slots refusing the last; the first ages out on step 6, all on step 9.
    expect(pictures.map(({ up }) => up.length)).toEqual([6, 9, 12, 15, 15, 9, 6, 3, 0])
    for (const { up } of pictures) expect(up.every((mote) => mote.type === 9)).toBe(true)
    // exe: 0x4886A7 — at 0, 128/6 and 256/6 cut, 128/3 cut a step; one step on.
    expect(pictures[0].up.slice(0, 3).map(({ z, age }) => [z, age])).toEqual([
      [42, 19],
      [63, 19],
      [84, 19]
    ])
    // exe: 0x48A6D6..0x48A735 — three draws a live particle a step, and none to lay one.
    expect(drawnToLay).toBe(0)
    expect(pictures[0].draws).toBe(18)
  })
})

// ── R2 ──────────────────────────────────────────────────────────────────────

test.describe('#1695 R2: a machine gun makes effect 8 once a round', () => {
  for (const skill of [9, 10]) {
    test(`WHEN ${skill} is fired THEN every round of the burst makes one`, { tag: '@nodata' }, () => {
      const one = scene()
      fire(one, skill)
      one.step(120 * FRAME)
      const rounds = one.heard.filter((event) => event.kind === 'fired').length
      expect(rounds).toBeGreaterThan(1)
      // exe: 0x47CDFE, 0x47CE4F.
      const made = one.heard.flatMap((event) => (event.kind === 'flashed' ? [event.effect] : []))
      expect(made).toEqual(Array.from({ length: rounds }, () => 8))
    })
  }

  test('THEN it is 7 with two flames a step more, one up and one down, in nine pictures', { tag: '@nodata' }, () => {
    const { pictures } = life(MuzzleId.Burst, { x: 0, y: 0, z: 128 })
    // exe: 0x48B4B7..0x48B656 — five laid by Init and five on each of steps 1 to 5, the 35
    // slots holding all thirty.
    expect(pictures.map(({ up }) => count(up, 9))).toEqual([6, 9, 12, 15, 18, 12, 9, 6, 3, 0])
    expect(pictures.map(({ up }) => count(up, 0x0a))).toEqual([4, 6, 8, 10, 12, 8, 6, 4, 2, 0])
    // exe: 0x488804..0x4888AC — 16 up, then 16 down, 128/12 cut along; born at 50 (0x486DAE).
    const sides = pictures[0].up.filter(({ type }) => type === 0x0a).slice(0, 2)
    expect(sides.map(({ x, y, z, age }) => [x, y, z, age])).toEqual([
      [0, -16, 10, 59],
      [0, 16, 10, 59]
    ])
  })
})

// ── R3 ──────────────────────────────────────────────────────────────────────

test.describe('#1695 R3: a shotgun or the rocket makes effect 9', () => {
  for (const [skill, rounds] of [
    [12, 10],
    [13, 10],
    [15, 1]
  ]) {
    test(`WHEN ${skill} is fired THEN there is one 9 for its ${rounds}`, { tag: '@nodata' }, () => {
      const one = scene()
      fire(one, skill, HALF_UP)
      expect(one.engine.shots.live()).toHaveLength(rounds)
      // exe: 0x47CEB5, 0x47CF02 — the tail runs once a call, after the pellets' loop.
      expect(one.flashes().map(({ flash }) => flash.id)).toEqual([9])
    })
  }

  test('THEN it is four grey puffs on the muzzle that climb, in four pictures', { tag: '@nodata' }, () => {
    const { pictures } = life(MuzzleId.Smoke, { x: 0, y: 0, z: 128 })
    // exe: 0x488B33..0x488B4A, 0x486E20 — four at once, no way of their own, a gravity of −5.
    expect(pictures.map(({ up }) => up.map(({ type, x, y, z, age }) => [type, x, y, z, age]))).toEqual([
      ...[
        [-5, 20],
        [-15, 40],
        [-30, 60],
        [-50, 80]
      ].map(([y, age]) => Array.from({ length: 4 }, () => [0x0b, 0, y, 0, age])),
      []
    ])
  })
})

// ── R4 ──────────────────────────────────────────────────────────────────────

test.describe('#1695 R4: a launcher, a missile or a mounted gun makes effect 0x0C', () => {
  for (const skill of [16, 28, 29, 30, 31, 32, 34]) {
    test(`WHEN ${skill} is fired THEN one 0x0C is up, on the launcher's muzzle`, { tag: '@nodata' }, () => {
      const one = scene()
      fire(one, skill, HALF_UP)
      // exe: 0x47CE5B, 0x47CEAC.
      const [{ effect, flash }, ...more] = one.flashes()
      expect(more).toEqual([])
      expect(flash.id).toBe(0x0c)
      // exe: weapons/shoot.md § The head — row 1 for all seven, 146, −28, 256.
      const { x, y, z } = one.pig.position
      expect(effect.at).toEqual({ x: x + 146, y: Math.trunc(y - 160 - 28), z: z + 256 })
      expect(flash.along).toEqual({ x: 0, y: -90, z: 90 })
    })
  }

  /** The pig in the mount, and one shot of `skill` out of its barrel, raised by half. */
  const fromMount = (mount: string, skill: number, fall?: Setting['fall']) => {
    const one = scene({ mount, fall })
    const [seat] = one.engine.indoors.all()
    if (seat.mount === 'vehicle') {
      // Leaned and set down as one that has been driven there (exe: 0x49E200, 0x49E720).
      const heightOf = (x: number, z: number): number => one.query.height(x, z)
      for (let k = 0; k < 400; k++) leanStep(seat.lean, seat.box, HULL_SHAPES[seat.kind], heightOf, 1)
      Object.assign(seat.box, setDownInPlace(seat, heightOf))
    }
    one.engine.indoors.seat(one.pig, seat, createLocomotion(one.query, 0, 0, 0))
    one.pig.carrying.length = 0
    one.pig.carrying.push({ skill, amount: 9 })
    one.pig.holding = skill
    one.step()
    one.until('the weapon out', () => one.engine.battle.view().mayAct)
    const mark = one.heard.length
    one.engine.battle.setFiring(true, true)
    one.step(4)
    one.engine.battle.setFiring(false, false)
    const made = () => one.heard.slice(mark).flatMap((event) => (event.kind === 'flashed' ? [event] : []))
    one.until('the shot away', () => made().length > 0)
    return { ...one, seat, made }
  }

  for (const [mount, skill] of [
    ...[39, 40, 41, 42, 43, 44].map((skill): [string, number] => ['BIG_GUN', skill]),
    ['PILLBOX', 45],
    ['PILLBOX', 46],
    ['TANK', 47],
    ['TANK', 48],
    ['AM_TANK', 49]
  ] as [string, number][]) {
    test(`WHEN ${skill} is fired from a ${mount} THEN 0x0C stands at the tip, along the barrel`, { tag: '@nodata' }, () => {
      const { seat, made, flashes } = fromMount(mount, skill)
      const [{ effect, muzzle }] = made()
      expect(effect).toBe(0x0c)
      const row = barrelOf(seat.mount, seat.kind)
      if (row === null) throw new Error(`${mount} has no barrel`)
      // exe: 0x47A183 and 0x47A1E9 — the barrel's tip; 0x46A960 — the angle it is raised by.
      const tip = barrelTip(mountCentre(seat), seat.box.turn, row, muzzle.aim, seat.lean)
      for (const axis of ['x', 'y', 'z'] as const) expect(muzzle.at[axis]).toBeCloseTo(tip[axis], 6)
      const way = barrelBearing(seat.mount, seat.box, muzzle.aim, seat.lean)
      expect(yawOfHeading(muzzle.heading)).toBe(yawOfHeading(way.heading))
      expect(muzzle.aim).toBeCloseTo(way.aim, 3)
      expect(flashes().map(({ flash }) => flash.id)).toEqual([0x0c])
    })
  }

  test('THEN it is 7 in large flames', { tag: '@nodata' }, () => {
    const { pictures } = life(MuzzleId.Blast, { x: 0, y: 0, z: 128 })
    // exe: 0x488A10, 0x48B76C, 0x486DFA — type 0x0E, size 4 and growth −4.
    expect(pictures.map(({ up }) => count(up, 0x0e))).toEqual([6, 9, 12, 15, 15, 9, 6, 3, 0])
    expect(pictures[0].up[0].kind).toMatchObject({ size: 4, growth: -4, ageStep: 0x13, jitter: 0x0a })
  })

  const CIRCLE = AIM_UNITS
  const yaw = (heading: number): number => ((((Math.PI / 2 - heading) / (2 * Math.PI)) * CIRCLE) % CIRCLE + CIRCLE) % CIRCLE
  /** A TANK's two directions, in the note's own terms: turned, nosed up and rolled. */
  const directions = (turned: number, up: number, roll: number, barrel: number) => {
    const box = { turn: (turned / CIRCLE) * 2 * Math.PI } as Obstacle
    const lean: HullTilt = { pitch: -up, roll: -roll }
    const shot = barrelBearing('vehicle', box, barrel, lean)
    return { shot: [yaw(shot.heading), shot.aim], effect: yaw(hullHeading(box, lean)) }
  }

  test('WHEN the hull leans THEN shot and effect go the two ways worked for them', { tag: '@nodata' }, () => {
    // exe: effects/muzzle.md, its table of the tank — 0x43EB70 the shot's, 0x49A50E..0x49A58B
    // the effect's yaw; its pitch is the barrel's own (0x46A979).
    const rows = [
      [512, 0, 0, 256, 3584, 256, 3584],
      [0, 128, 0, 0, 0, 128, 0],
      [512, 128, 0, 0, 3584, 128, 3577.7],
      [512, 128, 0, 512, 3584, 640, 3577.7],
      [512, -128, 0, 256, 3584, 128, 3577.7],
      [512, 0, 128, 0, 3584, 0, 3590.3],
      [0, 0, 128, 512, 125.5, 499.6, 0],
      [0, 0, -128, 512, 3970.3, 499.6, 0],
      [512, 0, 128, 512, 3709.5, 499.6, 3590.3],
      [1024, 0, 128, 512, 3197.5, 499.6, 3072],
      [0, 0, 128, 256, 52.5, 250.8, 0],
      [0, 0, 128, 768, 286.9, 739.3, 0],
      [0, 128, 128, 0, 0, 128, 4070.7],
      [0, 128, 128, 512, 157.9, 624.7, 4070.7],
      [0, -128, 128, 512, 107.5, 373.6, 25.3],
      [1024, 128, 128, 0, 3072, 128, 3072],
      [0, 128, 0, 928, 2048, 992.1, 0]
    ]
    const apart = (a: number, b: number): number => Math.abs(((((a - b + CIRCLE / 2) % CIRCLE) + CIRCLE) % CIRCLE) - CIRCLE / 2)
    for (const [turned, up, roll, barrel, shotYaw, shotPitch, effectYaw] of rows) {
      const { shot, effect } = directions(turned, up, roll, barrel)
      const row = `${turned} ${up} ${roll} ${barrel}`
      expect(apart(shot[0], shotYaw), `${row}: the shot's yaw`).toBeLessThan(0.3)
      expect(apart(shot[1], shotPitch), `${row}: the shot's pitch`).toBeLessThan(0.3)
      expect(apart(effect, effectYaw), `${row}: the effect's yaw`).toBeLessThan(0.3)
    }
  })

  test('WHEN a hull leans 11.25 degrees sideways THEN the shot is 5, 11 and 25 degrees off the effect', { tag: '@nodata' }, () => {
    // exe: effects/muzzle.md § What the player sees — the gun at 22.5, 45 and 67.5 degrees.
    const off = [256, 512, 768].map((barrel) => {
      const { shot, effect } = directions(0, 0, 128, barrel)
      return Math.round(((shot[0] - effect) / CIRCLE) * 360)
    })
    expect(off).toEqual([5, 11, 25])
  })

  /** The angle a round climbs at, 4096ths, and its heading, off its velocity. */
  const wayOf = (shot: { vx: number; vy: number; vz: number }) => ({
    climb: (Math.atan2(-shot.vy, Math.hypot(shot.vx, shot.vz)) / (2 * Math.PI)) * CIRCLE,
    heading: Math.atan2(shot.vx, shot.vz)
  })
  const degrees = (radians: number): number => (radians * 180) / Math.PI

  for (const [name, along] of [
    ['up', -0.2],
    ['down', 0.2]
  ] as const) {
    test(`WHEN a tank nosed ${name} a slope fires THEN the shot takes the slope and the effect does not`, { tag: '@nodata' }, () => {
      // A record of yaw 0 has its nose along +z.
      const { engine, seat, made } = fromMount('TANK', SKILL.TANK_BAZOOKA, { x: 0, z: along })
      expect(seat.lean.pitch * along).toBeGreaterThan(0)
      expect(seat.lean.roll).toBeCloseTo(0, 6)
      const [{ muzzle }] = made()
      // exe: 0x46922E — taking the gun up throws it to 45 degrees; 0x46A979 — and that is
      // the effect's angle, over the hull.
      expect(muzzle.aim).toBeCloseTo(HALF_UP, 6)
      expect(muzzle.heading).toBeCloseTo(0, 6)
      const [shell] = engine.grenades.all()
      // exe: 0x43EB70 — the shot's is that and the hull's nose-up lean. Under a unit and a
      // half off: the step it has flown, and the exe's cuts of the speed.
      expect(Math.abs(wayOf(shell).climb - (HALF_UP - seat.lean.pitch))).toBeLessThan(25)
      expect(wayOf(shell).heading).toBeCloseTo(0, 2)
      // The tip leans with the hull (exe: 0x49C610).
      const row = barrelOf(seat.mount, seat.kind)
      if (row === null) throw new Error('a TANK has a barrel')
      expect(muzzle.at).toEqual(barrelTip(mountCentre(seat), seat.box.turn, row, muzzle.aim, seat.lean))
    })
  }

  test('WHEN a tank stands across a slope THEN the shot swings downhill and the effect does not', { tag: '@nodata' }, () => {
    const { engine, seat, made } = fromMount('TANK', SKILL.TANK_BAZOOKA, { x: 0.2, z: 0 })
    expect(Math.abs(seat.lean.roll)).toBeGreaterThan(50)
    const [{ muzzle }] = made()
    expect(muzzle.heading).toBeCloseTo(0, 6)
    const [shell] = engine.grenades.all()
    // exe: effects/muzzle.md § The spot and the direction — atan(tan e · sin r), the low
    // side, which is +x here.
    const roll = Math.abs(seat.lean.roll / CIRCLE) * 2 * Math.PI
    expect(degrees(wayOf(shell).heading)).toBeCloseTo(degrees(Math.atan(Math.sin(roll))), 0)
  })
})

// ── What it does once made, and what makes none ─────────────────────────────

test('#1695: it stays where it was made, however the pig moves', { tag: '@nodata' }, () => {
  const one = scene()
  fire(one, SKILL.RIFLE)
  const [{ effect }] = one.flashes()
  const at = { ...effect.at }
  Object.assign(one.pig.position, { x: 3000, z: 3000 })
  one.pig.heading = 2
  one.step(3 * FRAME)
  // exe: 0x48A5DF — no parent, so nothing moves it.
  const [after] = one.flashes()
  expect(after.effect.at).toEqual(at)
  for (const mote of liveMotes(after.flash.slots)) expect(flat({ ...mote, x: mote.x - at.x, z: mote.z - at.z })).toBeLessThan(400)
})

test('#1695: it has taken one step of its own by the first picture, a burst’s as a press’s', { tag: '@nodata' }, () => {
  for (const skill of [6, 9]) {
    const one = scene()
    one.pig.holding = skill
    fire(one, skill)
    // exe: 0x4A896B — made behind its pig in the world's list, it is stepped in that step.
    const seen = new Set<MuzzleFlash>()
    const first = new Set<MuzzleFlash>()
    for (let k = 0; k < 60 * FRAME; k++) {
      one.step()
      for (const { effect, flash } of one.flashes()) {
        if (!seen.has(flash)) expect(effect.frame, `skill ${skill}`).toBe(1)
        // …and no second in the engine's next step, which is under half a frame of the
        // exe's (docs/facts/time.md).
        else if (first.has(flash)) expect(effect.frame, `skill ${skill}, a step on`).toBe(1)
        if (seen.has(flash)) first.delete(flash)
        else first.add(flash)
        seen.add(flash)
      }
    }
    expect(seen.size).toBeGreaterThan(skill === 6 ? 0 : 1)
  }
})

test('#1695: a rocket fired from the shoulder has its smoke behind it, so its trail starts at once', { tag: '@nodata' }, () => {
  // exe: 0x4A896B — a trail made while anything stands behind its rocket in the world's
  // list has its first update in that frame. One let go of by nobody has nothing there.
  const puffs = (go: (one: Scene) => void): number => {
    const one = scene()
    // The dust of the pigs' own landing out of the list first.
    one.step(20 * FRAME)
    one.until('nothing else about', () => one.engine.snapshot().effects.length === 0)
    go(one)
    const trail = () => one.engine.snapshot().effects.flatMap(({ hung }) => (hung === null ? [] : [trailMotes(hung.art).length]))
    one.until('the trail', () => trail().length > 0)
    return trail()[0]
  }
  const alone = puffs(({ engine }) => engine.shots.release(SKILL_ROCKET, { x: 0, y: -4600, z: 0 }, 0, 0, undefined))
  const shot = puffs((one) => fire(one, SKILL_ROCKET))
  expect(alone).toBe(1)
  expect(shot).toBeGreaterThan(alone)
})

test('#1695: the constructor’s direction is 128 long, each part cut toward zero', { tag: '@nodata' }, () => {
  // exe: 0x487780..0x48789A. A heading of 0 is +z; 30 degrees up is 341 of 4096.
  expect(muzzleDirection({ heading: 0, aim: 0 })).toEqual({ x: 0, y: 0, z: 128 })
  expect(muzzleDirection({ heading: Math.PI / 2, aim: 341 })).toEqual({ x: 110, y: -63, z: 0 })
  expect(muzzleDirection({ heading: -Math.PI / 2, aim: -341 })).toEqual({ x: -110, y: 63, z: 0 })
})

test('UNCHANGED #1695: the flame thrower, a throw and a charge make none', { tag: '@nodata' }, () => {
  const held: [number, (one: Scene) => boolean][] = [
    [14, ({ engine, pig }) => engine.shots.fire(pig, 0)],
    ...[19, 20, 21, 22, 24, 25, 26, 27, 33].map((skill): [number, (one: Scene) => boolean] => [
      skill,
      ({ engine, pig }) => engine.grenades.throwOne(pig, HALF_UP, GAUGE_FULL)
    ]),
    ...[35, 36, 37, 38].map((skill): [number, (one: Scene) => boolean] => [
      skill,
      ({ engine, pig }) => engine.grenades.plant(pig, GAUGE_FULL)
    ])
  ]
  for (const [skill, act] of held) {
    const one = scene()
    one.pig.holding = skill
    expect(act(one), `skill ${skill}`).toBe(true)
    // 14's first round leaves on the 20th frame of its burst (exe: weapons/fire/burst.md).
    one.step(25 * FRAME)
    if (skill === 14) expect(one.heard.some((event) => event.kind === 'fired'), 'a round of 14 has left').toBe(true)
    // exe: 0x47CD88..0x47CD95 — their arms leave 0, and the tail goes to its end.
    expect(one.heard.filter((event) => event.kind === 'flashed'), `skill ${skill}`).toEqual([])
    expect(one.flashes(), `skill ${skill}`).toEqual([])
  }
})
