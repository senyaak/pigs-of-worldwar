// PHASE 002 (domain) — A MEDIC'S HEALS AND THE INSIDE OF A VEHICLE OR A BUILDING
// (#867), through the whole headless engine on flat ground.
//
// `[exe]`, the disasm repo: `weapons/heal-from-vehicle.md` — what 17 MEDIC DART,
// 33 MEDICINE BALL and 52 HEALING HANDS do for a pig in a vehicle, and whom no
// heal reaches; `movement/sweep.md` § The candidates for the body out of the
// physics. The player's menu in a vehicle (R1) is here too: what it lists is
// unit/mountMenu.spec.ts's.

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { Bone } from '../src/lib/formats/hir'
import { AIM_UNITS } from '../src/lib/game/aim'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BodyExtent } from '../src/lib/game/body'
import { muzzleOffset } from '../src/lib/game/bullets'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { leanStep } from '../src/lib/game/hullLean'
import { setDownInPlace } from '../src/lib/game/hullSetDown'
import { colliderPose } from '../src/lib/game/hullCollider'
import { hullBoxOf } from '../src/lib/game/hullBody'
import { choosableIn } from '../src/lib/game/indoors'
import { amountOf } from '../src/lib/game/inventory'
import { lobCentre } from '../src/lib/game/lobFlight'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountCentre } from '../src/lib/game/mountCentre'
import { overlap } from '../src/lib/game/orientedBox'
import { pigBoxOn } from '../src/lib/game/pigBox'
import { HAND_BONE } from '../src/lib/game/pose'
import { MODEL_SCALE } from '../src/lib/game/scale'
import { SKILL } from '../src/lib/game/skills'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import type { Building } from '../src/lib/game/indoors'
import { terrain, terrainBlocks } from './fixture'

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * 15 * 3)
}))
/** How far ahead of the pig's body its hand is as clip 19 lets go: 70, measured on
 * the installed pig.HIR and mcap.mad. */
const HAND_AHEAD = 70
/** Every bone on the model's origin, which this body puts 160 over the soles
 * (exe: movement/collision-box.md, 0x4798B0), but the hand, which is ahead of it.
 * A model is drawn at half its size (lib/game/scale.ts). */
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({
  parentIndex: bone - 1,
  x: bone === HAND_BONE ? HAND_AHEAD / MODEL_SCALE : 0,
  y: 0,
  z: 0
}))
/** The thrown family's row 2, (0, 0, 100) off the hand (exe: weapons/shoot.md, 0x47A128). */
const BALL_OFFSET = 100 * MODEL_SCALE
const BODY: BodyExtent = { footOffset: 160 }
/** The first medic step (lib/game/kits.ts); the exe's medics are 11..13. */
const ORDERLY = 11
const HERO = 16
/** The hull's middle over flat ground: half its depth (exe: 0x49E720). */
const MIDDLE = -96
const DEGREES_45 = 0x200
/** The ball's collider (exe: the arm 0x4322AE, weapons/fire/collider-by-kind.md). */
const BALL_RADIUS = 64

const record = (id: number, name: string, x: number, z: number): MapObject =>
  ({
    id,
    name,
    x,
    y: 192,
    z,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 384, z: 384 },
    contents: null,
    fields: []
  }) as unknown as MapObject

interface Setting {
  /** What stands on the map: the first is at the origin. */
  mounts?: { name: string; x: number; z: number }[]
  /** Where the medic and the others stand. */
  medic?: { x: number; z: number }
  friends?: { x: number; z: number }[]
  /** Whether the machine plays the medic's side. */
  machine?: boolean
  /** How steeply the ground falls away toward +z, the hull's nose. */
  hill?: number
}

const scene = ({ mounts = [{ name: 'TANK', x: 0, z: 0 }], medic = { x: 0, z: 900 }, friends = [], machine = false, hill = 0 }: Setting) => {
  const ground = (_x: number, z: number): number => (hill === 0 ? 0 : 4000 - z * hill)
  const on = (at: { x: number; z: number }) => ({ ...at, y: -ground(at.x, at.z), heading: 0, body: BODY })
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['medic', ...friends.map((_, i) => `friend${i}`)] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { ...on(medic), pigClass: ORDERLY },
      ...friends.map((at) => ({ ...on(at), pigClass: HERO })),
      on({ x: 9000, z: 9000 })
    ],
    turnSeconds: 30
  })
  const query = terrain(ground)
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(ground),
      terrainArt: [],
      objects: mounts.map(({ name, x, z }, i) => ({ ...record(i + 1, name, x, z), y: ground(x, z) + 192 })),
      clips: CLIPS,
      skeleton: SKELETON,
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: (side) => machine && side === 0,
    networkGame: true
  })
  const step = (count = 1): void => {
    for (let k = 0; k < count; k++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean, limit = 800): void => {
    for (let k = 0; k < limit && !done(); k++) step()
    expect(done(), what).toBe(true)
  }
  const seat = (pig: Pig, index = 0): void => {
    const mount = engine.indoors.all()[index]
    engine.indoors.seat(pig, mount, createLocomotion(query, pig.position.x, pig.position.z, 0))
  }
  const [medicPig, ...others] = game.players[0].pigs
  const take = (skill: number, rounds: number): void => {
    medicPig.carrying.length = 0
    medicPig.carrying.push({ skill, amount: rounds })
    medicPig.holding = skill
    // A step for the hands to see it (lib/game/battle/hands.ts).
    step()
    until('the weapon out', () => engine.battle.view().mayAct)
  }
  const press = (): void => {
    engine.battle.setFiring(true, true)
    step()
    engine.battle.setFiring(false, false)
  }
  const [hull] = engine.indoors.all()
  // Past the opening beat, so the turn is being played.
  step(5)
  if (!machine) game.cutTurnStart()
  return { game, engine, medic: medicPig, friends: others, heard, hull, step, until, seat, take, press }
}

/** Where the soles of a pig are that stands on the hull at a place, its box
 * brought down to the hull's (exe: movement/collision-box.md, 0x4798B0). */
const roofAt = (hull: Building, at: { x: number; z: number }): number => {
  const box = hullBoxOf(colliderPose(hull), HULL_SHAPES[hull.kind])
  let feet = mountCentre(hull).y - 1000
  while (!overlap(pigBoxOn({ x: at.x, y: feet + 1, z: at.z }), box)) feet++
  return feet
}

type Scene = ReturnType<typeof scene>

const healed = (one: Scene): number[] => one.heard.flatMap((event) => (event.kind === 'healed' ? [event.pig] : []))

/** Where a round flying straight was born: its first thirty frames are a line
 * (exe: weapons/medic.md, the row's life). */
const bornAt = (shot: { x: number; y: number; z: number; vx: number; vy: number; vz: number; age: number }) => {
  const seconds = shot.age * FRAME_SECONDS
  return { x: shot.x - shot.vx * seconds, y: shot.y - shot.vy * seconds, z: shot.z - shot.vz * seconds }
}

/** The angle a velocity climbs at, in 4096ths, and its heading. */
const wayOf = (v: { vx: number; vy: number; vz: number }): { climb: number; heading: number } => ({
  climb: (Math.atan2(-v.vy, Math.hypot(v.vx, v.vz)) / (2 * Math.PI)) * AIM_UNITS,
  heading: Math.atan2(v.vx, v.vz)
})

test.describe('#867 R1: in a vehicle a medic is offered no heal', () => {
  for (const name of ['TANK', 'AM_TANK', 'AMLAUNCH', 'BOAT', 'CARRY']) {
    test(name, { tag: '@nodata' }, () => {
      const one = scene({ mounts: [{ name, x: 0, z: 0 }] })
      const carried = [SKILL.MEDIC_DART, SKILL.MEDICINE_BALL, SKILL.HEALING_HANDS, SKILL.MEDIC].map((skill) => ({
        skill,
        amount: 3
      }))
      // exe: skills/menu.md § The builder, 0x468C26 — a pig in a vehicle is
      // shown the vehicle's own cells; of its own, 57..59 alone
      // (0x468DEF..0x468DFC).
      const offered = choosableIn(carried, one.hull, 1).map((slot) => slot.skill)
      for (const { skill } of carried) expect(offered).not.toContain(skill)
    })
  }
})

test.describe('#867 R2: HEALING HANDS from a vehicle', () => {
  test('are laid on from the middle of the hull, the way it faces, and sound there', { tag: '@nodata' }, () => {
    const one = scene({ friends: [{ x: 0, z: 700 }, { x: 0, z: -600 }] })
    const [ahead, behind] = one.friends
    one.seat(one.medic)
    ahead.health = behind.health = 10
    // A record of yaw 0 stands with its nose along +z, and the pig faces the
    // hull's way (exe: 0x49A53E..0x49A58B).
    expect(one.medic.heading).toBeCloseTo(0, 9)
    one.take(SKILL.HEALING_HANDS, 2)
    one.heard.length = 0
    one.press()
    one.until('the gesture over', () => !one.engine.heals.running())
    // exe: weapons/heal-from-vehicle.md § To whom — within 1024 of the hull's
    // centre and 45° of its heading (0x49A5F2..0x49A652, 0x47B8AE): the one
    // behind, though nearer, is not chosen.
    expect(healed(one)).toEqual([ahead.id])
    expect(ahead.health).toBe(30)
    expect(behind.health).toBe(10)
    expect(amountOf(one.medic.carrying, SKILL.HEALING_HANDS)).toBe(1)
    // exe: 0x49A5F2..0x49A652 — the seated pig's body is the hull's position, on
    // every axis: P_HEAL plays there (0x47BE0F..0x47BE11).
    const began = one.heard.find((event) => event.kind === 'healBegan')
    expect(began).toMatchObject({ pig: one.medic.id, at: { x: 0, y: MIDDLE, z: 0 } })
  })

  test('with nobody ahead say "oww" from the hull too, and spend nothing', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.HEALING_HANDS, 2)
    one.press()
    one.until('the gesture over', () => !one.engine.heals.running())
    // exe: 0x47BD3C → 0x47C6D2, at the healer.
    expect(one.heard.find((event) => event.kind === 'healFailed')).toMatchObject({ at: { x: 0, y: MIDDLE, z: 0 } })
    expect(amountOf(one.medic.carrying, SKILL.HEALING_HANDS)).toBe(2)
  })

  test('the computer heals a hurt friend on its nose, and backs off', { tag: '@nodata' }, () => {
    // The nose down a hill of 21.8 degrees, and the friend on the nose end of the
    // roof. On level ground a TANK reaches nobody: the blow asks for a friend it
    // faces, within 300 of its middle (exe: 0x444EB7) and no more than 300 off its
    // height (0x444F65..0x444F73), and its nose alone is 352 long.
    const one = scene({ friends: [{ x: 3000, z: 0 }], machine: true, hill: 0.4 })
    const [friend] = one.friends
    // Leaned and set down as a hull that has been driven there (exe: 0x49E200, 0x49E720).
    const heightOf = (x: number, z: number): number => one.engine.query.height(x, z)
    for (let k = 0; k < 200; k++) leanStep(one.hull.lean, one.hull.box, HULL_SHAPES[one.hull.kind], heightOf, 1)
    const { top, bottom } = setDownInPlace(one.hull, heightOf)
    one.hull.box.top = top
    one.hull.box.bottom = bottom
    one.seat(one.medic)
    friend.position = { x: 0, y: roofAt(one.hull, { x: 0, z: 290 }), z: 290 }
    friend.health = 10
    one.medic.carrying.length = 0
    one.medic.carrying.push({ skill: SKILL.HEALING_HANDS, amount: 3 })
    one.game.cutTurnStart()
    one.until('healed by the machine', () => healed(one).includes(friend.id), 3000)
    expect(one.engine.indoors.inside(one.medic)).toBe(one.hull)
    const healedAt = one.hull.box.z
    one.step(200)
    // exe: weapons/heal-from-vehicle.md § What the player sees 2, the step back
    // 0x44A9E0 — the hull backs off, away from its nose.
    expect(one.hull.box.z).toBeLessThan(healedAt - 100)
  })
})

test.describe('#867 R3: no heal reaches a pig inside', () => {
  // exe: 0x47B8E6..0x47B90A — 52 passes over states 4 and 3, a building and a
  // vehicle; 0x406A3F — a body out of the physics is no sweep's candidate, so
  // neither the dart nor the ball's cloud meets it.
  for (const mount of ['TANK', 'PILLBOX']) {
    /** The medic on foot 700 in front of the mount, its passenger hurt and
     * poisoned, and another hurt pig on foot beyond the medic's reach of 52. */
    const field = (): Scene => {
      const one = scene({
        mounts: [{ name: mount, x: 0, z: 0 }],
        medic: { x: 0, z: -700 },
        friends: [{ x: 60, z: 60 }, { x: 0, z: 900 }]
      })
      one.seat(one.friends[0])
      for (const pig of one.friends) pig.health = 10
      one.engine.poison.afflict(one.friends[0])
      return one
    }

    test(`52 HEALING HANDS pass over one in a ${mount}`, { tag: '@nodata' }, () => {
      const one = field()
      const [inside] = one.friends
      one.take(SKILL.HEALING_HANDS, 2)
      one.press()
      one.until('the gesture over', () => !one.engine.heals.running())
      expect(healed(one)).toEqual([])
      expect(inside.health).toBe(10)
      expect(one.engine.poison.poisoned(inside)).toBe(true)
      expect(amountOf(one.medic.carrying, SKILL.HEALING_HANDS)).toBe(2)
    })

    test(`the MEDIC DART ends on the ${mount}`, { tag: '@nodata' }, () => {
      const one = field()
      one.take(SKILL.MEDIC_DART, 2)
      one.press()
      one.until('the dart ended', () => one.heard.some((event) => event.kind === 'shotLanded'))
      // On the side that faces the medic, short of the middle where its passenger is.
      const ended = one.heard.flatMap((event) => (event.kind === 'shotLanded' ? [event] : []))
      expect(ended.map(({ hit }) => hit)).toEqual(['hard'])
      expect(ended[0].at.z).toBeLessThan(0)
      expect(healed(one)).toEqual([])
      expect(one.friends[0].health).toBe(10)
    })

    test(`the MEDICINE BALL's burst heals beside the ${mount}, not in it`, { tag: '@nodata' }, () => {
      const one = field()
      const [inside, outside] = one.friends
      one.engine.grenades.drop(SKILL.MEDICINE_BALL, { x: 0, y: -80, z: 600 }, 0, 0, 0)
      one.until('the ball burst', () => one.heard.some((event) => event.kind === 'blasted'))
      expect(healed(one)).toContain(outside.id)
      expect(healed(one)).not.toContain(inside.id)
      expect(inside.health).toBe(10)
      expect(one.engine.poison.poisoned(inside)).toBe(true)
    })
  }
})

test.describe('#867 R4: the MEDIC DART and the MEDICINE BALL from a vehicle', () => {
  for (const name of ['TANK', 'AM_TANK'])
    for (const skill of [SKILL.MEDIC_DART, SKILL.MEDICINE_BALL])
      test(`${skill} in hand lifts the ${name}'s gun to 45 degrees`, { tag: '@nodata' }, () => {
        const one = scene({ mounts: [{ name, x: 0, z: 0 }] })
        one.seat(one.medic)
        one.step()
        expect(one.hull.tilt).toBe(0)
        one.take(skill, 2)
        one.step()
        // exe: 0x469228..0x469250 — the draw moves the turret by 0x200 less its
        // angle.
        expect(one.hull.tilt).toBe(DEGREES_45)
        // …and what is drawn is that barrel.
        expect(one.engine.snapshot().mounts.find((mount) => mount.id === one.hull.id)?.tilt).toBe(DEGREES_45)
        one.medic.holding = null
        one.step()
        // exe: 0x469317..0x46932B — put away, it is lowered by its angle.
        expect(one.hull.tilt).toBe(0)
      })

  test('the dart leaves the middle of the hull at the pig’s own aim, not the gun’s', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDIC_DART, 2)
    one.engine.battle.setAim(1)
    one.step(20)
    one.engine.battle.setAim(0)
    one.step()
    const raised = one.hull.tilt - DEGREES_45
    expect(raised).toBeGreaterThan(20)
    one.press()
    one.until('the dart away', () => one.engine.shots.live().length > 0)
    const [dart] = one.engine.shots.live()
    const { climb, heading } = wayOf(dart)
    // exe: 0x46A821..0x46A8B6 — the pitch keys move the pig's own aim and the
    // turret by the same change; the draw inside set the turret alone, so the
    // pig's is that change from 0. The round leaves at it (0x47ACB0).
    expect(climb).toBeCloseTo(raised, 4)
    // exe: 0x47A0A7 — along the pig's heading, the hull's.
    expect(heading).toBeCloseTo(one.medic.heading, 9)
    // exe: 0x47A0DC — born off the hand of the pig posed at the hull's middle
    // (0x49A5F2..0x49A652): 17's muzzle row, at half size (anim/bone-point.md).
    const off = muzzleOffset(SKILL.MEDIC_DART)
    if (off === null) throw new Error('17 has no muzzle')
    const from = bornAt(dart)
    const middle = mountCentre(one.hull)
    const reach = Math.hypot(from.x - middle.x, from.y - middle.y, from.z - (middle.z + HAND_AHEAD))
    expect(reach).toBeCloseTo(Math.hypot(off.x, off.y, off.z) * MODEL_SCALE, 3)
  })

  test('the gun drops when the last dart is spent, and stays up while one is left', { tag: '@nodata' }, () => {
    for (const { rounds, tilt } of [
      { rounds: 2, tilt: DEGREES_45 },
      { rounds: 1, tilt: 0 }
    ]) {
      const one = scene({})
      one.seat(one.medic)
      one.take(SKILL.MEDIC_DART, rounds)
      one.press()
      one.until('the dart away', () => one.engine.shots.live().length > 0)
      // exe: 0x46A4CB..0x46A4FB — with no round left the attack's tail puts the
      // weapon away in the step it is fired, which lowers the turret (0x469317).
      expect(one.hull.tilt, `${rounds} darts`).toBe(tilt)
    }
  })

  test('the ball leaves the middle of the hull, and heals whoever it bursts by', { tag: '@nodata' }, () => {
    // The friend is beside where the ball has rolled to by its fuse's end, on this
    // flat ground, and out of its way.
    const one = scene({ friends: [{ x: 600, z: 15000 }] })
    const [friend] = one.friends
    one.seat(one.medic)
    friend.health = 10
    one.take(SKILL.MEDICINE_BALL, 2)
    // Held near half the gauge: fast enough to be past the nose, 352 ahead, by the
    // ball's second test, and not so fast that it rolls off the map.
    one.engine.battle.setFiring(true, true)
    one.step(65)
    one.engine.battle.setFiring(false, false)
    one.until('the ball away', () => one.engine.grenades.all().length > 0)
    const [ball] = one.engine.grenades.all()
    const { climb, heading } = wayOf(ball)
    // exe: 0x47B24E — the pitch is the pig's own aim: level, nothing moved it.
    expect(climb).toBeCloseTo(0, 4)
    expect(heading).toBeCloseTo(one.medic.heading, 9)
    const middle = mountCentre(one.hull)
    // exe: 0x47A128 → 0x47B24E — the hand of the pig at the hull's middle: the
    // ball's centre is its row off it, at the middle's height.
    const centre = lobCentre(ball, BALL_RADIUS)
    expect(Math.hypot(centre.x - middle.x, centre.z - ball.vz * ball.age - (middle.z + HAND_AHEAD))).toBeCloseTo(BALL_OFFSET, 6)
    expect(centre.y).toBeCloseTo(middle.y, 6)
    // Past the nose it flies on.
    one.step(20)
    expect(ball.vz).toBeGreaterThan(0)
    expect(ball.z).toBeGreaterThan(1000)
    one.until('the burst', () => one.heard.some((event) => event.kind === 'blasted'))
    expect(healed(one)).toEqual([friend.id])
  })

  test('a weak ball comes off the inside of its own hull', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDICINE_BALL, 2)
    one.engine.battle.setFiring(true, true)
    one.step(20)
    one.engine.battle.setFiring(false, false)
    one.until('the ball away', () => one.engine.grenades.all().length > 0)
    const [ball] = one.engine.grenades.all()
    expect(ball.vz).toBeGreaterThan(0)
    let farthest = ball.z
    let turnedBack = false
    for (let k = 0; k < 120 && one.engine.grenades.all().length > 0; k++) {
      one.step()
      farthest = Math.max(farthest, ball.z)
      turnedBack ||= ball.vz < 0
    }
    // exe: 0x47B1DB takes the pig's own body out of the physics and not the
    // hull's, and no sweep asks whose a shot is (0x406660): the TANK's nose, 352
    // from its middle, turns the ball back from the inside (0x404200).
    expect(farthest).toBeGreaterThan(200)
    expect(farthest).toBeLessThan(352)
    expect(turnedBack).toBe(true)
  })

  test('the gun drops with the last ball at the end of its throw, not before', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDICINE_BALL, 1)
    one.engine.battle.setFiring(true, true)
    one.until('the ball away', () => one.engine.grenades.all().length > 0)
    one.engine.battle.setFiring(false, false)
    // exe: 0x46E3EE..0x46E40D — clip 19 throws at its event and the hand is put
    // away at its end, with no ball left.
    expect(one.hull.tilt).toBe(DEGREES_45)
    one.until('the throw over', () => one.hull.tilt === 0, 60)
  })

  test('with darts left it drops as the turn puts the weapon away', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDIC_DART, 2)
    one.press()
    one.until('the hand put away', () => one.medic.holding === null)
    // exe: 0x469317..0x46932B.
    expect(one.hull.tilt).toBe(0)
  })
})
