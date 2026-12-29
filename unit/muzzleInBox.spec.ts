// PHASE 002 (domain) — #1583: a gun fired at a pig that touches the shooter. Pure.
//
// Read in `weapons/fire/muzzle-in-box.md` (the disasm repo): a round is born at bone 5
// and its weapon row's x and y, never its z (0x47A0BF, 0x47A0DC); nothing asks about that
// spot (0x479F60..0x47D080, 0x431F00..0x43854C); its first test is its first frame's
// sweep, from there (0x41678C..0x4167D7, 0x41688B). So a round born in a box and out of it
// a frame later meets nothing. The birth spots and what each shot comes to are the note's
// own script's, `weapons/fire/muzzle-in-box.py`: the arm posed from the game's clips, the
// round flown through the exe's sweep 0x406AD0.

import { expect, test } from '@playwright/test'

import { TILE_WATER } from '../src/lib/formats/pmg'
import { FRAME_SECONDS } from '../src/lib/game/ballistics'
import { NO_BODY } from '../src/lib/game/body'
import type { Bodies } from '../src/lib/game/bodyTouch'
import { createBullets } from '../src/lib/game/bullets'
import type { BattleEvent } from '../src/lib/game/events'
import type { Pig } from '../src/lib/game/game'
import { createGuided } from '../src/lib/game/guided'
import { createHoming } from '../src/lib/game/homing'
import { NO_OBSTACLES } from '../src/lib/game/obstacles'
import type { Obstruction } from '../src/lib/game/obstacles'
import type { Point, Pose } from '../src/lib/game/pose'
import { SKILL } from '../src/lib/game/skills'
import type { TerrainQuery } from '../src/lib/game/terrain'
import { terrain } from './fixture'
import { heldRig } from './launchHoldFixture'
import { NO_CRATES, block, cratesOf, crateIn, fieldOf } from './roundWorld'

const PISTOL = 6
const FLAME_THROWER = 14
const ROCKET = 15
const HOMING = 34

/** The battle's own step and the exe's frame: what is met is the same by either. */
const STEPS = [1 / 60, FRAME_SECONDS]

const AIMS = [512, 256, 0, -256, -512, -1023] as const

/** Forward, up and to the side of the shooter's middle, by aim (the note's first table). */
type Spot = readonly [number, number, number]
const HANDS: { skills: readonly number[]; spots: readonly Spot[] }[] = [
  { skills: [PISTOL], spots: [[103, 100, -18], [135, 70, -19], [154, 30, -19], [157, -14, -19], [142, -55, -19], [80, -106, -19]] },
  { skills: [7, 8, 17, 18], spots: [[17, 45, 41], [35, 42, 41], [58, 39, 41], [67, 26, 41], [77, 10, 41], [95, -33, 40]] },
  { skills: [9], spots: [[-3, -4, 49], [1, -5, 48], [7, -10, 48], [35, -20, 48], [62, -34, 48], [102, -67, 47]] },
  { skills: [10], spots: [[4, -11, 60], [5, -15, 59], [7, -20, 59], [31, -29, 59], [55, -41, 59], [92, -68, 58]] },
  { skills: [11], spots: [[21, 41, 25], [38, 37, 25], [58, 33, 25], [64, 21, 25], [73, 5, 25], [89, -33, 24]] },
  { skills: [12, 13], spots: [[22, 39, 41], [38, 35, 41], [58, 31, 41], [64, 19, 41], [72, 4, 41], [87, -33, 40]] },
  { skills: [FLAME_THROWER], spots: [[-9, 2, 60], [-2, 3, 59], [7, -1, 59], [39, -12, 59], [68, -28, 59], [111, -67, 58]] },
  { skills: [ROCKET, HOMING], spots: [[-45, 99, 54], [2, 106, 58], [44, 101, 61], [83, 69, 63], [108, 32, 65], [122, -77, 68]] }
]

const spotOf = (skill: number, aim: number): Spot => {
  const spot = HANDS.find(({ skills }) => skills.includes(skill))?.spots[(AIMS as readonly number[]).indexOf(aim)]
  if (spot === undefined) throw new Error(`no hand for skill ${skill} at ${aim}`)
  return spot
}

const pigAt = (x: number, z: number, id: number): Pig =>
  ({
    id,
    name: 'GRUNT',
    index: 0,
    health: 900,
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

/** Where the barrel's end is off the birth spot here: far off it, so that a round born
 * there would be seen at once. */
const BARREL = 5000

/** A hand that holds the gun where the exe's does: the row without its z is asked of the
 * birth spot, the row whole of the barrel's end. */
const handOf = (skill: number, aim: number): Pose => ({
  boneToWorld: (pig, _bone, offset) => {
    const [forward, up, side] = spotOf(skill, aim)
    const along = { x: Math.sin(pig.heading), z: Math.cos(pig.heading) }
    return {
      x: pig.position.x + along.x * forward - along.z * side,
      y: pig.position.y - 160 - up - (offset.z === 0 ? 0 : BARREL),
      z: pig.position.z + along.z * forward + along.x * side
    }
  }
})

interface Range {
  skill: number
  aim?: number
  /** The other pig's middle on the ground. Touching and square on by default, down +x as
   * the script has it. */
  at?: { x: number; z: number }
  heading?: number
  charge?: number
  step?: number
  obstacles?: Obstruction
  crates?: ReturnType<typeof cratesOf>['contact']
  pose?: Pose
  query?: TerrainQuery
}

/** Everything a shot at a pig says, flown to its end or for a second and a half. */
function shoot({ skill, aim = 0, at = { x: 160, z: 0 }, heading = Math.PI / 2, charge = 4096, step = FRAME_SECONDS, ...put }: Range): BattleEvent[] {
  const heard: BattleEvent[] = []
  const shooter = pigAt(0, 0, 1)
  shooter.holding = skill
  shooter.heading = heading
  const held = heldRig()
  const world = {
    pigs: () => [shooter, pigAt(at.x, at.z, 2)],
    targets: [],
    present: () => true,
    training: false,
    query: put.query ?? terrain(() => 0),
    obstacles: put.obstacles ?? NO_OBSTACLES,
    mines: { tread: () => false },
    holds: held.holds,
    pose: put.pose ?? handOf(skill, aim),
    random: () => 0.5
  }
  const say = (event: BattleEvent): void => void heard.push(event)
  if (skill === HOMING) {
    const homing = createHoming({ ...world, crates: NO_CRATES as Bodies['crates'], shells: () => [] }, say)
    expect(homing.fire(shooter, aim, charge, { x: 9000, y: -4000, z: 9000 })).toBe(true)
    // Its first frame alone: past the pig, it goes on to its target.
    for (let gone = 0; gone < FRAME_SECONDS - 1e-9; gone += step) held.step(() => homing.update(step), step)
    return heard
  }
  const bullets = createBullets({ ...world, crates: put.crates }, say)
  expect(bullets.fire(shooter, aim)).toBe(true)
  for (let gone = 0; gone < 1.5 && bullets.busy(); gone += step) held.step(() => bullets.update(step), step)
  return heard
}

/** Whether the pig was met: by a gun's round, or by the missile over the ground. */
const met = (heard: BattleEvent[]): boolean =>
  heard.some(
    (event) =>
      (event.kind === 'shotLanded' && (event.hit === 'flesh' || event.body === 'flesh')) ||
      (event.kind === 'blasted' && event.effect === 0x49 && event.at.y < -1)
  )

// exe: weapons/fire/muzzle-in-box.md § Hit or miss, gun by gun; at −1023 its script.
const TOUCHING: { skills: readonly number[]; charge?: number; hits: readonly boolean[] }[] = [
  { skills: [PISTOL], hits: [false, false, false, false, false, false] },
  { skills: [7, 8, 9, 10, 11, 12, 13, 17, 18], hits: [true, true, true, true, true, false] },
  { skills: [FLAME_THROWER], hits: [true, true, true, true, true, true] },
  { skills: [ROCKET], hits: [false, true, true, false, false, false] },
  { skills: [HOMING], charge: 0x400, hits: [true, true, true, true, true, false] },
  { skills: [HOMING], charge: 0x800, hits: [false, true, true, true, true, false] },
  { skills: [HOMING], charge: 0xfff, hits: [false, true, true, false, false, false] }
]

for (const { skills, charge, hits } of TOUCHING) {
  for (const skill of skills) {
    const with_ = charge === undefined ? '' : ` at 0x${charge.toString(16)}`
    test(`#1583 R1 WHEN ${skill}${with_} is fired at a pig that touches the shooter THEN it hits or misses by its aim`, { tag: '@nodata' }, () => {
      for (const step of STEPS) {
        const got = AIMS.map((aim) => met(shoot({ skill, aim, charge, step })))
        expect(got, `steps of ${step}, aimed ${AIMS.join(', ')}`).toEqual(hits)
      }
    })
  }
}

test('#1583 R1 WHEN the homing missile is let go at 45° up at a touching pig THEN it clips the head up to a charge of about 0x610', { tag: '@nodata' }, () => {
  // exe: weapons/fire/muzzle-in-box.md § What the player sees, its script at each charge:
  // where the first frame ends the missile is in the pose it was born in (0x432371). The
  // spot is the script's own, cut to whole units (0x44106E).
  const pose: Pose = { boneToWorld: () => ({ x: -45, y: -258, z: 54 }) }
  for (const [charge, hit] of [[0x200, true], [0x400, true], [0x500, true], [0x600, true], [0x610, true], [0x620, false], [0x800, false]] as const) {
    for (const step of STEPS) expect(met(shoot({ skill: HOMING, aim: 512, charge, step, pose })), `0x${charge.toString(16)}`).toBe(hit)
  }
})

/** Shots at a touching pig that go into it and into the ground in one step: the birth spot
 * in the world, x, up over the ground and z, and the heading in 4096ths from +x, both the
 * note's script's, as is the hit. */
const PIG_AND_GROUND: { skill: number; aim: number; yaw: number; born: Spot; at: { x: number; z: number } }[] = [
  { skill: PISTOL, aim: -1008, yaw: 0, born: [79, 54, -19], at: { x: 160, z: 0 } },
  { skill: 7, aim: -672, yaw: 512, born: [30, 157, 88], at: { x: 160, z: 160 } },
  { skill: 9, aim: -560, yaw: 512, born: [12, 123, 79], at: { x: 160, z: 160 } },
  { skill: 10, aim: -784, yaw: 200, born: [54, 105, 78], at: { x: 160, z: 50.6878 } },
  { skill: 10, aim: -896, yaw: 200, born: [63, 97, 81], at: { x: 160, z: 50.6878 } },
  { skill: 11, aim: -784, yaw: 512, born: [40, 147, 75], at: { x: 160, z: 160 } },
  { skill: 12, aim: -672, yaw: 512, born: [25, 153, 83], at: { x: 160, z: 160 } }
]

for (const { skill, aim, yaw, born, at } of PIG_AND_GROUND) {
  test(`#1583 R1 WHEN ${skill} is aimed ${aim} at a touching pig ${yaw} round THEN the pig is hit`, { tag: '@nodata' }, () => {
    // exe: weapons/fire/body-and-ground.md — the ground answers first and the pig is hit
    // all the same (0x4A8B8B, 0x478052); unit/bodyAndGround.spec.ts has the ground's part.
    const pose: Pose = { boneToWorld: () => ({ x: born[0], y: -born[1], z: born[2] }) }
    const heading = Math.PI / 2 - (yaw * Math.PI) / 2048
    for (const step of STEPS) expect(met(shoot({ skill, aim, at, heading, step, pose })), `steps of ${step}`).toBe(true)
  })
}

test('#1583 WHEN a wall, a floor, the ground or water is on the way THEN a round ends there, short of the pig behind it', { tag: '@nodata' }, () => {
  // exe: 0x4072B1, 0x4076C5 — the pig is asked first only for what the round has reached.
  const at = { x: 700, z: 0 }
  const clear = { skill: 7, at }
  const wall = fieldOf(block(1, { x: [450, 480], y: [-600, 0], z: [-300, 300] }))
  const floor = fieldOf(block(1, { x: [200, 900], y: [-420, -400], z: [-300, 300] }))
  const over: Pose = { boneToWorld: () => ({ x: 400, y: -600, z: 0 }) }
  for (const step of STEPS) {
    expect(met(shoot({ ...clear, step })), 'nothing on the way').toBe(true)
    expect(met(shoot({ ...clear, step, obstacles: wall })), 'a wall').toBe(false)
    // Down at 45° from 600 up, it comes to the pig's top at 280 on, past its near face.
    expect(met(shoot({ ...clear, aim: -512, step, pose: over })), 'no floor').toBe(true)
    expect(met(shoot({ ...clear, aim: -512, step, pose: over, obstacles: floor })), 'a floor').toBe(false)
    expect(met(shoot({ ...clear, aim: -512, step })), 'the ground').toBe(false)
    const pond = shoot({ ...clear, aim: -512, step, query: terrain(() => 0, () => ({ type: TILE_WATER | 4 })) })
    expect(pond.flatMap((event) => (event.kind === 'shotLanded' ? [event.hit] : [])), 'water').toEqual(['water'])
  }
})

test('#1583 R1 WHEN the pig stands off THEN the pistol hits it from 74 on, aimed level', { tag: '@nodata' }, () => {
  // exe: weapons/fire/muzzle-in-box.md § Hit or miss — missed at every gap up to 72, met
  // at 80 and from there on; by the spot, 154 forward, the line is at 74.
  for (const [gap, hit] of [[0, false], [40, false], [72, false], [75, true], [80, true], [400, true]] as const) {
    for (const step of STEPS) {
      expect(met(shoot({ skill: PISTOL, at: { x: 160 + gap, z: 0 }, step })), `${gap} between the boxes`).toBe(hit)
    }
  }
})

test('#1583 R1 WHEN the pig touches on any side THEN the pistol misses it and the others hit', { tag: '@nodata' }, () => {
  // exe: the note § Any side — 32 places round the shooter, the pig faced, aimed level.
  for (let place = 0; place < 32; place++) {
    const heading = (place * Math.PI) / 16
    const [x, z] = [Math.sin(heading), Math.cos(heading)]
    const apart = 160 / Math.max(Math.abs(x), Math.abs(z))
    const at = { x: x * apart, z: z * apart }
    expect(met(shoot({ skill: PISTOL, at, heading })), `6 at place ${place}`).toBe(false)
    for (const skill of [7, 9, 10, 11, 12, FLAME_THROWER, ROCKET]) {
      expect(met(shoot({ skill, at, heading })), `${skill} at place ${place}`).toBe(true)
    }
  }
})

test('#1583 R1 a pistol\'s miss says nothing of the pig, and its flash stands at the barrel\'s end', { tag: '@nodata' }, () => {
  const heard = shoot({ skill: PISTOL })
  expect(heard.filter(({ kind }) => kind === 'damaged' || kind === 'hit')).toEqual([])
  // exe: 0x47A128 — the effect's point takes the row whole.
  expect(heard.filter(({ kind }) => kind === 'flashed')).toMatchObject([{ muzzle: { at: { y: -160 - 30 - BARREL } } }])
})

test('#1583 the round, the guided missile and the homing one ask the hand for the row without its z', { tag: '@nodata' }, () => {
  // exe: 0x47A0BF, 0x47A0DC — (x, y, 0), and 0x47A128 — the row whole; rows 0x4D0EE0,
  // 0xE for 6 and 1 for 16 and 34 (weapons/shoot.md § The head).
  const asked: Point[] = []
  const pose: Pose = {
    boneToWorld: (_pig, _bone, offset) => {
      asked.push(offset)
      return { x: 0, y: -1000, z: 0 }
    }
  }
  shoot({ skill: PISTOL, pose })
  expect(asked).toEqual([{ x: 44, y: 32, z: 0 }, { x: 44, y: 32, z: 230 }])

  asked.length = 0
  shoot({ skill: HOMING, pose })
  const missile = [{ x: 146, y: -28, z: 0 }, { x: 146, y: -28, z: 256 }]
  expect(asked).toEqual(missile)

  asked.length = 0
  const heard: BattleEvent[] = []
  const guided = createGuided(
    {
      pigs: () => [],
      targets: [],
      present: () => true,
      training: false,
      query: terrain(() => 0),
      obstacles: NO_OBSTACLES,
      crates: NO_CRATES,
      mines: { tread: () => false },
      random: () => 0,
      pose: {
        boneToWorld: (_pig, _bone, offset) => {
          asked.push(offset)
          return { x: offset.x, y: offset.y - 1000, z: offset.z }
        }
      },
      shells: () => []
    },
    (event) => heard.push(event)
  )
  const shooter = pigAt(0, 0, 1)
  shooter.holding = SKILL.GUIDED_MISSILE
  expect(guided.launch(shooter, 512)).toBe(true)
  expect(asked).toEqual(missile)
  expect(guided.state().missile).toMatchObject({ x: 146, y: -1028, z: 0 })
  expect(heard.filter(({ kind }) => kind === 'flashed')).toMatchObject([{ muzzle: { at: { x: 146, y: -1028, z: 256 } } }])
})

test('#1583 WHEN a round is born in a wall or a crate THEN it is met only if its first frame ends in it', { tag: '@nodata' }, () => {
  // exe: movement/sweep-point-mover.md — inside at both ends met, out at the end not; the
  // pistol's 299 a frame from 154 ends at 453.
  for (const [far, hit] of [[440, false], [470, true]] as const) {
    const body = { x: [100, far], y: [-600, 0], z: [-300, 300] } as const
    /** What stops it at the wall, short of the ground it comes down on past its life. */
    const stopped = (heard: BattleEvent[]): boolean => heard.some((event) => event.kind === 'shotLanded' && event.at.x < 500)
    for (const step of STEPS) {
      const clear = { skill: PISTOL, at: { x: 0, z: 5000 }, step }
      const wall = shoot({ ...clear, obstacles: fieldOf(block(1, body)) })
      expect(stopped(wall), `a wall to ${far}`).toBe(hit)
      const { contact, told } = cratesOf([crateIn(7, body)])
      shoot({ ...clear, crates: contact })
      expect(told, `a crate to ${far}`).toEqual(hit ? [7] : [])
    }
  }
})
