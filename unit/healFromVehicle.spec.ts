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
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import type { BodyExtent } from '../src/lib/game/body'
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
import { amountOf, give } from '../src/lib/game/inventory'
import { lobCentre } from '../src/lib/game/lobFlight'
import { createLocomotion } from '../src/lib/game/locomotion'
import { mountCentre } from '../src/lib/game/mountCentre'
import { overlap } from '../src/lib/game/orientedBox'
import { createOwnAim } from '../src/lib/game/ownAim'
import { pigBoxOn } from '../src/lib/game/pigBox'
import { SKILL } from '../src/lib/game/skills'
import { HULL_SHAPES } from '../src/lib/game/vehicles'
import type { Building } from '../src/lib/game/indoors'
import { terrain, terrainBlocks } from './fixture'

const CLIPS: ClipFrames[] = Array.from({ length: 100 }, () => ({
  frameCount: 20,
  rotations: new Float32Array(20 * 15 * 3)
}))
/** Every bone on the model's origin, which this body puts 160 over the soles
 * (exe: movement/collision-box.md, 0x4798B0). */
const SKELETON: Bone[] = Array.from({ length: 15 }, (_, bone) => ({ parentIndex: bone - 1, x: 0, y: 0, z: 0 }))
const BODY: BodyExtent = { footOffset: 160 }
/** The first medic step (lib/game/kits.ts); the exe's medics are 11..13. */
const ORDERLY = 11
const HERO = 16
/** The hull's middle over flat ground: half its depth (exe: 0x49E720). */
const MIDDLE = -96
const DEGREES_45 = 0x200
/** 37, a charge laid by hand (exe: the arm 0x47B3B1). */
const TNT = 37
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
  /** How high flat ground lies. */
  height?: number
}

const scene = ({ mounts = [{ name: 'TANK', x: 0, z: 0 }], medic = { x: 0, z: 900 }, friends = [], machine = false, hill = 0, height = 0 }: Setting) => {
  const ground = (_x: number, z: number): number => (hill === 0 ? height : 4000 - z * hill)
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
  /** The fire button held this many steps, the gauge filling. */
  const press = (steps = 1): void => {
    engine.battle.setFiring(true, true)
    step(steps)
    engine.battle.setFiring(false, false)
  }
  /** The pitch key held this many steps, up. */
  const pitch = (steps: number): void => {
    engine.battle.setAim(1)
    step(steps)
    engine.battle.setAim(0)
    step()
  }
  const dart = () => {
    until('the dart away', () => engine.shots.live().length > 0)
    return engine.shots.live()[0]
  }
  const ball = () => {
    until('the ball away', () => engine.grenades.all().length > 0)
    return engine.grenades.all()[0]
  }
  const [hull] = engine.indoors.all()
  // Past the opening beat, so the turn is being played.
  step(5)
  if (!machine) game.cutTurnStart()
  return { game, engine, medic: medicPig, friends: others, heard, hull, step, until, seat, take, press, pitch, dart, ball }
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

  test('the dart leaves the hidden pig’s hand at the pig’s own aim, not the gun’s', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDIC_DART, 2)
    one.pitch(20)
    const raised = one.hull.tilt - DEGREES_45
    expect(raised).toBeGreaterThan(20)
    one.press()
    const dart = one.dart()
    const { climb, heading } = wayOf(dart)
    // exe: 0x46A821..0x46A8B6 — the pitch keys move the pig's own aim and the
    // turret by the same change; the draw inside set the turret alone, so the
    // pig's is that change from 0. The round leaves at it (0x47ACB0).
    expect(climb).toBeCloseTo(raised, 4)
    // exe: 0x47A0A7 — along the pig's heading, the hull's.
    expect(heading).toBeCloseTo(one.medic.heading, 9)
    const from = bornAt(dart)
    const middle = mountCentre(one.hull)
    // exe: weapons/heal-from-vehicle.py — clip 28's frame 0 holds the dart 143.56
    // ahead of the hull's middle, 58.43 to the side and 192.52 under it; from a
    // middle at (0, 96, 0) that is cut to whole numbers toward zero (0x440FB0).
    expect(middle).toEqual({ x: 0, y: MIDDLE, z: 0 })
    expect(from.z).toBeCloseTo(143, 4)
    expect(Math.abs(from.x)).toBeCloseTo(58, 4)
    expect(from.y).toBeCloseTo(96, 4)
  })

  test('taken up again in the seat, the dart leaves by the aim the pig still has', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDIC_DART, 3)
    one.pitch(20)
    const raised = one.hull.tilt - DEGREES_45
    one.medic.holding = null
    one.step()
    // exe: 0x4692AE..0x46932B — the put-away inside lowers the turret alone…
    expect(one.hull.tilt).toBe(0)
    one.take(SKILL.MEDIC_DART, 3)
    // …and the draw inside lifts it to 45° again and writes no aim (0x4691B1..0x469250).
    expect(one.hull.tilt).toBe(DEGREES_45)
    one.press()
    expect(wayOf(one.dart()).climb).toBeCloseTo(raised, 4)
  })

  test('a pig brought up with the ball in hand has it out, and the gun up', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    give(one.medic.carrying, SKILL.MEDICINE_BALL, 2)
    one.medic.holding = SKILL.MEDICINE_BALL
    // As the console's `pow.give` and a training step do: the hand is handed over
    // whole, so the hands see no change in it.
    one.engine.battle.focus(one.medic)
    one.step()
    // exe: 0x469228..0x469250 — a weapon out in the seat has the turret at 45°.
    expect(one.hull.tilt).toBe(DEGREES_45)
  })

  /** The medic's next turn, the enemy's cut short. */
  const nextTurn = (one: Scene): void => {
    one.until('the enemy up', () => one.game.currentPig !== one.medic, 2000)
    one.game.cutTurnStart()
    one.game.hurryTurn(0.1)
    one.until('the medic up', () => one.game.currentPig === one.medic, 2000)
    one.game.cutTurnStart()
    one.step(2)
  }

  for (const { rounds, climb, says } of [
    // exe: 0x47B287..0x47B298 — the last ball takes the weapon out of the hand, and
    // every put-away after it leaves before it levels the aim (0x46915C).
    { rounds: 1, climb: DEGREES_45, says: 'the last ball thrown on foot leaves its 45 degrees to a pig that gets in' },
    // exe: 0x46915C..0x469163 → 0x4691A5 — a weapon put away on foot levels it.
    { rounds: 2, climb: 0, says: 'a ball put away on foot leaves the pig’s aim level' }
  ])
    test(says, { tag: '@nodata' }, () => {
      const one = scene({ medic: { x: 0, z: -3000 } })
      one.take(SKILL.MEDICINE_BALL, rounds)
      one.press(65)
      expect(wayOf(one.ball()).climb).toBeCloseTo(DEGREES_45, 0)
      nextTurn(one)
      one.seat(one.medic)
      one.take(SKILL.MEDIC_DART, 2)
      expect(one.hull.tilt).toBe(DEGREES_45)
      one.press()
      expect(wayOf(one.dart()).climb).toBeCloseTo(climb, 4)
    })

  /** The medic through the door, in or out. */
  const door = (one: Scene, inside: boolean): void => {
    one.engine.battle.action(ActionPress.DoorOrPutAway)
    one.until(inside ? 'in' : 'out', () => (one.engine.indoors.inside(one.medic) !== null) === inside)
    // The clip's 20 frames, and as many again on the feet.
    one.step(Math.ceil((40 * FRAME_SECONDS) / STEP_SECONDS))
  }

  /** The angle a dart leaves the seat at now. */
  const dartClimb = (one: Scene): number => {
    one.take(SKILL.MEDIC_DART, 2)
    one.press()
    return wayOf(one.dart()).climb
  }

  test('the aim is kept through the door, in and out', { tag: '@nodata' }, () => {
    const one = scene({ medic: { x: 0, z: -600 } })
    one.take(SKILL.MEDICINE_BALL, 1)
    one.press(65)
    one.ball()
    nextTurn(one)
    // exe: weapons/heal-from-vehicle.md § What was searched — no writer of the aim is on
    // the way in or out: the door's put-away finds nothing out (0x46915C, 0x4692B6).
    door(one, true)
    door(one, false)
    one.seat(one.medic)
    expect(dartClimb(one)).toBeCloseTo(DEGREES_45, 4)
  })

  test('the door puts a drawn weapon away on foot, and gets in level', { tag: '@nodata' }, () => {
    const one = scene({ medic: { x: 0, z: -600 } })
    one.take(SKILL.MEDICINE_BALL, 2)
    door(one, true)
    // exe: 0x49063B..0x49064F — the weapon in hand is put away while the pig still
    // stands outside, which levels its aim (0x4691A5).
    expect(dartClimb(one)).toBeCloseTo(0, 4)
  })

  test('the door out puts the weapon away in the seat, and leaves the aim', { tag: '@nodata' }, () => {
    const one = scene({ medic: { x: 0, z: -600 } })
    one.seat(one.medic)
    one.take(SKILL.MEDIC_DART, 2)
    one.pitch(20)
    const raised = one.hull.tilt - DEGREES_45
    door(one, false)
    // exe: 0x492F61 — the hand is emptied before the door's clip, inside: the turret is
    // lowered and the aim is not written (0x4692AE..0x46932B).
    expect(one.hull.tilt).toBe(0)
    one.seat(one.medic)
    expect(dartClimb(one)).toBeCloseTo(raised, 4)
  })

  test('a charge laid leaves the pig’s aim level', { tag: '@nodata' }, () => {
    const one = scene({ medic: { x: 0, z: -9000 } })
    one.take(TNT, 2)
    one.press()
    nextTurn(one)
    one.seat(one.medic)
    // exe: 0x46E7C6..0x46E7EE → 0x46A942 — the end of the draw levels the aim of a
    // weapon whose record does not aim, so the arm that takes the charge out of the hand
    // (0x47B423..0x47B42A) leaves 0 (`weapons/draw-end-aim.py`).
    expect(dartClimb(one)).toBeCloseTo(0, 4)
  })

  for (const { skill, aim } of [
    // exe: `weapons/draw-end-aim.py` — what 0x46A7F0 leaves at the end of each draw.
    { skill: 33, aim: 0x200 },
    { skill: 19, aim: 0x200 },
    { skill: 17, aim: 0 },
    { skill: 35, aim: 0 },
    { skill: 36, aim: 0 },
    { skill: 37, aim: 0 },
    { skill: 38, aim: 0 },
    { skill: 52, aim: 0 },
    { skill: 58, aim: 0 },
    { skill: 59, aim: 0 }
  ])
    test(`skill ${skill} drawn on foot puts the pig's own aim to ${aim}`, { tag: '@nodata' }, () => {
      const own = createOwnAim()
      const pig = scene({}).medic
      own.draw(pig, skill, false)
      // Taken out of the hand by its own use, it leaves the aim there.
      own.letGo(pig)
      expect(own.of(pig)).toBe(aim)
    })

  test.describe('the dart and its own tank', () => {
    /** A dart fired with the pitch key held so many steps first, till it ends or is
     * well away: the pig's aim, and what ended it. */
    const fired = (name: string, height: number, steps: number) => {
      // In the middle of a tile, as the script stands it: a dart coming up through the
      // ground inside one tile ends there (exe: movement/heightfield-segment.md).
      const one = scene({ mounts: [{ name, x: 256, z: 256 }], height })
      one.seat(one.medic)
      one.take(SKILL.MEDIC_DART, 2)
      if (steps > 0) one.pitch(steps)
      one.press()
      // The one its hull meets by the bottom is over in the step it leaves in.
      const ended = (): BattleEvent | undefined => one.heard.find((event) => event.kind === 'shotLanded')
      one.until('the dart away', () => ended() !== undefined || one.engine.shots.live().length > 0)
      const [dart] = one.engine.shots.live()
      const aim = dart === undefined ? Number.NaN : wayOf(dart).climb
      for (let k = 0; k < 20 && ended() === undefined; k++) one.step()
      return { aim, ended: ended(), y: dart?.y }
    }

    // exe: weapons/heal-from-vehicle.py — nothing takes the hull out of the physics
    // (0x47AC0F raises the pig's own bit alone), and the sweep 0x406AD0 asks once a
    // frame: a dart whose first frame ends inside is met (0x4063A2..0x40645C). In the
    // TANK that is from 520 up, in the AM_TANK from 612.
    test('aimed steeply it ends in the TANK, and not in the shorter AM_TANK', { tag: '@nodata' }, () => {
      const [tank, amTank] = ['TANK', 'AM_TANK'].map((name) => fired(name, 0, 56))
      for (const { aim } of [tank, amTank]) {
        expect(aim).toBeGreaterThan(520)
        expect(aim).toBeLessThan(608)
      }
      expect(tank.ended).toMatchObject({ hit: 'hard' })
      expect(amTank.ended).toBeUndefined()
    })

    test('aimed between 216 and 516 it is out of the TANK, and over the ground', { tag: '@nodata' }, () => {
      const { aim, ended, y } = fired('TANK', 0, 45)
      expect(aim).toBeGreaterThan(216)
      expect(aim).toBeLessThan(516)
      expect(ended).toBeUndefined()
      expect(y).toBeLessThan(-500)
    })

    // exe: the same — its start is half a unit under the bottom of the hull, so on
    // ground high enough for the cut to leave it there any dart that goes up goes in
    // by the bottom face, and is met.
    test('on high ground it ends in it at any aim above level', { tag: '@nodata' }, () => {
      expect(fired('TANK', 0, 45).aim, 'the same keys').toBeGreaterThan(4)
      const { ended } = fired('TANK', 500, 45)
      expect(ended).toMatchObject({ hit: 'hard' })
    })

    // exe: movement/heightfield-segment.md — a segment under the ground that goes
    // level or down is never stopped by it: the dart starts 96 under flat ground.
    test('fired level it goes on under the ground', { tag: '@nodata' }, () => {
      const { aim, ended, y } = fired('TANK', 0, 0)
      expect(aim).toBeCloseTo(0, 6)
      expect(ended).toBeUndefined()
      expect(y).toBeCloseTo(96, 4)
    })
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
      one.dart()
      // exe: 0x46A4CB..0x46A4FB — with no round left the attack's tail puts the
      // weapon away in the step it is fired, which lowers the turret (0x469317).
      expect(one.hull.tilt, `${rounds} darts`).toBe(tilt)
    }
  })

  test('the ball leaves the hidden pig’s hand, and heals whoever it bursts by', { tag: '@nodata' }, () => {
    const one = scene({ friends: [{ x: 0, z: 9000 }] })
    const [friend] = one.friends
    one.seat(one.medic)
    friend.health = 10
    one.take(SKILL.MEDICINE_BALL, 2)
    // Held near half the gauge: 150 a frame, which leaves (heal-from-vehicle.py),
    // and not so fast that it rolls off the map.
    one.press(65)
    const ball = one.ball()
    const { climb, heading } = wayOf(ball)
    // exe: 0x47B24E — the pitch is the pig's own aim: level, nothing moved it.
    expect(climb).toBeCloseTo(0, 4)
    expect(heading).toBeCloseTo(one.medic.heading, 9)
    // exe: weapons/heal-from-vehicle.py — clip 19's frame 13 holds the ball 34.90
    // behind the hull's middle, 69.46 to the side and 160.32 over it, cut to whole
    // numbers toward zero (0x47A128 → 0x440FB0).
    const centre = lobCentre(ball, BALL_RADIUS)
    expect(centre.z - ball.vz * ball.age).toBeCloseTo(-34, 4)
    expect(Math.abs(centre.x)).toBeCloseTo(69, 4)
    expect(centre.y).toBeCloseTo(MIDDLE - 160, 4)
    one.step(20)
    expect(ball.vz).toBeGreaterThan(0)
    expect(ball.z).toBeGreaterThan(1000)
    // The friend stands beside where it lies as its fuse runs out.
    friend.position = { x: ball.x + 5000, y: 0, z: ball.z }
    one.until('the burst', () => {
      if (one.engine.grenades.all().length > 0) friend.position = { x: ball.x + 300, y: 0, z: ball.z }
      return one.heard.some((event) => event.kind === 'blasted')
    })
    expect(healed(one)).toEqual([friend.id])
  })

  // exe: weapons/heal-from-vehicle.py — 0x47B1DB takes the pig's own body out of the
  // physics and not the hull's, and no sweep asks whose a shot is (0x406660). Run
  // through 0x406AD0 and 0x414010 from the hand, the least throw at a level aim, 75 a
  // frame, is turned back by the nose of both hulls, and from 150 up none is by either.
  for (const name of ['TANK', 'AM_TANK'])
    for (const { steps, least, most, back } of [
      { steps: 1, least: 75, most: 75, back: true },
      { steps: 65, least: 148, most: 187, back: false }
    ])
      test(`${back ? 'the weakest ball comes back off the inside of' : 'one of half the gauge is out of'} the ${name}`, { tag: '@nodata' }, () => {
        const one = scene({ mounts: [{ name, x: 0, z: 0 }] })
        one.seat(one.medic)
        one.take(SKILL.MEDICINE_BALL, 2)
        one.press(steps)
        const ball = one.ball()
        const speed = Math.round(ball.vz * FRAME_SECONDS)
        expect(speed).toBeGreaterThanOrEqual(least)
        expect(speed).toBeLessThanOrEqual(most)
        let turned = false
        // The TANK turns it back on its ninth frame, the AM_TANK on its eighth.
        for (let k = 0; k < 40; k++) {
          one.step()
          turned ||= ball.vz < 0
        }
        expect(turned).toBe(back)
      })

  test('the gun stays up after the last ball, until a weapon drawn there is put away', { tag: '@nodata' }, () => {
    const one = scene({})
    one.seat(one.medic)
    one.take(SKILL.MEDICINE_BALL, 1)
    one.pitch(10)
    const { tilt } = one.hull
    expect(tilt).toBeGreaterThan(DEGREES_45)
    one.press(20)
    one.ball()
    // exe: 0x47B287..0x47B298 — thrown, the last ball takes the weapon out of the hand
    // itself, so the put-away at the clip's end (0x46E3EE..0x46E40D) and the turn's
    // (0x49451A) leave before the turret (0x4692B6..0x4692BD).
    expect(one.hull.tilt).toBe(tilt)
    nextTurn(one)
    expect(one.medic.holding).toBeNull()
    expect(one.hull.tilt).toBe(tilt)
    one.take(SKILL.MEDIC_DART, 2)
    expect(one.hull.tilt).toBe(DEGREES_45)
    one.medic.holding = null
    one.step()
    // exe: 0x469317..0x46932B.
    expect(one.hull.tilt).toBe(0)
  })

  test('with rounds left it drops as the turn puts the weapon away', { tag: '@nodata' }, () => {
    for (const skill of [SKILL.MEDIC_DART, SKILL.MEDICINE_BALL]) {
      const one = scene({})
      one.seat(one.medic)
      one.take(skill, 2)
      one.press(20)
      one.until('the hand put away', () => one.medic.holding === null)
      // exe: 0x469317..0x46932B.
      expect(one.hull.tilt, `${skill}`).toBe(0)
    }
  })
})

test.describe("#867: a mount's own weapon and its last round", () => {
  /** The gunner with this many rounds of the mount's own in its magazine, its gun
   * raised off the level. */
  const manned = (name: string, skill: number, rounds: number): Scene => {
    const one = scene({ mounts: [{ name, x: 0, z: 0 }] })
    one.seat(one.medic)
    for (const slot of one.hull.magazine) if (slot.skill === skill) slot.amount = rounds
    one.medic.holding = skill
    one.step()
    one.until('the weapon out', () => one.engine.battle.view().mayAct)
    one.pitch(10)
    expect(one.hull.tilt).toBeGreaterThan(0)
    return one
  }

  // exe: 0x46A4CB..0x46A4FB — 39..44 and 47..49 have no clip: with the last round
  // spent (0x469809..0x4698B5) the attack's tail puts the weapon away in the step it
  // is fired, which lowers the gun (0x469317, 0x46934E). weapons/heal-from-vehicle.md
  // § The clip runs in the vehicle.
  for (const { name, skill } of [
    { name: 'TANK', skill: 47 },
    { name: 'AM_TANK', skill: 49 },
    { name: 'BIG_GUN', skill: 39 }
  ])
    test(`the ${name}'s gun levels as ${skill}'s last leaves it, and not before the last`, { tag: '@nodata' }, () => {
      for (const rounds of [2, 1]) {
        const one = manned(name, skill, rounds)
        const { tilt } = one.hull
        one.press(20)
        const cell = one.hull.magazine.find((slot) => slot.skill === skill)
        one.until('fired', () => cell?.amount === rounds - 1)
        expect(one.hull.tilt, `${rounds} left`).toBe(rounds === 1 ? 0 : tilt)
      }
    })

  // exe: 0x479E96..0x479EC3 — 45's and 46's put-away is the end of the burst.
  for (const skill of [45, 46])
    test(`the PILLBOX's gun levels at the end of ${skill}'s last burst`, { tag: '@nodata' }, () => {
      const one = manned('PILLBOX', skill, 1)
      const { tilt } = one.hull
      one.press()
      one.until('firing', () => one.engine.shots.live().length > 0)
      one.step(5)
      expect(one.engine.shots.bursting()).toBe(true)
      expect(one.hull.tilt).toBe(tilt)
      one.until('the burst over', () => !one.engine.shots.bursting())
      one.step()
      expect(one.hull.tilt).toBe(0)
    })
})
