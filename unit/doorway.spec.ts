// THE DOOR: what the clip carries a pig through, a building and a vehicle told
// apart. Pure, driven through the real door beat on a flat map.
//
// Every number here is off the arms in `objects/getting-inside.md`; the four arms
// are vehicle OUT 0x469BF6, vehicle IN 0x469F21, building OUT 0x46A0F6 and building
// IN 0x46A228.

import { test, expect } from '@playwright/test'

import { createAnim } from '../src/lib/game/anim'
import { askDoor, doorBeat } from '../src/lib/game/battle/doors'
import { turnGun } from '../src/lib/game/battle/gun'
import { carrierHeading } from '../src/lib/game/barrel'
import type { BattleCore } from '../src/lib/game/battle/core'
import type { BattleState } from '../src/lib/game/battle/state'
import { listen } from '../src/lib/game/battle/listeners'
import { clockHeld } from '../src/lib/game/battle/turnEnd'
import { ClockHold } from '../src/lib/game/clockHold'
import { createBus } from '../src/lib/game/events'
import type { BattleEvent } from '../src/lib/game/events'
import { EJECT_FRAMES } from '../src/lib/game/wedge'
import { INOUT_CLIP } from '../src/lib/game/buildings'
import {
  DOOR_FRAMES,
  DOOR_FROM,
  DOOR_STEPS,
  DOOR_TO,
  EXIT_EDGE,
  EXIT_LIMIT,
  VEHICLE_EXIT,
  advanceCarry,
  carryIn,
  carryOut,
  clearHeight,
  exitHeading,
  exitSpot,
  EXIT_WEDGE_FRAMES,
  heightOnLeaving,
  wedgeOnLeaving
} from '../src/lib/game/doorway'
import { Game } from '../src/lib/game/game'
import type { Pig } from '../src/lib/game/game'
import { createIndoors } from '../src/lib/game/indoors'
import type { Building } from '../src/lib/game/indoors'
import { ANIM, createLocomotion, updateLocomotion } from '../src/lib/game/locomotion'
import { PHASE_UNITS } from '../src/lib/game/melee'
import { mountCentre } from '../src/lib/game/mountCentre'
import { NO_OBSTACLES, ObstacleField } from '../src/lib/game/obstacles'
import { createOwnAim } from '../src/lib/game/ownAim'
import { SHAPE_BOX } from '../src/lib/formats/pog'
import type { MapObject } from '../src/lib/formats/pog'
import type { TerrainTile } from '../src/lib/formats/pmg'
import { terrain } from './fixture'
import { quietPress } from './quietPress'
import { quietWalk } from './quietWalk'

const FRAME = 1 / 25
/** BAY's AMLAUNCH, record 16, is stored at yaw 3008 of 4096
 * (`objects/vehicle-yaws.py`, the table in `objects/vehicle-yaws.md`). */
const BAY_AMLAUNCH_YAW = (3008 / 4096) * 2 * Math.PI

/** Clip 7's length at the remake's flat 25, which is what `core.clips` holds. */
const CLIP_SECONDS = 54 / 25

const record = (id: number, name: string, x: number, z: number, yaw: number): MapObject =>
  ({
    id,
    name,
    x,
    y: 176,
    z,
    yaw,
    shape: SHAPE_BOX,
    flags: 0,
    box: { x: 640, y: 352, z: 640 },
    contents: null
  }) as unknown as MapObject

interface Scene {
  core: BattleCore
  state: BattleState
  pig: Pig
  mount: Building
  heard: BattleEvent[]
}

/** A pig already inside one mount on flat ground, at the door beat's mercy. */
const inside = (
  name: string,
  yaw: number,
  x = 0,
  z = 0,
  tile: (x: number, z: number) => Partial<TerrainTile> = () => ({})
): Scene => {
  const objects = [record(1, name, x, z, yaw)]
  const query = terrain(() => 0, tile)
  const obstacles = new ObstacleField(objects)
  const game = new Game({
    players: [{ name: 'A', pigNames: ['one'] }],
    // Facing the mount, which the door scan wants of a pig outside its 256 square
    // (objects/door-scan.md, 0x46CB09); forward is (sin h, cos h).
    spawns: [{ x: x + 400, z, heading: -Math.PI / 2 }]
  })
  const pig = game.players[0].pigs[0]
  const indoors = createIndoors(objects, () => {}, () => 0)
  const clips = [] as unknown as BattleCore['clips']
  clips[INOUT_CLIP] = { frameCount: 54 } as BattleCore['clips'][number]
  const anim = createAnim(clips as never)
  const loco = createLocomotion(query, pig.position.x, pig.position.z, pig.heading)
  const state = {
    loco,
    climbing: null,
    leaving: null,
    carry: null,
    doorstep: null,
    doorRequested: false,
    doorInto: null,
    climbingInto: null,
    doorSkill: null,
    clockHold: ClockHold.Down
  } as unknown as BattleState
  const bus = createBus()
  const heard: BattleEvent[] = []
  bus.on((event) => heard.push(event))
  const core = {
    ...quietWalk(),
    ...quietPress(),
    game,
    query,
    scenery: { obstacles, remaining: () => [] },
    indoors,
    anim,
    state,
    clips,
    bus,
    emit: bus.emit,
    everyone: () => game.players.flatMap((player) => player.pigs),
    ownAim: createOwnAim()
  } as unknown as BattleCore
  // The battle's own ears: the turn clock's hold hears the door's shot
  // (lib/game/battle/listeners.ts).
  listen(core)
  expect(indoors.enter(pig, loco)).toBe(true)
  return { core, state, pig, mount: indoors.all()[0], heard }
}

/** Frames of the battle's own order: the door, then the carry, then the clock. */
const run = ({ core, state, pig }: Scene, seconds: number): void => {
  for (let t = 0; t < seconds; t += FRAME) {
    doorBeat(core, pig)
    if (state.carry && !advanceCarry(state.carry, state.loco, FRAME)) state.carry = null
    core.anim.update(FRAME)
  }
}

const pressDoor = (scene: Scene): void => {
  scene.state.doorRequested = true
  doorBeat(scene.core, scene.pig)
}

test.describe('the steps', () => {
  test('each is a seventeenth, and eighteen of them land', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x46A2DA — the window over the cursor step,
    // truncated, and the cursor step is the library's 75 plus 1 (0x440E6D).
    expect(DOOR_STEPS).toBe(17)
    // exe: objects/getting-inside.md, 0x46E157 and 0x46E166 — the window includes
    // both its ends, so one more frame lands than was divided for.
    expect(DOOR_FRAMES).toBe(18)
  })

  test('so the pig finishes a seventeenth past what it aimed at', { tag: '@nodata' }, () => {
    const from = { x: 0, y: 0, z: 0 }
    const one = carryOut(from, { x: 1700, y: -340, z: 0 }, CLIP_SECONDS)
    const footing = createLocomotion(terrain(() => 0), 0, 0, 0)
    advanceCarry(one, footing, CLIP_SECONDS)
    // exe: objects/getting-inside.md, 0x46A2DA and 0x46E148
    expect(footing.x).toBeCloseTo(1800, 3)
    expect(footing.y).toBeCloseTo(-360, 3)
  })
})

test.describe('going IN is one arm for both classes', () => {
  for (const name of ['SHELTER', 'TANK']) {
    test(`${name}: to its own position, after the crouch`, { tag: '@nodata' }, () => {
      const { mount } = inside(name, 0)
      const from = { x: 1700, y: 0, z: 0 }
      const one = carryIn(mount, from, CLIP_SECONDS, false)
      // exe: objects/getting-inside.md, 0x46A233 (building), 0x469F2C (vehicle) —
      // the window is clip 7's events 68 and 69, and the cursor starts at nothing.
      expect(one.hold).toBeCloseTo((CLIP_SECONDS * DOOR_FROM) / PHASE_UNITS, 9)
      expect(one.left).toBeCloseTo((CLIP_SECONDS * (DOOR_TO - DOOR_FROM)) / PHASE_UNITS, 9)
      // exe: objects/getting-inside.md, building 0x46A338, 0x46A392, 0x46A3EA;
      // vehicle 0x46A031, 0x46A08B, 0x46A0E3 — the object's own transform.
      const to = mountCentre(mount)
      expect(one.vx * one.left).toBeCloseTo(((to.x - from.x) * DOOR_FRAMES) / DOOR_STEPS, 6)
      expect(one.vy * one.left).toBeCloseTo(((to.y - from.y) * DOOR_FRAMES) / DOOR_STEPS, 6)
    })

    test(`${name}: a pig in the air has no crouch to do`, { tag: '@nodata' }, () => {
      const { mount } = inside(name, 0)
      // exe: objects/getting-inside.md, 0x46A24A (building), 0x469F43 (vehicle) —
      // the cursor goes straight to the first marker for a pig falling or flying.
      expect(carryIn(mount, { x: 900, y: -40, z: 0 }, CLIP_SECONDS, true).hold).toBe(0)
    })
  }

  test('…and the clip starts at that marker for one', { tag: '@nodata' }, () => {
    const scene = inside('SHELTER', 0, 0, 0)
    const { core, state, pig } = scene
    core.indoors.leave(pig)
    state.loco = createLocomotion(core.query, 420, 0, 0)
    pig.position = { x: 420, y: 0, z: 0 }
    state.loco.airborne = { vx: 0, vy: 0, vz: 0, bouncing: false, pushIn: null }
    pressDoor(scene)
    expect(state.carry?.hold).toBe(0)
    // exe: objects/getting-inside.md, 0x46A251 — the same phase, from the cursor.
    expect(core.anim.wornBy(pig).elapsed).toBeCloseTo((CLIP_SECONDS * DOOR_FROM) / PHASE_UNITS, 9)
  })
})

test.describe('coming OUT of a BUILDING', () => {
  // CAMP's shelter is stored at 270°, where the turn shows.
  const YAW = (3 * Math.PI) / 2

  test('moves at once, off the clip\'s first marker', { tag: '@nodata' }, () => {
    const scene = inside('SHELTER', YAW)
    pressDoor(scene)
    // exe: objects/getting-inside.md, 0x46A200 — the cursor is written with the
    // first marker's phase, so there is no crouch on the way out.
    expect(scene.state.carry?.hold).toBe(0)
    const worn = scene.core.anim.wornBy(scene.pig)
    expect(worn.index).toBe(INOUT_CLIP)
    expect(worn.elapsed).toBeCloseTo((CLIP_SECONDS * DOOR_FROM) / PHASE_UNITS, 9)
    expect(worn.left).toBeCloseTo((CLIP_SECONDS * (PHASE_UNITS - DOOR_FROM)) / PHASE_UNITS, 9)
    const before = scene.state.loco.y
    run(scene, FRAME * 2)
    expect(scene.state.loco.y, 'he was still crouching').toBeLessThan(before)
  })

  test('goes straight up, over the first clear step above the ground', { tag: '@nodata' }, () => {
    const scene = inside('SHELTER', YAW)
    pressDoor(scene)
    const { x, z } = mountCentre(scene.mount)
    // exe: objects/getting-inside.md, 0x46A150, 0x46A15E — the horizontal steps are
    // written as zero.
    expect(scene.state.carry?.vx).toBe(0)
    expect(scene.state.carry?.vz).toBe(0)
    run(scene, CLIP_SECONDS)
    expect(scene.state.loco.x).toBeCloseTo(x, 6)
    expect(scene.state.loco.z).toBeCloseTo(z, 6)
    // exe: objects/getting-inside.md, 0x46A1CF into 0x479690 (0x47975F) — up from
    // the ground 128 at a time, so a box 352 tall is cleared at 384. From the middle at 176 that is 208, and a seventeenth
    // past it.
    expect(scene.state.loco.y).toBeCloseTo(-176 - (208 * DOOR_FRAMES) / DOOR_STEPS, 3)
    // exe: objects/getting-inside.md, 0x47CB2E — the clip's end gives him back to
    // the physics, up there, and 0x47D800 finds him more than 32 over the roof
    // (0x47CB3E, 0x47D9E6 → 0x470C70, clip 0x26): he tumbles down to it, and the
    // settle beat is owed (0x47CB51).
    expect(scene.state.leaving).toBeNull()
    expect(scene.state.loco.airborne).not.toBeNull()
    expect(scene.core.anim.wornBy(scene.pig).index).toBe(ANIM.EJECTED)
    expect(scene.state.settleOwed).toBe(true)
  })

  test('…the height, a step at a time', { tag: '@nodata' }, () => {
    const roof = -352
    const way = { ...NO_OBSTACLES, blocks: (_x: number, _z: number, y: number) => y > roof }
    // exe: objects/getting-inside.md, 0x47975F — 128 at a time.
    expect(clearHeight(0, way, 0, 0)).toBe(-384)
    expect(clearHeight(0, NO_OBSTACLES, 0, 0), 'nothing in the way').toBe(0)
    expect(clearHeight(-352, way, 0, 0), 'flush with a roof is clear').toBe(-352)
  })

  test('faces the yaw its record stored, in the exe\'s own angle', { tag: '@nodata' }, () => {
    const { mount } = inside('SHELTER', YAW)
    // exe: objects/getting-inside.md, 0x46A123 on 0x43F3A3 — less a quarter in the
    // constructor, plus a quarter in the arm: the pig's angle is the record's yaw,
    // and at 270° it walks along cos, sin = (0, −1) (0x478CC6).
    const heading = exitHeading(mount)
    expect(Math.sin(heading)).toBeCloseTo(Math.cos(YAW), 9)
    expect(Math.cos(heading)).toBeCloseTo(Math.sin(YAW), 9)
  })

  test('…and the door sets it on the pig', { tag: '@nodata' }, () => {
    const scene = inside('SHELTER', YAW)
    pressDoor(scene)
    expect(scene.pig.heading).toBeCloseTo(exitHeading(scene.mount), 9)
    expect(scene.state.loco.heading).toBeCloseTo(exitHeading(scene.mount), 9)
  })

  test('is let go in the air, however near the ground', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x47CB13 — the building's toggle has no test
    // of the ground, where the vehicle's has (0x47C94D).
    expect(heightOnLeaving('building', 0, -8)).toBe(-8)
  })
})

test.describe('coming OUT of a VEHICLE', () => {
  test('moves at once, off the clip\'s first marker', { tag: '@nodata' }, () => {
    const scene = inside('TANK', 0)
    pressDoor(scene)
    // exe: objects/getting-inside.md, 0x469EFF — the same write as the building's.
    expect(scene.state.carry?.hold).toBe(0)
    expect(scene.core.anim.wornBy(scene.pig).elapsed).toBeCloseTo(
      (CLIP_SECONDS * DOOR_FROM) / PHASE_UNITS,
      9
    )
  })

  test('is put 1024 units off, along +x for a hull stored at yaw zero', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x469C9B and 0x469C8C through 0x44E620, on
    // 0x499C76 — at a stored yaw of zero the object's angle is −0x400, the arm's is
    // −0x400 less that, zero, and the polar helper is cosine into x, sine into z.
    expect(VEHICLE_EXIT).toBe(1024)
    const { mount } = inside('TANK', 0)
    const east = exitSpot(mount, mountCentre(mount))
    expect(east.x).toBeCloseTo(1024, 6)
    expect(east.z).toBeCloseTo(0, 6)
  })

  test('R2 WHEN a pig gets out of BAY\'s AMLAUNCH THEN it lands off the turned hull\'s side', { tag: '@nodata' }, () => {
    // exe: objects/vehicle-yaws.md § Every vehicle on the shipped maps — BAY's
    // AMLAUNCH, record 16, is stored at yaw 3008; its matrix yaw is −0x400 − 3008
    // (0x499C76), read back whole (`M' = M = 64`), so the arm's angle −0x400 − M is
    // 3008 itself (0x469C87) and 0x44E620 carries him (−100, −1019) off the hull's
    // centre (0x469C9B), all but straight along −z. The exe chops each step to a
    // whole unit (0x44E637, 0x44E649), which the remake does not: within one.
    const { mount } = inside('AMLAUNCH', BAY_AMLAUNCH_YAW)
    const from = mountCentre(mount)
    const spot = exitSpot(mount, from)
    expect(Math.abs(spot.x - from.x - -100)).toBeLessThan(1)
    expect(Math.abs(spot.z - from.z - -1019)).toBeLessThan(1)
    // exe: objects/getting-inside.md, 0x469C8C — square to the hull's own axis,
    // `(cos M, −sin M)` of its matrix yaw.
    const axis = mount.box.turn
    expect((spot.x - from.x) * Math.cos(axis) - (spot.z - from.z) * Math.sin(axis)).toBeCloseTo(0, 6)
  })

  test('…and the door carries him there', { tag: '@nodata' }, () => {
    const scene = inside('AMLAUNCH', BAY_AMLAUNCH_YAW)
    pressDoor(scene)
    run(scene, CLIP_SECONDS)
    // exe: objects/vehicle-yaws.md, the same (−100, −1019), and all three steps run
    // a seventeenth over (objects/getting-inside.md, 0x46A2DA).
    const over = DOOR_FRAMES / DOOR_STEPS
    expect(Math.abs(scene.state.loco.x - -100 * over)).toBeLessThan(over)
    expect(Math.abs(scene.state.loco.z - -1019 * over)).toBeLessThan(over)
  })

  test('…off the hull\'s side at every turn of it', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x469C8C — the object's own axis is at −angle
    // and the exit at −angle − 0x400, a quarter turn from it whatever the angle.
    const { mount } = inside('TANK', 0)
    const from = mountCentre(mount)
    for (const turn of [0, 0.7, 1.9, -2.4]) {
      mount.box.turn = turn
      const { x, z } = exitSpot(mount, from)
      const along = { x: Math.cos(turn), z: -Math.sin(turn) }
      expect(Math.hypot(x, z), `turn ${turn}`).toBeCloseTo(1024, 6)
      expect(x * along.x + z * along.z, `turn ${turn}`).toBeCloseTo(0, 6)
    }
  })

  test('a building never is', { tag: '@nodata' }, () => {
    const { mount } = inside('SHELTER', Math.PI / 2)
    const from = mountCentre(mount)
    expect(exitSpot(mount, from)).toEqual({ x: from.x, z: from.z })
  })

  test('…held inside the world\'s edge', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x469CF9 and 0x469D22 (x), 0x469D4F and
    // 0x469D79 (the far side), and the same pair on z at 0x469DAC.
    expect(EXIT_LIMIT).toBe(0x3000)
    expect(EXIT_EDGE).toBe(0x2ff6)
    const { mount } = inside('TANK', 0, 11900, 0)
    expect(exitSpot(mount, mountCentre(mount)).x).toBe(EXIT_EDGE)
    const west = inside('TANK', Math.PI, -11900, 0).mount
    expect(exitSpot(west, mountCentre(west)).x).toBe(-EXIT_EDGE)
    // A stored yaw of a quarter: the exit is along (cos F, sin F), +z (0x499C76).
    const north = inside('TANK', Math.PI / 2, 0, 11900).mount
    expect(exitSpot(north, mountCentre(north)).z).toBe(EXIT_EDGE)
  })

  test('goes there and down to the ground, and is stood on it', { tag: '@nodata' }, () => {
    const scene = inside('TANK', 0)
    pressDoor(scene)
    // exe: objects/getting-inside.md, 0x469EC3 — the height is asked at the exit
    // spot, which is open ground, not over the hull.
    expect(scene.state.carry?.vy).toBeGreaterThan(0)
    run(scene, CLIP_SECONDS)
    // …and all three steps run a seventeenth over.
    expect(scene.state.loco.x).toBeCloseTo((1024 * DOOR_FRAMES) / DOOR_STEPS, 3)
    expect(scene.state.loco.z).toBeCloseTo(0, 3)
    // exe: objects/getting-inside.md, 0x47C94D..0x47C9C1 — within 0x20 of the ground
    // (or under it, which the seventeenth makes of him) he is stood on it.
    expect(scene.state.leaving).toBeNull()
    expect(scene.state.loco.y).toBeCloseTo(0, 9)
    expect(scene.state.loco.airborne).toBeNull()
  })

  test('…the same test, off its numbers', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x47C94D — 0x20, 32.
    expect(heightOnLeaving('vehicle', 0, -31)).toBe(0)
    expect(heightOnLeaving('vehicle', 0, 30), 'under it').toBe(0)
    expect(heightOnLeaving('vehicle', 0, -33), 'on something higher').toBe(-33)
  })

  test('faces along +x out of a hull stored at yaw zero', { tag: '@nodata' }, () => {
    const { mount } = inside('TANK', 0)
    // exe: objects/getting-inside.md, 0x469C23 on 0x499C76 — the constructor's −0x400
    // and the arm's +0x400 cancel, and a pig's angle of zero walks along cos, sin =
    // (1, 0) (0x478CC6).
    const heading = exitHeading(mount)
    expect(Math.sin(heading)).toBeCloseTo(1, 9)
    expect(Math.cos(heading)).toBeCloseTo(0, 9)
  })

  test('R2 …and out of BAY\'s AMLAUNCH faces a quarter on from its angle, back across it', { tag: '@nodata' }, () => {
    const { mount } = inside('AMLAUNCH', BAY_AMLAUNCH_YAW)
    // exe: objects/vehicle-yaws.md § What the player sees, 0x469C23..0x469C34 — the
    // pig is turned to M + 0x400, which is −3008, and a pig's angle a walks along
    // (cos a, sin a) (0x478CC6): (cos F, −sin F), on BAY (−100, 1019) of 1024.
    const heading = exitHeading(mount)
    expect(Math.sin(heading) * 1024).toBeCloseTo(-100, 0)
    expect(Math.cos(heading) * 1024).toBeCloseTo(1019, 0)
  })
})

/** A whole-tile wall from x = 1024 east: the tank at the origin puts its pig on it. */
const WALL_EAST = (x: number): Partial<TerrainTile> =>
  x >= 1024 ? { type: 0x80, slip: 0 } : {}

test.describe('coming OUT of a VEHICLE onto a WALL tile', () => {
  test('is on the wedge clock already, at 26 frames', { tag: '@nodata' }, () => {
    const scene = inside('TANK', 0, 0, 0, WALL_EAST)
    pressDoor(scene)
    run(scene, CLIP_SECONDS)
    expect(scene.state.leaving).toBeNull()
    expect(scene.core.query.walkable(scene.state.loco.x, scene.state.loco.z), 'on the wall').toBe(false)
    // exe: objects/getting-inside.md, 0x47CA0E..0x47CA1E — IsBlocked at the spot, and
    // the wedge counter [pig+0x388] written 0x1A.
    expect(EXIT_WEDGE_FRAMES).toBe(26)
    expect(scene.state.loco.wedgedFrames).toBe(26)
    expect(scene.state.loco.airborne).toBeNull()
  })

  test('…and is thrown off it on the next frame', { tag: '@nodata' }, () => {
    const scene = inside('TANK', 0, 0, 0, WALL_EAST)
    pressDoor(scene)
    run(scene, CLIP_SECONDS)
    updateLocomotion(scene.state.loco, scene.core.query, { walk: 0, turn: 0, jump: false }, FRAME)
    // exe: objects/getting-inside.md, 0x46D799..0x46D901 — the next update counts him
    // still wedged (27), past 25 and not flying: Pig::EjectFromWall, the hop out.
    expect(scene.state.loco.airborne?.ejected).toBe(true)
    expect(scene.state.loco.airborne?.vy, 'up').toBeLessThan(0)
    // exe: movement/walls.md, 0x46FC92 — the eject puts the count back to 1.
    expect(scene.state.loco.wedgedFrames).toBe(1)
  })

  test('a pig that walked in waits the 25 frames', { tag: '@nodata' }, () => {
    // The contrast the 26 makes: off open ground, the clock starts at nothing.
    const scene = inside('TANK', 0)
    pressDoor(scene)
    run(scene, CLIP_SECONDS)
    expect(scene.state.loco.wedgedFrames).toBe(0)
    // exe: movement/walls.md, 0x46d8a9 — past 25 (`cmp eax,19h`).
    expect(EJECT_FRAMES).toBe(25)
  })

  test('…only for a pig the toggle stood on the ground, and never out of a building', { tag: '@nodata' }, () => {
    // exe: objects/getting-inside.md, 0x47C95A — the IsBlocked test sits inside the
    // branch that stands him on the ground; the building's toggle (0x47CB13) has neither.
    expect(wedgeOnLeaving('vehicle', 0, -31, true)).toBe(26)
    expect(wedgeOnLeaving('vehicle', 0, 30, true), 'under it').toBe(26)
    expect(wedgeOnLeaving('vehicle', 0, -33, true), 'on something higher').toBe(0)
    expect(wedgeOnLeaving('vehicle', 0, -31, false), 'open ground').toBe(0)
    expect(wedgeOnLeaving('building', 0, 0, true), 'a building').toBe(0)
  })
})

test.describe('the clip', () => {
  test('a committed clip can start part of the way in', { tag: '@nodata' }, () => {
    const clips = [{ frameCount: 54 }] as never
    const anim = createAnim(clips)
    const pig = {} as Pig
    anim.playOnce(pig, 0)
    expect(anim.wornBy(pig).elapsed).toBe(0)
    expect(anim.wornBy(pig).left).toBeCloseTo(CLIP_SECONDS, 9)
    anim.playOnce(pig, 0, PHASE_UNITS / 2)
    expect(anim.wornBy(pig).elapsed).toBeCloseTo(CLIP_SECONDS / 2, 9)
    expect(anim.wornBy(pig).left).toBeCloseTo(CLIP_SECONDS / 2, 9)
  })
})

test.describe('sitting INSIDE', () => {
  /**
   * The (x, z) a pig at exe angle `a` walks along, `(cos a, sin a)` (0x478CC6),
   * against the one a remake heading walks along, `(sin h, cos h)`.
   */
  const expectFacing = (heading: number, a: number, what: string): void => {
    expect(Math.sin(heading), what).toBeCloseTo(Math.cos(a), 9)
    expect(Math.cos(heading), what).toBeCloseTo(Math.sin(a), 9)
  }
  // Not a quarter, so the clip's angle and the seat's are told apart.
  const YAW = 1

  test('a pig that goes into a building faces its matrix yaw negated', { tag: '@nodata' }, () => {
    const { pig } = inside('SHELTER', YAW)
    // exe: objects/getting-inside.md § The angle a pig sits at — the building's
    // update seats each pig inside at its matrix yaw negated, every frame
    // (0x4400B0 from 0x43FE43, the angle at 0x4401AB), and the matrix yaw is the
    // record's less a quarter (0x43F3A3).
    const matrix = YAW - Math.PI / 2
    expectFacing(pig.heading, -matrix, 'the seat')
    // exe: 0x47CB98 — the clip's end gave it the matrix yaw itself, which the
    // building's next update overwrites; it is never what the pig is left at.
    expect(Math.cos(pig.heading) - Math.sin(matrix), 'not the clip\'s angle').not.toBeCloseTo(0, 3)
  })

  test('…which is the way its round leaves', { tag: '@nodata' }, () => {
    const { pig, mount } = inside('PILLBOX', YAW)
    // exe: objects/barrels.md § The round, 0x47A156 — a building's round leaves
    // along the same negated yaw of its matrix.
    expect(Math.cos(pig.heading - carrierHeading(mount.box))).toBeCloseTo(1, 9)
  })

  test('a pig that goes into a vehicle faces the hull the same way', { tag: '@nodata' }, () => {
    const { pig } = inside('TANK', 0)
    // exe: objects/getting-inside.md § The angle a pig sits at — the vehicle's
    // update seats each pig inside at the bearing of its matrix's first row,
    // negated (0x49A490 from 0x49DF50, the angle at 0x49A659), and a hull stored
    // at yaw zero has a matrix yaw of −0x400 (0x499C76).
    expectFacing(pig.heading, Math.PI / 2, 'the seat')
  })

  test('a pig in a BIG_GUN comes round when the gun is turned', { tag: '@nodata' }, () => {
    const scene = inside('BIG_GUN', YAW)
    const { core, pig, mount } = scene
    const before = mount.box.turn
    // Nothing else on the map, so the sweep round the turned box meets nobody
    // (lib/game/gunSweep.ts).
    const turning = {
      ...core,
      game: { currentPig: pig },
      scenery: { ...core.scenery, remaining: () => [] },
      tumbles: { aloft: () => false, fling: () => {} },
      corpses: { playingOut: () => false },
      emit: () => {},
      training: false,
      intent: { turn: 1 },
      ownAim: createOwnAim()
    } as unknown as BattleCore
    for (let frame = 0; frame < 25; frame++) turnGun(turning, mount, turning.intent.turn, FRAME)
    // exe: objects/buildings.md, 0x4402B0 — the key turns the building's own matrix.
    expect(Math.abs(mount.box.turn - before), 'the gun turned').toBeGreaterThan(0.05)
    // exe: objects/getting-inside.md, 0x4401AB — and its update seats the pig at the
    // new yaw negated, every frame, so the pig never stays at the angle it went in at.
    expectFacing(pig.heading, -mount.box.turn, 'seated at the turned gun')
  })

  test('every pig in a carrier is seated when it moves, not just the driver', { tag: '@nodata' }, () => {
    const objects = [record(1, 'CARRY', 0, 0, 0)]
    const query = terrain(() => 0)
    const game = new Game({
      players: [{ name: 'A', pigNames: ['one', 'two'] }],
      spawns: [
        { x: 400, z: 0, heading: 0 },
        { x: -400, z: 0, heading: 2 }
      ]
    })
    const pigs = game.players[0].pigs
    const indoors = createIndoors(objects, () => {}, () => 0)
    const carrier = indoors.all()[0]
    for (const pig of pigs) {
      indoors.goIn(pig, carrier, createLocomotion(query, pig.position.x, pig.position.z, pig.heading))
    }
    indoors.driveTo(carrier, { ...carrier.box, x: 300, z: 200, turn: 0.7 }, pigs)
    // exe: objects/getting-inside.md § The angle a pig sits at — 0x49A490 walks the
    // vehicle's whole occupant list (0x49A583) and seats every pig in it
    // (0x49A59B), the driver or not.
    for (const pig of pigs) {
      expectFacing(pig.heading, -0.7, `pig ${pig.id}`)
      expect(pig.position.x).toBe(300)
      expect(pig.position.z).toBe(200)
    }
  })
})

test("#438: the computer's 60 from a full building goes into the vehicle its scan named, and the building keeps it", { tag: '@nodata' }, () => {
  const objects = [record(1, 'TENT_S', 0, 0, 0), record(2, 'TANK', 200, 0, 0)]
  const query = terrain(() => 0)
  const game = new Game({ players: [{ name: 'A', pigNames: ['one'] }], spawns: [{ x: 0, z: 0, heading: 0 }] })
  const pig = game.players[0].pigs[0]
  const indoors = createIndoors(objects, () => {}, () => 0)
  const [tent, tank] = indoors.all()
  const clips = [] as unknown as BattleCore['clips']
  clips[INOUT_CLIP] = { frameCount: 54 } as BattleCore['clips'][number]
  const loco = createLocomotion(query, 0, 0, 0)
  indoors.seat(pig, tent, loco)
  const state = {
    loco,
    climbing: null,
    leaving: null,
    carry: null,
    doorstep: null,
    doorRequested: false,
    doorInto: null,
    climbingInto: null,
    doorSkill: null,
    clockHold: ClockHold.Down
  } as unknown as BattleState
  const core = {
    query,
    scenery: { obstacles: new ObstacleField(objects) },
    indoors,
    anim: createAnim(clips as never),
    state,
    clips,
    emit: () => {},
    everyone: () => [pig],
    ownAim: createOwnAim()
  } as unknown as BattleCore
  // exe: objects/building-to-vehicle.md § The scan does not run again while the
  // pig sits — the TENT_S is full with the pig in it, so the vehicle is named.
  expect(indoors.doorScan(pig).vehicle).toBe(tank.id)
  // exe: § The request reaches the vehicle's IN arm — 60 in state 4 is the
  // vehicle IN arm 0x469F21, which tests no state; the clip carries the pig.
  askDoor(core, pig, 60)
  for (let t = 0; t < CLIP_SECONDS + 4 * FRAME; t += FRAME) {
    doorBeat(core, pig)
    if (state.carry && !advanceCarry(state.carry, state.loco, FRAME)) state.carry = null
    core.anim.update(FRAME)
  }
  expect(indoors.inside(pig)?.id).toBe(tank.id)
  // exe: § What the IN arm does with a pig that is in a building — no remover.
  expect(indoors.occupants(tent.id)).toBe(1)
  expect(indoors.occupants(tank.id)).toBe(1)
})

test.describe('the clip ends in a shot that lets the turn clock go', () => {
  // `turns/clock-hold.md` § The door button: the door button puts 60 or 61 in
  // hand (0x492F6C..0x492F84) and never passes the press, so it raises no hold
  // of its own; at the clip's end the pig update calls `Pig::Shoot` with it
  // (0x473638 → 0x47361D), and both records have +0x18 = 0 and +0x1D = 0, so
  // Shoot's head writes the hold 0 (0x479FAF) — before the toggle.
  const shots = (heard: BattleEvent[]): number[] =>
    heard.flatMap((event) => (event.kind === 'shot' ? [event.skill] : []))

  test('WHEN a door climb ends while the script\'s crate falls THEN the clock runs from the climb\'s end', { tag: '@nodata' }, () => {
    const scene = inside('SHELTER', (3 * Math.PI) / 2)
    const { core, state, heard } = scene
    // A pig of the squad reached its drop point: the arm raises the hold
    // (0x4A7A5F, 0x4A7CB1) and its crate is still coming down.
    core.emit({ kind: 'crateHeldClock', id: 99 })
    expect(clockHeld(core)).toBe(true)
    pressDoor(scene)
    // Through the leap the clock stays held: nothing on the door's way writes
    // the hold until the clip's end. The way out starts at the first marker
    // (0x46A200), so what is left of the clip is the leap.
    run(scene, core.anim.wornBy(scene.pig).left - 2 * FRAME)
    expect(state.leaving, 'still leaping').not.toBeNull()
    expect(shots(heard)).toEqual([])
    expect(clockHeld(core)).toBe(true)
    run(scene, 4 * FRAME)
    expect(state.leaving, 'out').toBeNull()
    // exe: 0x47361D, 0x479FAF — out of a building is 61 (state 4, 0x492F0C),
    // and the shot lets the hold go before the crate's own slots would
    // (0x466421, 0x46651C).
    expect(shots(heard)).toEqual([61])
    expect(state.clockHold).toBe(ClockHold.Down)
    expect(clockHeld(core)).toBe(false)
  })

  test('going into a vehicle shoots 60 at the clip\'s end', { tag: '@nodata' }, () => {
    const scene = inside('TANK', 0, 0, 0)
    const { core, state, pig, heard } = scene
    core.indoors.leave(pig)
    state.loco = createLocomotion(core.query, 420, 0, 0)
    pig.position = { x: 420, y: 0, z: 0 }
    core.emit({ kind: 'crateHeldClock', id: 99 })
    pressDoor(scene)
    expect(state.climbing, 'climbing in').toBe(pig)
    run(scene, CLIP_SECONDS + 4 * FRAME)
    expect(core.indoors.inside(pig)?.mount).toBe('vehicle')
    // exe: 0x492F6C..0x492F84 — a vehicle candidate puts 60 in hand; 0x479FAF.
    expect(shots(heard)).toEqual([60])
    expect(state.clockHold).toBe(ClockHold.Down)
  })
})
