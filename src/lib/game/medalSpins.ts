// THE PROMOTION POINT NEVER STOPS: it turns about the vertical, slowly, faster and
// slowly again, and bobs 75 up and back, over and over.
//
// `[exe]` `objects/pickup-height.md` § The height, `movement/turned-bodies.md` § The
// other classes (the disasm repo). The pickup's own update has an arm for the medal
// alone (0x464D22..0x464EEC), run once a battle step on a count of the medal's own.
// The cycle is 201 steps:
//
// - 50 at one height, turning 64 of 4096 a step;
// - 50 in which the turn gains 6 a step, the last 25 of them rising 3 a step;
// - 50 up, turning at 364;
// - 50 in which the turn loses 6 a step, the first 25 of them sinking 3 a step;
// - one that puts the count back, still turning 64, and lifts the centre to the
//   ground if it has got under it.
//
// The arm writes the body's own height and 3×3, the ones everything reads: the draw,
// the shadow, whatever touches the medal. And it works on the height it FINDS. Nothing
// but the arm writes the count, so a medal that was knocked off its height or lifted
// back to its spot goes on from the step it was at (docs/facts/medal.md).
//
// It does not run, and the count stands, while the medal is hidden, waiting, sinking in
// water, or between its drop and its first touch (0x4648CE..0x464994,
// 0x464B7D..0x464BE5). One a blast has thrown turns and bobs in the air too: its own
// frame asks for the arm (lib/game/wokenCrates.ts), which comes after the world's step.
//
// Pure, game space, Y-down.

import { FRAME_SECONDS } from './ballistics'
import type { PropPose } from './propBody'
import { aboutY } from './quaternion'
import type { Ground } from './hullLean'
import type { PickupBody } from './wokenCrates'
import type { PieceShot } from './wokenPieces'

/** The 4096ths of a circle the turn is counted in. */
const CIRCLE = 4096
/** What the angle written is short of the count by (0x464ED8). */
const QUARTER = 0x400

/** Where the count starts, and goes back to (0x46457C, 0x464E24). */
const COUNT_START = -50
/** Where the turn starts to gain, where it has gained all, where it starts to lose, and
 * the end (0x464D35, 0x464D45, 0x464D9F, 0x464DB0). */
const GAINS_FROM = 0
const GAINS_TO = 50
const LOSES_FROM = 100
const COUNT_END = 150
/** Where it starts to rise, and where it has sunk back (0x464D53, 0x464DC0). */
const RISES_FROM = 25
const SINKS_TO = 125

/** The slow turn a step (0x464572, 0x464E17), and what it gains or loses (0x464D50,
 * 0x464DBD). */
const SLOW = 0x40
const GAIN = 6
/** What it rises or sinks a step (0x464D87, 0x464DF0). */
const CLIMB = 3

export interface MedalWorld {
  /** Every medal the arm runs for, those awake aside: drawn, on the map, and touched
   * since it was last sent down. */
  standing(): readonly PickupBody[]
  /** The ground at a whole x and z, `Map::SampleHeight`'s whole number. */
  ground: Ground
  /** Where it now is, for everything that asks. */
  place(body: PickupBody): void
}

export interface MedalSpins {
  /** One frame of the arm on a medal awake, its body written over. */
  spin(id: PickupBody['id'], body: PropPose): void
  /** …and of every one that stands, a whole exe frame at a time. */
  update(delta: number): void
  /** Every one that stood through the last frame, where it is drawn. */
  drawn(): PieceShot[]
}

interface Spin {
  /** `[obj+0xAC]`. */
  count: number
  /** What it turns by a step, `[obj+0xA8]`. */
  step: number
  /** How far it has turned, `[obj+0xA4]`. */
  angle: number
}

const turnAt = (angle: number): PropPose['turn'] => aboutY(((angle - QUARTER) / CIRCLE) * 2 * Math.PI)

/** The height of a centre at `y` after `by` up: the exe cuts what it finds to a whole
 * number first (0x464D82, 0x464DEB). */
const climbed = (y: PropPose['y'], by: number): PropPose['y'] => Math.trunc(y) - by

export function createMedalSpins(world: MedalWorld): MedalSpins {
  const spins = new Map<PickupBody['id'], Spin>()
  /** How far the last frame moved each one that stood: what the picture has still to
   * come by. */
  let moved = new Map<PickupBody['id'], { down: number; turned: number }>()
  /** Real time not stepped yet. */
  let carry = 0

  const spinOf = (id: PickupBody['id']): Spin => {
    const had = spins.get(id)
    if (had !== undefined) return had
    const made = { count: COUNT_START, step: SLOW, angle: 0 }
    spins.set(id, made)
    return made
  }

  /** The height this step of the count leaves the centre at. */
  const heightAt = (count: number, { x, y, z }: PropPose): PropPose['y'] => {
    if (count >= RISES_FROM && count < GAINS_TO) return climbed(y, CLIMB)
    if (count >= LOSES_FROM && count < SINKS_TO) return climbed(y, -CLIMB)
    if (count < COUNT_END) return y
    const ground = world.ground(Math.trunc(x), Math.trunc(z))
    return Math.trunc(y) > ground ? ground : y
  }

  const spin = (id: PickupBody['id'], body: PropPose): Spin => {
    const one = spinOf(id)
    const { count } = one
    if (count >= GAINS_FROM && count < GAINS_TO) one.step += GAIN
    if (count >= LOSES_FROM && count < COUNT_END) one.step -= GAIN
    if (count >= COUNT_END) one.step = SLOW
    body.y = heightAt(count, body)
    one.count = count >= COUNT_END ? COUNT_START : count + 1
    one.angle = (one.angle + one.step) % CIRCLE
    body.turn = turnAt(one.angle)
    return one
  }

  const frame = (): void => {
    moved = new Map(
      world.standing().map((body) => {
        const at = { ...body.at }
        const { step } = spin(body.id, at)
        world.place({ ...body, at })
        return [body.id, { down: at.y - body.at.y, turned: step }]
      })
    )
  }

  return {
    spin,
    update(delta) {
      carry += delta
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        frame()
      }
    },
    drawn() {
      const short = 1 - carry / FRAME_SECONDS
      return world.standing().flatMap(({ id, at }) => {
        const last = moved.get(id)
        if (last === undefined) return []
        return [{ id, x: at.x, y: at.y - last.down * short, z: at.z, turn: turnAt(spinOf(id).angle - last.turned * short) }]
      })
    }
  }
}
