// WHAT A MAD PIG DOES, frame by frame: the madness arm of the pig update,
// 0x46D1FA..0x46D53A, read whole (`weapons/gas.md` § MADNESS in the disasm
// repo). The timer and who is released are lib/game/madness.ts.
//
// Every frame a pig's timer is up:
//
// - `[0x537FC0] = 1` (0x46D207), the first thing the post-blow wait tests
//   (0x495288): **no turn starts while any pig is mad** (`holding` below,
//   lib/game/battle/waits.ts);
// - released, the timer counts down, and at zero the madness is over
//   (0x46D218..0x46D23D);
// - and then, only for a pig on the ground — not one the physics has (0x46D251..
//   0x46D27A), not in the air or dead or dying (states 5, 6, 7) —
//   - `Pig::Turn(rand & 0x3F − 0x20)` (0x46D2CD): up to 32 4096ths of a circle
//     either way, a jitter with no target;
//   - one frame in sixteen, `rand & 0xF` nil (0x46D2E9), the shriek;
//   - **released only** (0x46D46B): `Pig::Walk(0x40)` (0x46D47C), the request a
//     held key makes, and one frame in sixteen again (0x46D486) a fart and
//     `Pig::TryJump` (0x46D53A).
//
// So a pig the cloud caught while the canister still flies stands twitching
// and shrieking in place, and runs when it pops. **The run is at full speed on
// the healthy run cycle at any health**: `Pig::Walk` skips the wound's cut for
// a released pig with its timer up (0x46AD25), and `UpdateMovement` keeps clip 0
// for it (0x46C440, 0x46C4AF) — the one gas that does (`movement/walk-speed.md`,
// `movement/clips.md`). Any other status leaves the wound's rule as it is. Both
// tests are the legs' (lib/game/locomotion.ts, `loose`).
//
// **A pig walking home goes on walking home.** State 2 is not among the states
// the arm leaves alone, so both ask for the same 0x40 (0x46D47C, 0x46E10A) and
// raise the same bit, which one update spends: one stride a frame. So its legs
// are the walk's own (`homeLegs`), the walk takes the step, and this hands it
// what the arm asks for (`asks`). It is the one pig that can be in a wounded run
// when it is released, and that clip it keeps (0x46C452..0x46C474).
//
// **And a mad pig thrown out of a wall faces the throw**: `Pig::EjectFromWall`
// turns a pig to the bearing it throws it along only while its timer is up and
// it is released (0x46FC85..0x46FCAB, `movement/flight-spin.md`). The eject is
// the locomotion's; this writes the test onto the legs it steps and onto the
// acting pig's state (`loose`), and the tumbles onto every other flight.
//
// **And it steams**: the shriek's frame puffs red off the snout (0x46D440),
// whether or not the shriek itself is heard, every frame both ears do (0x46D466)
// and the fart puffs green off the rump (0x46D4A0) — lib/game/madPuffs.ts and
// lib/game/fart.ts. The yaw they go by is the one `Pig::Turn` has just left: the
// arm asks for it after the turn (0x46D2E1, 0x475521).
//
// The mechanism is ours, the walk home's (lib/game/walkHome.ts): a pig that
// runs has a locomotion state of its own and takes the same step the driven pig
// does, which is what `Pig::Walk` amounts to. The acting pig runs on the
// battle's own state, the one its flight is stepped on. The exe's rolls are
// drawn from the battle's seeded stream, once per exe frame, in the arm's order.
//
// Pure: pigs, a terrain query and a clock in, positions, clips and events out.

import { FRAME_SECONDS } from './ballistics'
import type { Emit } from './events'
import { fartPuff } from './fart'
import { standsWounded, winded } from './exertion'
import type { Pig } from './game'
import { isDead, woundBand } from './health'
import { ANIM, TURN_REQUEST, createLocomotion, updateLocomotion } from './locomotion'
import type { Intent, LocomotionState } from './locomotion'
import { snortRed, steamEars } from './madPuffs'
import type { Madness } from './madness'
import { withPigs } from './obstacles'
import type { Obstruction } from './obstacles'
import type { Point, Pose } from './pose'
import type { Random } from './random'
import { ANGLE_UNITS, yawOfHeading } from './targeting'
import type { TerrainQuery } from './terrain'
import type { Tumbles } from './tumble'
import { walkGrantFor } from './walkGrant'
import type { StepsTo } from './walkHome'

/** `Pig::Walk(0x40)` (0x46D478): the whole of a held key's request, which is
 * a walk of 1 in the intent (lib/game/movement.ts, `WALK_REQUEST`). */
const RUN = 1

/** The jitter's spread: `rand & 0x3F` less `0x20` (0x46D2C4..0x46D2C9). */
const JITTER_SPAN = 0x40
const JITTER_BIAS = 0x20

/** One frame in sixteen: `test al, 0xF` and on only when nil (0x46D2E9, 0x46D486). */
const ONE_IN = 16

/** One running pig's legs. */
interface Legs {
  loco: LocomotionState
  /** The request this exe frame made, held over the steps inside it. */
  intent: Intent
}

export interface MadRun {
  /**
   * One step over every pig on the map, in every mode, as the pig update runs.
   * `acting` runs on `loco`, the battle's own state, the one its flight is
   * stepped on. `stepped` hears where each step of a pig still on its feet was
   * made for, once the step is answered (lib/game/battle/homeThrow.ts).
   */
  update(delta: number, where: { acting: Pig; loco: LocomotionState; stepped: StepsTo }): void
  /** `[0x537FC0]` raised this frame: some pig's timer is up. */
  holding(): boolean
  /** Whether this pig is out of its own control — twitching or running — so
   * nothing else may dress it. */
  running(pig: Pig): boolean
  /** The legs a running pig moves on, or null: what the exertion counter reads
   * its step off (lib/game/exertion.ts). */
  legs(pig: Pig): LocomotionState | null
  /** What the arm asked of this pig's legs in its last frame, or null when it is
   * not mad: for the walk home, which takes the step (lib/game/walkHome.ts). A hop
   * is handed over once. */
  asks(pig: Pig): Intent | null
  /** The camera's pig and where it is, while anybody is mad (0x49EC20), else null. */
  watching(): (Point & Pick<Pig, 'id'>) | null
  /** Drop every pig's legs — a new battle, or a warp. */
  clear(): void
}

export function createMadRun(world: {
  pigs: () => Pig[]
  query: TerrainQuery
  obstacles: Obstruction
  madness: Pick<Madness, 'mad' | 'loose' | 'countDown' | 'camera'>
  /** A pig inside a building or a mount: out of the field, and not run. */
  riding: (pig: Pig) => boolean
  /** A pig no sweep finds, riding or not (lib/game/battle/bodies.ts `outOfPhysics`). */
  outOfPhysics: (pig: Pig) => boolean
  tumbles: Pick<Tumbles, 'has' | 'adopt'>
  random: Random
  /** Where its ears, its snout and its rump are (lib/game/pose.ts). */
  pose: Pose
  /** Put a clip on a pig. */
  wear: (pig: Pig, clip: number) => void
  emit: Emit
  /** The legs a pig walking home is on, or null (lib/game/walkHome.ts `legs`). */
  homeLegs: (pig: Pig) => LocomotionState | null
}): MadRun {
  const { query } = world
  const legs = new Map<Pig['id'], Legs>()
  let carry = 0
  let held = false

  const others = (pig: Pig): Point[] =>
    world.pigs()
      .filter((one) => one !== pig && !isDead(one) && !world.outOfPhysics(one))
      .map((one) => ({ ...one.position }))

  /** The stand it is left in when the madness is over, as everybody's
   * (lib/game/battle/dress.ts) — but one walking home walks on. */
  const stand = (pig: Pig): void => {
    if (world.homeLegs(pig) === null) world.wear(pig, standsWounded(pig) ? ANIM.WOUNDED : ANIM.IDLE)
  }

  /** Whether the physics has this pig, or it is not in the field at all: the
   * arm's gate (0x46D251..0x46D2B7). */
  const outOfIt = (pig: Pig, acting: Pig, loco: LocomotionState): boolean =>
    isDead(pig) ||
    pig.gone ||
    world.riding(pig) ||
    (pig === acting ? loco.airborne !== null || loco.getUp > 0 : world.tumbles.has(pig))

  /** The legs this pig runs on: the walk home's while it is on its way, else the
   * battle's own state for the acting pig — a fresh one whenever the battle has
   * replaced it — and one of its own for anybody else, made where it stands. */
  const legsOf = (pig: Pig, acting: Pig, loco: LocomotionState): Legs => {
    const had = legs.get(pig.id)
    const theirs = world.homeLegs(pig) ?? (pig === acting ? loco : null)
    if (had !== undefined && (theirs === null || had.loco === theirs)) return had
    let own = theirs
    if (own === null) {
      own = createLocomotion(query, pig.position.x, pig.position.z, pig.heading, {
        y: pig.position.y,
        obstruction: world.obstacles
      })
      // The line holds only the pig being driven (`terrain/boundary.md`).
      own.heldAtLimit = false
    }
    const made: Legs = { loco: own, intent: { walk: 0, turn: 0, jump: false } }
    legs.set(pig.id, made)
    return made
  }

  /** One exe frame of the arm, for one pig whose timer is up. */
  const frame = (pig: Pig, acting: Pig, loco: LocomotionState): void => {
    held = true
    if (world.madness.countDown(pig)) {
      // Over: the bit off, released cleared (0x46D228..0x46D23D), and the pig
      // stands where the run left it.
      if (legs.delete(pig.id) && !outOfIt(pig, acting, loco)) stand(pig)
      return
    }
    if (outOfIt(pig, acting, loco)) {
      legs.delete(pig.id)
      return
    }
    const own = legsOf(pig, acting, loco)
    // `Pig::Turn(rand & 0x3F − 0x20)`: that many 4096ths of a circle this frame,
    // which is the key's own `TURN_REQUEST` scaled (lib/game/locomotion.ts).
    const jitter = Math.floor(world.random() * JITTER_SPAN) - JITTER_BIAS
    own.intent.turn = jitter / TURN_REQUEST
    // The yaw the turn leaves it on, which the stride below has still to take.
    const h = yawOfHeading(pig.heading + (jitter * 2 * Math.PI) / ANGLE_UNITS)
    // The shriek, one frame in sixteen, and the snort with it.
    if (Math.floor(world.random() * ONE_IN) === 0) {
      world.emit({ kind: 'madShriek', pig: pig.id })
      snortRed(world.pose, pig, h, world.emit)
    }
    steamEars(world.pose, pig, h, world.emit)
    if (!world.madness.loose(pig)) {
      own.intent.walk = 0
      return
    }
    own.intent.walk = RUN
    // …and released, the fart and the hop, one frame in sixteen.
    if (Math.floor(world.random() * ONE_IN) === 0) {
      world.emit({ kind: 'madFart', pig: pig.id, at: fartPuff(world.pose, pig, h, world.emit) })
      own.intent.jump = true
    }
  }

  /** One step of a pig's own legs, under the request its frame made. */
  const stride = (pig: Pig, acting: Pig, own: Legs, delta: number, stepped: StepsTo): void => {
    const { loco } = own
    loco.x = pig.position.x
    loco.y = pig.position.y
    loco.z = pig.position.z
    loco.heading = pig.heading
    loco.steps = pig.steps
    loco.wounded = woundBand(pig.health)
    // Released, the wound's cut is skipped, the healthy run picked and a throw out
    // of a wall faced; twitching, the wound as ever (lib/game/locomotion.ts `loose`).
    loco.loose = world.madness.loose(pig)
    loco.walkGrant = walkGrantFor(pig.record)
    loco.winded = winded(pig)
    if (pig !== acting) loco.armed = false
    const bodies = others(pig)
    const inTheWay = withPigs(world.obstacles, bodies, { ...pig.position })
    updateLocomotion(loco, query, own.intent, delta, inTheWay, undefined, withPigs(world.obstacles, bodies))
    // A hop is asked for once.
    own.intent.jump = false
    pig.position = { x: loco.x, y: loco.y, z: loco.z }
    pig.heading = loco.heading
    if (loco.airborne !== null) {
      // Off an edge, or the hop: the flight is the battle's for the acting pig,
      // which already runs on this state, and the tumbles' for everybody else.
      legs.delete(pig.id)
      if (pig !== acting) world.tumbles.adopt(pig, loco)
      return
    }
    world.wear(pig, loco.clip)
    if (loco.tried !== null) stepped(pig, loco.tried)
  }

  return {
    update(delta, { acting, loco, stepped }) {
      carry += delta
      const pigs = world.pigs()
      while (carry >= FRAME_SECONDS) {
        carry -= FRAME_SECONDS
        held = false
        for (const pig of pigs) if (world.madness.mad(pig)) frame(pig, acting, loco)
        // Legs whose pig is no longer mad — healed, or the turn's pass — go.
        for (const id of [...legs.keys()]) {
          const pig = pigs.find((one) => one.id === id)
          if (pig === undefined || !world.madness.mad(pig)) {
            legs.delete(id)
            if (pig !== undefined && !outOfIt(pig, acting, loco)) stand(pig)
          }
        }
      }
      // The acting pig's own state is the battle's, which steps its walk and its
      // flight alike: whether it is mad and released is written here every step,
      // whoever steps it next, so a madness that ends — or a pig that never had
      // one — leaves it false (0x46FC85..0x46FC9A).
      loco.loose = world.madness.loose(acting)
      for (const pig of pigs) {
        const own = legs.get(pig.id)
        if (own === undefined) continue
        if (outOfIt(pig, acting, loco)) {
          legs.delete(pig.id)
          continue
        }
        // …and one walking home takes its step there, with what `asks` hands it.
        if (world.homeLegs(pig) !== null) continue
        stride(pig, acting, own, delta, stepped)
      }
    },
    holding: () => held,
    running: (pig) => legs.has(pig.id),
    legs(pig) {
      const own = legs.get(pig.id)
      return own === undefined ? null : own.loco
    },
    asks(pig) {
      const own = legs.get(pig.id)
      if (own === undefined) return null
      const asked = { ...own.intent }
      own.intent.jump = false
      return asked
    },
    watching() {
      if (!held) return null
      const id = world.madness.camera()
      if (id === null) return null
      const pig = world.pigs().find((one) => one.id === id)
      return pig === undefined ? null : { id: pig.id, ...pig.position }
    },
    clear() {
      legs.clear()
      carry = 0
      held = false
    }
  }
}
