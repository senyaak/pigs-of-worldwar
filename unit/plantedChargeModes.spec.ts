// PHASE 002 (domain) — THE FOUR SECONDS AFTER A PLANTED CHARGE (#836): what a
// jump, a door and a carrier's pick-up do in them, and how they end. In a whole
// headless engine on flat fixture ground, the keys pressed the way the input
// layer presses them.
//
// `[exe]`, the disasm repo: `turns/run-away-modes.md` (mode 11, 0x494584, and
// mode 13, 0x494641, from the door toggles 0x47CA95..0x47CAA0 and
// 0x47CB3E..0x47CB51 and the pick-up 0x4782DE), `objects/ai-vehicle-out.md` (a
// vehicle's way out for any side's pig), `turns/clock-hold.md` (the run-out put
// off, 0x4901A4..0x4901E3), `weapons/laid-charge-press.md` (FIRE, 0x494882).

import { expect, test } from '@playwright/test'

import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import { BEAT_QUIET_FRAMES } from '../src/lib/game/aftermath'
import { FRAME_SECONDS, fromExeFrames } from '../src/lib/game/ballistics'
import { ActionPress } from '../src/lib/game/battle/actionKey'
import { NO_BODY } from '../src/lib/game/body'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import type { ClipFrames } from '../src/lib/game/clipPose'
import { DOOR_FROM } from '../src/lib/game/doorway'
import { createEngine, STEP_SECONDS } from '../src/lib/game/engine'
import type { Engine } from '../src/lib/game/engine'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { lobOf } from '../src/lib/game/grenade'
import { copyLocomotion } from '../src/lib/game/locomotion'
import { PHASE_UNITS } from '../src/lib/game/melee'
import { SKILL } from '../src/lib/game/skills'
import { terrain, terrainBlocks } from './fixture'

/** The SAPPER, whose kit holds 37 TNT (lib/game/kits.ts). */
const SAPPER = 5
/** The doorway's clip 7 is 54 frames (`anim/moment-sounds.md`). */
const DOOR_FRAMES = 54
const BONE_FLOATS = 15 * 3
const CLIPS: ClipFrames[] = Array.from({ length: 128 }, (_, index) => {
  const frameCount = index === INOUT_CLIP ? DOOR_FRAMES : 28
  return { frameCount, rotations: new Float32Array(frameCount * BONE_FLOATS) }
})

const MOUNT_ID = 1
/** A mount with its middle at (0, 0). */
const mount = (name: string): MapObject =>
  ({
    id: MOUNT_ID,
    name,
    x: 0,
    y: 176,
    z: 0,
    yaw: 0,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null,
    fields: []
  }) as unknown as MapObject

/** A minute of steps: a turn that lasts it never ends. */
const CAP = 60 / STEP_SECONDS
/** One step of the exe's, 40 ms, and one of the engine's over it. */
const SLACK = FRAME_SECONDS + 2 * STEP_SECONDS

interface Scene {
  game: Game
  engine: Engine
  acting: Pig
  friend: Pig
  heard: BattleEvent[]
  /** Steps until `done`, and how many it took. */
  until: (what: string, done: () => boolean, limit?: number) => number
  step: (count?: number) => void
  door: () => void
  fire: () => void
  /** Nobody may drive, choose or fire. */
  locked: () => boolean
  charges: () => number
}

interface Setting {
  name: string
  computer?: boolean
  /** Water everywhere past this far from the mount. */
  waterPast?: number
  /** Wall everywhere past this far from the mount. */
  wallPast?: number
  /** The ground's height, up; flat 0 without it. */
  ground?: (x: number, z: number) => number
}

/** The acting pig 600 off the mount's middle, facing it, its turn running. */
const scene = ({ name, computer = false, waterPast = Infinity, wallPast = Infinity, ground = () => 0 }: Setting): Scene => {
  const game = new Game({
    players: [
      { name: 'A', pigNames: ['acting', 'friend'] },
      { name: 'B', pigNames: ['enemy'] }
    ],
    spawns: [
      { x: 600, z: 0, heading: -Math.PI / 2, pigClass: SAPPER },
      { x: 7000, z: 7000, heading: 0, body: NO_BODY },
      { x: -7000, z: -7000, heading: 0, body: NO_BODY }
    ]
  })
  game.cutTurnStart()
  const [acting, friend] = game.players[0].pigs
  // Enough points to live through its own charge.
  for (const pig of [acting, friend]) pig.health = 5000
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const query = terrain(ground)
  query.isWater = (x, z) => Math.hypot(x, z) > waterPast
  query.walkable = (x, z) => Math.hypot(x, z) <= wallPast
  const engine = createEngine({
    world: {
      game,
      blocks: terrainBlocks(ground),
      terrainArt: [],
      objects: [mount(name)],
      clips: CLIPS,
      skeleton: [],
      map: 'SPEC',
      parachutes: false
    },
    bus,
    onChanged: () => {},
    query,
    computer: () => computer
  })
  const step = (count = 1): void => {
    for (let at = 0; at < count; at++) engine.update(STEP_SECONDS)
  }
  const until = (what: string, done: () => boolean, limit = CAP): number => {
    let steps = 0
    while (steps < limit && !done()) {
      step()
      steps++
    }
    expect(done(), what).toBe(true)
    return steps
  }
  step(2)
  return {
    game,
    engine,
    acting,
    friend,
    heard,
    until,
    step,
    door: () => engine.battle.action(ActionPress.DoorOrPutAway),
    fire: () => {
      engine.battle.setFiring(true, true)
      step()
      engine.battle.setFiring(false, false)
    },
    locked: () => engine.battle.situation().locked,
    charges: () => heard.filter((event) => event.kind === 'blasted').length
  }
}

/** TNT laid, and the pig the player's again on its four seconds. */
const planted = (setting: Setting): Scene => {
  const one = scene(setting)
  const { engine, acting, game } = one
  acting.holding = SKILL.TNT
  one.until('the TNT is out', () => engine.battle.view().mayAct)
  one.fire()
  // exe: 0x494607 — the wait's own arm: the clock re-stamped to the record's
  // 400 hundredths and the pig handed back in mode 6 (0x4945FD).
  one.until('handed back', () => !one.locked())
  expect(game.timeLeft, 'four seconds').toBeGreaterThan(4 - SLACK)
  expect(game.timeLeft).toBeLessThanOrEqual(4)
  expect(engine.grenades.live(), 'the charge lies there').toBe(1)
  return one
}

/** Inside the mount with no climb played, as a door would leave it. */
const seat = ({ engine, acting }: Scene, pig: Pig = acting): void => {
  const mountOf = engine.indoors.all()[0]
  engine.indoors.goIn(pig, mountOf, copyLocomotion(engine.battle.view().loco))
}

/** The clock at `left` seconds, as if the rest had been played. */
const leave = ({ game }: Scene, left: number): void => game.hurryTurn(left)

/** The turn ends, and only once the charge has gone off. */
const endsAfterTheBlast = (one: Scene): void => {
  const { game, engine, acting } = one
  one.until('the charge has gone off', () => one.charges() > 0)
  expect(game.currentPig, 'the turn waited for the blast').toBe(acting)
  one.until('the turn has passed', () => game.currentPig !== acting)
  expect(engine.grenades.live()).toBe(0)
}

for (const name of ['SHELTER', 'TANK']) {
  test(`R1 WHEN the door of a ${name} is pressed in the four seconds THEN the climb plays, the clock running, and the pig is given back inside with the time left`, { tag: '@nodata' }, () => {
    const one = planted({ name })
    const { game, engine, acting } = one
    const before = game.timeLeft
    one.door()
    one.step()
    expect(one.locked(), 'climbing').toBe(true)
    one.until('inside', () => engine.indoors.inside(acting) !== null)
    // exe: turns/run-away-modes.md § The door button — no flag is raised on the
    // way in (0x47CAA7..0x47CAE4, 0x47CB5E..0x47CB98), so mode 11 (0x494584)
    // leaves for mode 6 (0x494729): no wait for the charge.
    expect(one.locked(), 'given back at the clip\'s end').toBe(false)
    // exe: 0x48FECD..0x48FEFA — mode 11 holds no clock by its number, and the
    // hold is down since 0x494607.
    expect(before - game.timeLeft).toBeGreaterThan(DOOR_FRAMES * FRAME_SECONDS - SLACK)
    expect(before - game.timeLeft).toBeLessThan(DOOR_FRAMES * FRAME_SECONDS + SLACK)
    expect(engine.grenades.live(), 'the charge has not gone off').toBe(1)
    expect(game.currentPig).toBe(acting)
  })
}

test.describe('R2 a carrier driven into a pig of its side', () => {
  /** At the wheel, the friend in the carrier's way, and the walk key down until
   * the touch. */
  const touch = (one: Scene): void => {
    const { engine, friend } = one
    seat(one)
    const { heading } = one.acting
    friend.position = { x: Math.sin(heading) * 700, y: 0, z: Math.cos(heading) * 700 }
    engine.battle.setIntent(1, 0, true)
    one.until('touched', () => engine.indoors.occupants(MOUNT_ID) === 2, 100)
  }

  test('WHEN it touches him THEN he climbs aboard, nobody driving meanwhile, and control comes back with the time left', { tag: '@nodata' }, () => {
    const one = scene({ name: 'CARRY' })
    const { game, engine, acting, friend } = one
    touch(one)
    // exe: 0x4782B0..0x4782BD — the pig touched is handed 60 and fired: the
    // vehicle IN arm, which lists him on its first frame (0x469FBA) and plays
    // clip 7.
    expect(engine.indoors.inside(friend), 'on the list, not inside yet').toBeNull()
    expect(engine.anim.wornBy(friend).index).toBe(INOUT_CLIP)
    // exe: 0x4782DE → 0x495200 — mode 11 until the clip's end lets it go
    // (0x47CB02): the pad drives nothing in it, and the clock runs.
    expect(one.locked(), 'taken out of the player\'s hands').toBe(true)
    const before = game.timeLeft
    const hull = { ...engine.indoors.all()[0].box }
    // Where it stood on the last step nobody drove.
    let stood = hull
    const steps = one.until('aboard', () => {
      if (one.locked()) stood = { ...engine.indoors.all()[0].box }
      return engine.indoors.inside(friend) !== null
    })
    expect(steps * STEP_SECONDS).toBeGreaterThan(DOOR_FRAMES * FRAME_SECONDS - SLACK)
    expect(steps * STEP_SECONDS).toBeLessThan(DOOR_FRAMES * FRAME_SECONDS + SLACK)
    expect({ x: stood.x, z: stood.z }, 'the hull stood').toEqual({ x: hull.x, z: hull.z })
    expect(before - game.timeLeft, 'the clock ran').toBeGreaterThan(DOOR_FRAMES * FRAME_SECONDS - SLACK)
    expect(one.locked(), 'given back').toBe(false)
    expect(game.currentPig).toBe(acting)
    // …and the key still down drives on.
    one.step(5)
    const on = engine.indoors.all()[0].box
    expect(Math.hypot(on.x - stood.x, on.z - stood.z)).toBeGreaterThan(0)
  })

  test('WHEN he is touched in the air THEN he hangs there through the crouch, and is inside no sooner', { tag: '@nodata' }, () => {
    const one = scene({ name: 'CARRY' })
    const { engine, acting, friend } = one
    seat(one)
    friend.position = { x: Math.sin(acting.heading) * 700, y: 0, z: Math.cos(acting.heading) * 700 }
    engine.battle.fling(friend, { vx: 0, vy: -1500, vz: 0 })
    engine.battle.setIntent(1, 0, true)
    one.until('touched', () => engine.indoors.occupants(MOUNT_ID) === 2, 100)
    const { x, y, z } = friend.position
    expect(y, 'off the ground').toBeLessThan(-50)
    // exe: 0x47825F, 0x47827D — the pick-up lowers the two flags the IN arm's
    // test of a pig in the air reads (0x469F31..0x469F55), so clip 7 plays from
    // its start: the glide begins at its event 68, phase 1950.
    const steps = one.until('the glide has begun', () => friend.position.x !== x || friend.position.z !== z)
    expect(steps * STEP_SECONDS).toBeGreaterThan((DOOR_FRAMES * FRAME_SECONDS * DOOR_FROM) / PHASE_UNITS - SLACK)
    const rest = one.until('aboard', () => engine.indoors.inside(friend) !== null)
    expect((steps + rest) * STEP_SECONDS).toBeGreaterThan(DOOR_FRAMES * FRAME_SECONDS - SLACK)
    expect((steps + rest) * STEP_SECONDS).toBeLessThan(DOOR_FRAMES * FRAME_SECONDS + SLACK)
  })

  test('WHEN the carrier stops against him on a slope THEN it settles onto its ground while he climbs', { tag: '@nodata' }, () => {
    const one = scene({ name: 'CARRY', ground: (_, z) => -Math.max(0, z - 200) * 0.3 })
    const { engine, friend } = one
    const [hull] = engine.indoors.all()
    // At the wheel, the hull points along z: down the slope, and at him.
    seat(one)
    friend.position = { x: 0, y: 0.3 * 900, z: 1100 }
    engine.battle.setIntent(1, 0, true)
    one.until('touched', () => engine.indoors.occupants(MOUNT_ID) === 2, 200)
    engine.battle.setIntent(0, 0, false)
    one.until('settled', () => !hull.lean.settling, 50)
    expect(engine.indoors.inside(friend), 'he still climbs').toBeNull()
    // exe: 0x46A0ED, 0x406A3C..0x406A42 — his body is out of the physics from the
    // climb's first frame, so the settle's gather (0x49D679) meets no pig and
    // counts the ground (0x49E337).
    expect(hull.onGround).toBe(true)
  })

  test('WHEN the four seconds end while he climbs THEN the turn ends after the blast, and he is aboard', { tag: '@nodata' }, () => {
    const one = planted({ name: 'CARRY' })
    const { game, engine, acting, friend } = one
    touch(one)
    leave(one, 1)
    one.until('run out', () => game.timeLeft <= 0)
    // exe: 0x490105..0x49012D → 0x4901A4 — in mode 11 the run-out is put off.
    expect(engine.indoors.inside(friend), 'still climbing').toBeNull()
    expect(game.currentPig).toBe(acting)
    endsAfterTheBlast(one)
    expect(engine.indoors.inside(friend)).not.toBeNull()
  })

  test('R5 WHEN FIRE is pressed while he climbs THEN nothing happens', { tag: '@nodata' }, () => {
    const one = scene({ name: 'CARRY' })
    const { game, engine, acting } = one
    touch(one)
    acting.holding = SKILL.SKIP_TURN
    // exe: 0x491580..0x49158C — a press is read in mode 6 alone.
    one.fire()
    one.step(3)
    expect(engine.battle.view().walkAway, 'no turn skipped').toBeNull()
    expect(game.currentPig).toBe(acting)
  })
})

test.describe('R3 the way out', () => {
  test('WHEN the pig gets out of a vehicle onto dry ground in the four seconds THEN the game waits for the blast and the settle, and the turn ends', { tag: '@nodata' }, () => {
    const one = planted({ name: 'TANK' })
    const { game, engine, acting } = one
    seat(one)
    one.door()
    one.until('out', () => engine.indoors.inside(acting) === null)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    one.step(2)
    // exe: 0x47CA95..0x47CAA0 — out on dry ground the toggle raises
    // `[game+0x517]` whatever 0x47D800 answers, and mode 11 leaves for 13
    // (0x494641), whose pad does nothing (0x49518A).
    expect(game.timeLeft, 'time was left').toBeGreaterThan(1)
    expect(one.locked(), 'not given back').toBe(true)
    const stood = { ...acting.position }
    engine.battle.setIntent(1, 0, true)
    // exe: 0x49529B → 0x436DD0 — the wait holds while the charge lies; the
    // clock runs out inside it (0x4900FF..0x4901E1).
    one.until('run out', () => game.timeLeft <= 0)
    expect(one.charges(), 'the clock runs out first').toBe(0)
    expect(Math.hypot(acting.position.x - stood.x, acting.position.z - stood.z)).toBe(0)
    one.until('the charge has gone off', () => one.charges() > 0)
    expect(game.currentPig, 'the turn waited for the blast').toBe(acting)
    const steps = one.until('the turn has passed', () => game.currentPig !== acting)
    // exe: 0x4952BC — fifteen quiet frames with `[game+0x518]` up.
    expect(steps * STEP_SECONDS).toBeGreaterThanOrEqual(BEAT_QUIET_FRAMES * FRAME_SECONDS - SLACK)
  })

  test('WHEN he gets out with no charge laid THEN the pig comes back after one quiet frame', { tag: '@nodata' }, () => {
    const one = scene({ name: 'TANK' })
    const { game, engine, acting } = one
    seat(one)
    one.door()
    one.until('out', () => engine.indoors.inside(acting) === null)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    one.step(2)
    expect(one.locked(), 'the wait').toBe(true)
    // exe: 0x4952BC — one quiet frame with `[game+0x518]` down, then mode 6 on
    // the same pig (0x495316, 0x494729; objects/ai-vehicle-out.md).
    const steps = one.until('given back', () => !one.locked())
    expect(steps * STEP_SECONDS).toBeLessThanOrEqual(SLACK)
    expect(game.currentPig).toBe(acting)
  })

  test('WHEN he gets out onto a wall tile THEN he is hopped off it inside the wait', { tag: '@nodata' }, () => {
    const one = scene({ name: 'TANK', wallPast: 900 })
    const { engine, acting } = one
    seat(one)
    one.door()
    one.until('out', () => engine.indoors.inside(acting) === null)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    // exe: 0x47CA1E, 0x46D8A9 — the wedge count written past the throw, and the
    // pig's own update, which runs in mode 13 too, throws him on the next frame.
    one.until('thrown', () => engine.battle.view().loco.airborne !== null, 4)
    expect(one.locked(), 'nobody drives').toBe(true)
  })

  test('WHEN EJECT puts a passenger out on dry ground THEN the driver comes back after the one quiet frame too', { tag: '@nodata' }, () => {
    const one = scene({ name: 'CARRY' })
    const { engine, acting, friend, heard } = one
    seat(one)
    seat(one, friend)
    acting.holding = SKILL.EJECT_PIG
    one.until('may act', () => engine.battle.view().mayAct)
    one.fire()
    expect(engine.indoors.inside(friend), 'on the way out').toBeNull()
    // The clip's end is the shot of 60 (0x47361D).
    one.until('set down', () => heard.some((event) => event.kind === 'shot' && event.pig === friend.id))
    // exe: 0x47CAA0 — the toggle asks only about the water, not whose pig it is.
    expect(one.locked(), 'the wait').toBe(true)
    one.until('given back', () => !one.locked(), 2 * (FRAME_SECONDS / STEP_SECONDS))
  })

  test('WHEN he gets out into water THEN the pig comes straight back', { tag: '@nodata' }, () => {
    const one = planted({ name: 'TANK', waterPast: 700 })
    const { game, engine, acting } = one
    seat(one)
    one.door()
    one.until('out', () => engine.indoors.inside(acting) === null)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    one.step()
    // exe: 0x47CA79..0x47CA93 — on a water tile no 0x495420: mode 6 at once.
    expect(engine.query.isWater(acting.position.x, acting.position.z), 'in the water').toBe(true)
    expect(one.locked()).toBe(false)
    expect(game.timeLeft).toBeGreaterThan(0)
  })

  test('WHEN he gets out of a building more than 32 over its roof THEN he tumbles onto it and the turn ends after the blast', { tag: '@nodata' }, () => {
    const one = planted({ name: 'SHELTER' })
    const { game, engine, acting } = one
    seat(one)
    one.door()
    one.until('out', () => engine.indoors.inside(acting) === null)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    one.step(2)
    // exe: 0x47CB3E..0x47CB51 — 0x495420 when 0x47D800 moved a pig, and it moves him:
    // the roof is 352 up and the way out at least 384 (0x47975F), let go only there
    // (0x47CB2E..0x47CB34). One let go nearer the roof is unit/dropAndShove.spec.ts's.
    expect(one.locked()).toBe(true)
    expect(game.timeLeft).toBeGreaterThan(1)
    endsAfterTheBlast(one)
  })

  test('WHEN the pig is the computer\'s THEN the same: getting out ends its turn', { tag: '@nodata' }, () => {
    // exe: objects/ai-vehicle-out.md § Nothing asks whose pig it is.
    const one = scene({ name: 'TANK', computer: true })
    const { game, engine, acting } = one
    acting.holding = SKILL.TNT
    one.until('the charge lies', () => {
      if (engine.grenades.live() === 0 && engine.battle.view().mayAct && acting.holding === SKILL.TNT) one.fire()
      return engine.grenades.live() === 1
    })
    one.until('handed back', () => !engine.battle.situation().locked)
    seat(one)
    one.door()
    one.until('out', () => engine.indoors.inside(acting) === null)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    one.step(2)
    expect(game.timeLeft).toBeGreaterThan(0)
    expect(one.locked()).toBe(true)
    endsAfterTheBlast(one)
  })
})

test.describe('R4 the four seconds end in the middle of something', () => {
  test('WHEN they end during a climb in THEN the climb plays out and the turn ends after the blast', { tag: '@nodata' }, () => {
    const one = planted({ name: 'SHELTER' })
    const { game, engine, acting } = one
    one.door()
    one.step(10)
    leave(one, 0.5)
    one.until('run out', () => game.timeLeft <= 0)
    // exe: 0x490105..0x49012D → 0x4901A4..0x4901E3 — the clock held at its end
    // and `[game+0x517]` up; mode 11's exit then gives 13 (0x494641).
    expect(engine.battle.climbingIn(acting), 'the climb goes on').toBe(true)
    one.until('inside', () => engine.indoors.inside(acting) !== null)
    expect(one.charges()).toBe(0)
    endsAfterTheBlast(one)
  })

  test('WHEN they end during a climb out THEN the pig comes down and the turn ends after the blast', { tag: '@nodata' }, () => {
    const one = planted({ name: 'TANK' })
    const { game, engine, acting } = one
    seat(one)
    one.door()
    one.step(10)
    leave(one, 0.2)
    one.until('run out', () => game.timeLeft <= 0)
    const [x, z] = [acting.position.x, acting.position.z]
    expect(engine.anim.animating(acting), 'still on the way out').toBe(true)
    one.until('the clip has run', () => !engine.anim.animating(acting))
    one.step(2)
    // exe: 0x469C9B — 1024 off the hull's side, the glide not cut short.
    expect(Math.hypot(acting.position.x, acting.position.z)).toBeGreaterThan(1000)
    expect(Math.hypot(acting.position.x - x, acting.position.z - z)).toBeGreaterThan(0)
    expect(acting.position.y, 'on the ground').toBeCloseTo(0, 6)
    endsAfterTheBlast(one)
  })

  test('WHEN they end during a jump THEN the turn ends after the landing and the blast', { tag: '@nodata' }, () => {
    const one = planted({ name: 'SHELTER' })
    const { game, engine, acting } = one
    leave(one, 0.7)
    engine.battle.jump()
    one.until('off the ground', () => engine.battle.view().loco.airborne !== null)
    one.until('run out', () => game.timeLeft <= 0)
    expect(engine.battle.view().loco.airborne, 'in the air').not.toBeNull()
    // exe: 0x492BA2 — a jump is mode 11 too; the same run-out.
    one.until('down', () => engine.battle.view().loco.airborne === null)
    expect(game.currentPig).toBe(acting)
    expect(one.charges()).toBe(0)
    endsAfterTheBlast(one)
  })

  test('WHEN a turn with no charge runs out during a climb THEN the turn ends once the pig is in', { tag: '@nodata' }, () => {
    const one = scene({ name: 'SHELTER' })
    const { game, engine, acting } = one
    one.door()
    one.step(10)
    leave(one, 0.2)
    one.until('inside', () => engine.indoors.inside(acting) !== null)
    expect(game.currentPig).toBe(acting)
    one.until('the turn has passed', () => game.currentPig !== acting)
  })
})

test.describe('R5 FIRE and EJECT', () => {
  const nothing = (one: Scene): void => {
    const { engine, acting, game } = one
    const heard = one.heard.length
    // exe: 0x494882 — the charge is parked and neither a jetpack nor a guided
    // missile: the shot arm returns, whichever mode the game is in.
    one.fire()
    // Past a whole battle frame, so that the press is read.
    one.step(Math.ceil(FRAME_SECONDS / STEP_SECONDS))
    expect(engine.grenades.live(), 'the charge is left alone').toBe(1)
    const after = one.heard.slice(heard).map((event) => event.kind)
    expect(after).not.toContain('skillUsed')
    expect(after).not.toContain('blasted')
    expect(acting.holding).toBeNull()
    expect(game.currentPig).toBe(acting)
  }

  test('WHEN FIRE is pressed in a jump THEN nothing', { tag: '@nodata' }, () => {
    const one = planted({ name: 'SHELTER' })
    // Past the charge's arming, which would turn a press away by itself
    // (0x435BB3..0x435BC0).
    const row = lobOf(SKILL.TNT)
    if (row === null) throw new Error('TNT has no row')
    one.step(Math.ceil(fromExeFrames(row.arming) / STEP_SECONDS))
    one.engine.battle.jump()
    one.until('off the ground', () => one.engine.battle.view().loco.airborne !== null)
    nothing(one)
  })

  test('WHEN FIRE is pressed in a door, inside the vehicle, and in the wait after it THEN nothing', { tag: '@nodata' }, () => {
    const one = planted({ name: 'TANK' })
    const { engine, acting } = one
    one.door()
    one.step(5)
    nothing(one)
    one.until('inside', () => engine.indoors.inside(acting) !== null)
    nothing(one)
    one.door()
    one.step(5)
    nothing(one)
    one.until('out', () => !engine.anim.animating(acting))
    one.step(2)
    nothing(one)
  })

  test('WHEN the pig sits in a carrier with a passenger THEN its menu, EJECT in it, stays shut', { tag: '@nodata' }, () => {
    const one = planted({ name: 'CARRY' })
    const { engine, friend } = one
    seat(one)
    seat(one, friend)
    one.step()
    // exe: 0x492A36 — `[game+0x519]`, up since 0x494627, refuses the opening.
    expect(engine.battle.situation().menuShut).toBe(true)
  })
})
