// THE MACHINES THAT TURN: a windmill's sails, a pump's arm and a radar dish go
// round where they stand, every frame of the battle, and their boxes with them.
//
// `[exe]` `movement/turned-bodies.md` § A placed prop. They are ordinary breakables,
// asleep like the rest (lib/game/wokenPieces.ts), whose own update 0x48DC10 writes
// the body's 3×3 anew each frame. The draw and every collision test read that one
// 3×3, so what is seen turning is what a shot, a blast and a pig meet. Three ways:
//
// - a SAIL goes round and round about its own x, the level axle it is hung on
//   (0x48E409..0x48E50A);
// - a pump's ARM rocks about the same axis: faster each frame up to a limit, and at
//   33.75° either way it stops dead and starts back at a slow speed of chance
//   (0x48E227..0x48E401);
// - the DISH goes round about the vertical (0x48DC86..0x48DCC8).
//
// Only while it stands asleep (`[obj+0x89]` 1, 0x48DC39..0x48DC48): a piece woken
// stops where it is, and one broken is gone. A hit that breaks nothing does not stop
// it, these being kinds that get no heal-back (lib/game/breakable.ts).
//
// The exe turns two more, WATWHE and SWILLARM, the water wheel and the other pump's
// arm. No shipped map places either (`movement/turned-bodies.py`), so neither is here.
//
// Pure, game space, Y-down.

import type { MapObject } from '../formats/pog'
import { FRAME_SECONDS } from './ballistics'
import type { ObstacleField } from './obstacles'
import type { PropBody, PropPose } from './propBody'
import { placedBody, standAt } from './propBox'
import { aboutX, aboutY, multiply } from './quaternion'
import type { Rand } from './random'
import type { Target } from './targets'
import type { PieceShot } from './wokenPieces'

/** The 4096ths of a circle every turn here is counted in. */
const CIRCLE = 4096

/** What the pump's arm gains a frame, and the most it turns by in one
 * (0x48E23F..0x48E256). */
const ROCK_GAIN = 4
const ROCK_MOST = 0x40
/** How far it goes either way before it starts back (0x48E26F, 0x48E323). */
const ROCK_LIMIT = 0x180

enum Way {
  /** Round and round about its own x. */
  Sail,
  /** To and fro about its own x. */
  Arm,
  /** Round and round about the vertical. */
  Dish
}

/** The models that turn, and by how much a frame: `[obj+0x94]`, for the dish
 * `[obj+0x98]`. The arm's is a roll (`setOff`). */
const MACHINES: ReadonlyMap<MapObject['name'], { way: Way.Sail | Way.Dish; rate: number } | { way: Way.Arm }> = new Map([
  ['WIN_SH', { way: Way.Sail, rate: 0x10 }], // kind 0x33, 0x48D1E6
  ['WIN_SV', { way: Way.Sail, rate: 0x10 }], // kind 0x34, 0x48D1E6
  ['WIND2H', { way: Way.Sail, rate: 0x60 }], // kind 0x37, 0x48D1DA
  ['WIND2V', { way: Way.Sail, rate: 0x60 }], // kind 0x38, 0x48D1DA
  ['SW2ARM', { way: Way.Arm }], // kind 0x3C, 0x48D1C7
  ['RADAR', { way: Way.Dish, rate: 0x80 }] // kind 0x41, 0x48D1AF
])

export interface TurningWorld {
  /** Everything breakable still standing (lib/game/targets.ts). */
  targets: readonly Target[]
  /** The map's records, for how each was placed. */
  objects: readonly MapObject[]
  obstacles: Pick<ObstacleField, 'moveTo'>
  /** `rand()` off the battle's stream. */
  rand: Rand
}

export interface TurningPieces {
  /** How the machine with this id is turned now, for the wake that takes it over
   * (lib/game/wokenPieces.ts); null for anything that does not turn. */
  poseOf(id: Target['id']): PropPose | null
  /** Every one still turning, where it is drawn. */
  drawn(): PieceShot[]
  update(delta: number): void
}

interface Machine {
  target: Target
  way: Way
  /** How it was placed, and its box. */
  placed: PropPose
  half: PropBody['half']
  /** What it turns by a frame. */
  rate: number
  /** How far round it is, `[obj+0x8C]`… */
  turn: number
  /** …and how far it was a frame ago, for the picture between the two. */
  from: number
}

export function createTurningPieces({ targets, objects, obstacles, rand }: TurningWorld): TurningPieces {
  /** The speed an arm sets off at: 2 to 5 a frame (0x48D1C7..0x48D1D2, 0x48E282..0x48E294,
   * 0x48E336..0x48E341). */
  const setOff = (): number => 2 + (rand() & 3)

  const machines: Machine[] = objects.flatMap((record) => {
    const machine = MACHINES.get(record.name.toUpperCase())
    const target = targets.find((one) => one.id === record.id)
    if (machine === undefined || target === undefined) return []
    const { at, half } = placedBody(record)
    const rate = machine.way === Way.Arm ? setOff() : machine.rate
    return [{ target, way: machine.way, placed: at, half, rate, turn: 0, from: 0 }]
  })
  /** Real time not turned by yet. */
  let carry = 0

  /** Whether it still stands asleep: not broken, and not woken. */
  const turning = ({ target }: Machine): boolean => target.atRest && targets.includes(target)

  /** The arm's own part of a frame, after its turn. */
  const rock = (arm: Machine): void => {
    const onward = Math.sign(arm.rate)
    arm.rate = onward * Math.min(Math.abs(arm.rate) + ROCK_GAIN, ROCK_MOST)
    if (onward * arm.turn <= ROCK_LIMIT) return
    arm.turn = onward * ROCK_LIMIT
    arm.rate = -onward * setOff()
  }

  const frame = (one: Machine): void => {
    one.from = one.turn
    one.turn += one.rate
    if (one.way === Way.Arm) {
      rock(one)
      return
    }
    if (one.turn < CIRCLE) return
    one.turn -= CIRCLE
    one.from -= CIRCLE
  }

  /**
   * How it is turned, as far between its last two frames as the clock is.
   *
   * The exe hands its builder the turn NEGATED for a sail and an arm,
   * `Ry(yaw)·Rx(−turn)` (0x48E4E3..0x48E50A), in a world whose y runs up; seen with y
   * down that is a turn about the model's x by the turn itself, lifting its +z end. A
   * turn about the vertical is the same in both (lib/game/recordTurn.ts).
   */
  const poseAt = ({ placed, way, turn, from }: Machine): PropPose => {
    const angle = ((from + ((turn - from) * carry) / FRAME_SECONDS) / CIRCLE) * 2 * Math.PI
    return { ...placed, turn: multiply(placed.turn, way === Way.Dish ? aboutY(angle) : aboutX(angle)) }
  }

  return {
    poseOf(id) {
      const machine = machines.find((one) => one.target.id === id)
      return machine === undefined ? null : poseAt(machine)
    },
    drawn: () => machines.filter(turning).map((one) => ({ id: one.target.id, ...poseAt(one) })),
    update(delta) {
      const standing = machines.filter(turning)
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        for (const one of standing) frame(one)
      }
      for (const one of standing) standAt(one.target, obstacles, poseAt(one), one.half)
    }
  }
}
