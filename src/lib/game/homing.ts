// 34 HOMING MISSILE in the air — it flies off like any shot, then turns onto
// the point the player placed and bursts when it gets there.
//
// Read whole in `weapons/missiles.md` (the disasm repo): kind 35's row at
// 0x4C25A8, the state machine's arming arm 0x436961 and its exit 0x436A2D,
// the seeking state 0x436ADD, both contact handlers' a2 tests — the
// landscape's 0x437F37..0x437F45 and the object's 0x438481 — and the
// destructor 0x433182. What the player sees:
//
// - the missile leaves along the aim and the pig's heading at the gauge's
//   charge, and for twelve frames it is an ordinary shot, falling;
// - then it stops falling and steers: each frame it turns at most 0x40 of a
//   turn (5.6°) on both axes toward the TARGET — a fixed point, never a pig
//   that moves (lib/game/targeting.ts places it) — and flies straight along
//   the result at its launch speed;
// - it bursts when it is within 512 of the point on every axis, when 250
//   frames (and up to seven more) of seeking run out, or when it touches
//   anything — the ground, a pig, a box (a building, a vehicle, a prop) or a
//   crate — falling or seeking alike; in water it goes out without a burst:
//   it stops where it touched and sinks, 32 a frame for 25 frames, then is
//   gone (lib/game/waterSink.ts), and no blast or other projectile reaches it
//   while it sinks.
//   Forty points over a field of 2048, the burst's own effect 0x49. The touch
//   itself hurts nothing. Its own firer is no body to it for the ten-frame
//   launch hold, and one like any other after it;
// - it goes off on touching any other projectile, flying or lying, and that
//   one takes nothing from the touch (0x438481,
//   `weapons/projectile-contacts.md` § Meeting another projectile);
// - an explosion that has it in reach at the moment it goes off sets it off,
//   falling or seeking: it jumps one frame along the blast's push and bursts
//   there (§ Meeting a blast, 0x438481;
//   `weapons/fire/blast-push-projectile.md`, lib/game/blastSweep.ts).
//
// Stepped in whole frames of the battle's step, `FRAME_SECONDS`, as
// the jetpack is and for its reason (lib/game/jetpack.ts): every per-frame
// number below is the exe's own. Velocities are distances a frame, and the
// three axes are taken one-for-one the way every flight here takes them.
//
// The battle fires it at the end of the gauge press's fuse, at the target the
// placing press put down (lib/game/attack.ts, lib/game/homingAim.ts), from
// beside the hand, by the ROCKET's row (lib/game/bullets.ts, `birthOffset`).
// Its launch is heard (`fired`, the fire arm's L_ROC at pitch 90, 0x47AFE6) and
// its burst is the `blasted` of effect 0x49, whose E_1 the shared tail plays
// (0x43338A); the scene draws it as `WE_ROCKT` and rides it in camera mode 0x0A
// (three/battle/watch.ts).
//
// Pure, game space (Y-down), like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { framesFlown } from './frameClock'
import { HOMING_EFFECT_ID, burst } from './blast'
import type { BlastWorld } from './blast'
import { burstPoint } from './burstPoint'
import { bodyMet, shellTouching } from './bodyTouch'
import type { LaunchHolds } from './launchHold'
import { lastMove, strike } from './blastSweep'
import type { Sweep } from './blastSweep'
import type { Bodies } from './bodyTouch'
import { UNTURNED, birthAxes, boxBodyOf, flightAxes } from './projectileBody'
import type { BoxBody, ProjectileBody } from './projectileBody'
import { blastReach } from './grenade'
import { LOB_STEP } from './lobs'
import type { TerrainQuery } from './terrain'
import type { Mines } from './mines'
import { MuzzleId } from './muzzleFlash'
import { TrippedBy } from './trippedMine'
import type { Random } from './random'
import { HAND_BONE } from './pose'
import type { FrameWay } from './frameWay'
import type { Point, Pose } from './pose'
import type { Pig } from './game'
import { birthOffset, muzzleOffset } from './bullets'
import type { Emit } from './events'
import { ANGLE_UNITS, HOMING_SKILL, bearingOf, yawOfHeading } from './targeting'
import { sinkAlpha } from './sinkFade'
import { sinkFor, startSink } from './waterSink'
import type { Sink } from './waterSink'

/** Kind 35, id 423 — record +0x10 of skill 34, less 388. */
export const HOMING_KIND = 35
/** Row 35 at 0x4C25A8: speed 400 at full charge. */
export const HOMING_ROW_SPEED = 400
/** …+0x04, the burst's range: 2048. */
export const HOMING_BLAST = 2048
/** …+0x08, its force: 3900. */
export const HOMING_FORCE = 3900
/** …+0x0C, its damage: 5120, forty points. */
export const HOMING_DAMAGE = 5120
/** …+0x14, the arming: twelve frames in state 0 before the seek. */
export const ARMING_FRAMES = 12
/** …+0x18, the fuse: 250 frames of seeking, plus a random nought to seven
 * drawn once in the constructor. */
export const SEEK_FRAMES = 250
export const SEEK_JITTER = 7
/** The seek's two turning steps, 0x40 and 0x20 of a turn (0x436BAF..0x436BD6). */
export const TURN_FAR = 0x40
export const TURN_NEAR = 0x20
/** The arrival box: under 0x200 from the target on every axis (0x436C91). */
export const ARRIVE = 0x200
/** Row +0x24 is 1, so the body is born with plain gravity, ten a frame
 * squared (0x4AA0D0, `movement/physics.md`) — removed when the seek starts
 * (0x4AA100 at 0x436A36). */
export const ARMING_GRAVITY = 10

/**
 * The missile's BODY where it is: that box, turned to its flight — row
 * 35's +0x26 is 1, so the update turns it to each frame's movement
 * (`weapons/fire/projectile-pose.md`, 0x4361F2..0x436297;
 * lib/game/projectileBody.ts `flightAxes`), here its velocity, the one moving
 * it this frame. It is what touches a pig or another projectile. A missile in
 * flight always moves; one that did not is taken unturned.
 */
export const homingBody = (one: Point & { vx: number; vy: number; vz: number }): BoxBody =>
  boxBodyOf(HOMING_KIND, one, flightAxes({ x: one.vx, y: one.vy, z: one.vz }) ?? UNTURNED)

/** Whole angle units, wrapped to one turn. */
const wrap = (angle: number): number => angle & (ANGLE_UNITS - 1)

/**
 * One frame's turn of one angle toward a bearing — 0x436B90 for the pitch,
 * 0x436BDF for the yaw, both in 4096ths.
 *
 * The difference `angle − toward`, wrapped to 0..0xFFF, is never made
 * absolute: past half a turn the angle always goes UP by the whole 0x40, even
 * a few units short of the bearing, and overshoots; under it, it comes down
 * 0x40 while the difference is over 0x40, 0x20 while it is over 0x20, and
 * stops. So the missile weaves onto its bearing and settles within 0x20 of it.
 */
export function turnToward(angle: number, toward: number): number {
  const d = wrap(angle - toward)
  if (d > ANGLE_UNITS / 2) return wrap(angle + TURN_FAR)
  if (d > TURN_FAR) return wrap(angle - TURN_FAR)
  if (d > TURN_NEAR) return wrap(angle - TURN_NEAR)
  return wrap(angle)
}

export interface HomingWorld extends BlastWorld {
  query: TerrainQuery
  /** Whatever is buried under a landing, set off as any projectile's landing
   * sets it off (0x437A50, lib/game/mines.ts). */
  mines: Pick<Mines, 'tread'>
  /** The map's boxes and its crates: touching one is a contact like any
   * other (0x438481; lib/game/bodyTouch.ts, `bodyMet`). */
  obstacles: Bodies['obstacles']
  crates: Bodies['crates']
  canopies?: Bodies['canopies']
  /** Who is out of the world while its shot leaves, and what brings it back
   * (lib/game/launchHold.ts). Optional the way `canopies` is: with none, a shot meets its
   * shooter from the first. */
  holds?: Pick<LaunchHolds, 'raise' | 'touched' | 'reached' | 'passes'>
  /** The battle's own stream: the fuse's jitter is drawn from it. */
  random: Random
  /** Where the hand is: the missile leaves from beside it. */
  pose: Pose
  /** Every OTHER projectile's body, flying or lying, each its own kind's
   * collider where it is (lib/game/projectileBody.ts): touching one sets it
   * off (0x438481, lib/game/bodyTouch.ts `shellTouching`). */
  shells: () => readonly ProjectileBody[]
}

/** The missile in the air. Game space; velocities are distances a frame. */
interface Missile {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** The missile's own pitch (up-positive) and yaw (forward
   * `(cos a, sin a)`), whole 4096ths. */
  pitch: number
  yaw: number
  /** The launch speed, kept for the whole seek. */
  speed: number
  /** The state timer, counted up first thing every frame (0x436944). */
  timer: number
  /** The frames since the launch, which the seek does not zero. */
  age: number
  /** Whether it is seeking (state 5) rather than arming (state 0). */
  seeking: boolean
  /** The frames of seeking it has. */
  fuse: number
  /** Where it is going: the pig's target, copied in by the fire arm
   * (0x47B0BE). */
  target: Point
  /** Who fired it, for the kills it makes. */
  by: Pig['id']
  /** A blast's sweep has reached it: state 6 from the next frame's pump
   * (0x438481), so it moves once more and bursts (`lastMove`). */
  struck: boolean
  /** Its sink, once water has put it out — null before
   * (lib/game/waterSink.ts). */
  sink: Sink | null
}

export interface HomingState {
  missile: {
    x: number
    y: number
    z: number
    vx: number
    vy: number
    vz: number
    pitch: number
    yaw: number
    seeking: boolean
    /** Its frames since it was let go. */
    age: number
    timer: number
    /** The frames of seeking it was given. */
    fuse: number
    /** Water has put it out and it is going down: out of the world, so
     * nothing touches it (lib/game/waterSink.ts). */
    sinking: boolean
    /** Its model's alpha, 0..255 (lib/game/sinkFade.ts). */
    alpha: number
  } | null
}

export interface Homing {
  /**
   * Fire one from `from` along the pig's heading at `aim` (the sights' angle,
   * in the same 4096ths) with the gauge's `charge`, at `target`. False while
   * one is still up.
   */
  launch(pig: Pig, from: Point, aim: number, charge: number, target: Point): boolean
  /**
   * …and fire one off the pig's own hand, by the ROCKET's row, the shot
   * routine's for 34 (0x47A076; lib/game/bullets.ts, `birthOffset`), with its
   * muzzle effect at the barrel's end. False
   * when the pig has no posed hand, or one is still up.
   */
  fire(pig: Pig, aim: number, charge: number, target: Point): boolean
  /** A blast went off: its one sweep, which reaches the missile in flight
   * (lib/game/blastSweep.ts) and sets it off. */
  blasted(sweep: Sweep): void
  /** Whether one is in the air, or going down in the water — every sinking
   * frame raises the world's wait (0x435F97, lib/game/waterSink.ts). What
   * the turn waits on. */
  live(): boolean
  update(delta: number): void
  state(): HomingState
  /** A turn handed over, or a warp: the missile is dropped where it is. */
  reset(): void
}

/** The speed the constructor gives it: the row's speed scaled by the charge
 * out of 4096, rounded down — the constructor's own sum (lib/game/grenade.ts,
 * `lob`) — and never under 150 a frame, kind 35's alone (0x432170..0x432182). */
export const launchSpeed = (charge: number): number =>
  Math.max(SLOWEST, Math.floor((HOMING_ROW_SPEED * charge) / ANGLE_UNITS))
const SLOWEST = 150

export function createHoming(world: HomingWorld, emit: Emit): Homing {
  let missile: Missile | null = null
  /** The seconds since the launch, and how many frames of them have been stepped
   * (lib/game/frameClock.ts). */
  let flown = 0
  let stepped = 0

  /** Set it going along its own angles at its speed — the physics'
   * set-velocity routine, at the launch and every frame of the seek
   * (0x436C61). */
  const aim = (one: Missile): void => {
    const pitch = (one.pitch * 2 * Math.PI) / ANGLE_UNITS
    const yaw = (one.yaw * 2 * Math.PI) / ANGLE_UNITS
    const flat = Math.cos(pitch) * one.speed
    one.vx = Math.cos(yaw) * flat
    one.vy = -Math.sin(pitch) * one.speed
    one.vz = Math.sin(yaw) * flat
  }

  /** The destructor, kind 35's arm (0x433182): effect 0x49 with the row's
   * range, force and damage, on its own centre made whole
   * (lib/game/burstPoint.ts, 0x432862..0x4328A8). */
  const blow = (one: Missile): void => {
    missile = null
    const at = burstPoint(one)
    burst(
      at,
      { damage: HOMING_DAMAGE, reach: blastReach(HOMING_BLAST), effect: HOMING_EFFECT_ID, force: HOMING_FORCE },
      world,
      emit,
      one.by
    )
    emit({ kind: 'detonated', at, projectile: HOMING_KIND, damage: HOMING_DAMAGE })
  }

  /** It has touched something, so its firer is back for the burst it goes off in
   * (0x43828C, 0x437869; lib/game/launchHold.ts). */
  const hit = (one: Missile): void => {
    world.holds?.touched(one.by)
    blow(one)
  }

  /**
   * What it is touching where it now is, come there `from` in the frame `way`: water first, the landscape handler's
   * own order, then the ground, a box, a crate and a pig. Every one of them
   * but the water turns it to state 6 in either state, the arming fall or the
   * seek — row +0x1C's 4 is the whole test, in both handlers (0x437F37,
   * 0x438481). True when it has ended.
   */
  const touch = (one: Missile, from: Point, way: FrameWay): boolean => {
    // WATER first: the water arm douses a2 3 and 4 whatever the speed
    // (0x437CBC) — out, with no burst (lib/game/waterContact.ts). The splash
    // comes first either way, as every projectile's does (lib/game/lobs.ts).
    // The douse stops it dead where it touched, on the line (0x4A9EE0), and
    // sets the sink going (0x437D3B) — every kind the arm takes sinks, the
    // update's one kind test before the sink belonging to the height clamp
    // (`weapons/jetpack-doused.md` § The pack sinks and is gone, 0x435F6E).
    const { query } = world
    if (query.isWater(one.x, one.z) && one.y >= query.surface(one.x, one.z)) {
      const on = { x: one.x, y: query.surface(one.x, one.z), z: one.z }
      emit({ kind: 'splashed', at: on })
      emit({ kind: 'doused', at: on })
      one.y = on.y
      one.vx = 0
      one.vy = 0
      one.vz = 0
      one.sink = startSink(one)
      world.holds?.touched(one.by)
      return true
    }
    // …then the ground (0x437F45).
    const ground = query.height(one.x, one.z)
    if (one.y >= ground) {
      one.y = ground
      if (world.mines.tread(one.x, one.z, TrippedBy.Round)) {
        emit({ kind: 'mineTripped', at: { x: one.x, y: ground, z: one.z } })
      }
      hit(one)
      return true
    }
    // …then a body (0x438481). The firer is out of the world for the launch
    // hold its fire arm sets (0x47AFED; lib/game/launchHold.ts), and a body like
    // any other after it.
    //
    // Where its first frame ends it is still in the pose it was born in, by its own
    // two angles (0x432371): the update that turns it to its movement comes after the
    // sweep (0x4361F2). So one of a charge up to about 0x610, aimed 45° up at a
    // touching pig, clips its head (`weapons/fire/muzzle-in-box.md` § What the player
    // sees). The pieces before the frame's end are the remake's own.
    const body = one.age === 1 && way.ended ? boxBodyOf(HOMING_KIND, one, birthAxes(one)) : homingBody(one)
    if (bodyMet(body, from, world, way)) {
      hit(one)
      return true
    }
    // …and any other projectile (0x4382DE → 0x438401 → 0x438481).
    if (shellTouching(body, world.shells())) {
      hit(one)
      return true
    }
    return false
  }

  /** One exe frame: the state machine, the physics step, what it meets. */
  const step = (one: Missile): void => {
    one.age += 1
    one.timer += 1
    if (!one.seeking) {
      // State 0 counts the arming out, then 0x436A2D: gravity off, the timer
      // back to zero, state 5 from the next frame.
      if (one.timer > ARMING_FRAMES) {
        one.seeking = true
        one.timer = 0
      }
    } else {
      const from = { x: Math.trunc(one.x), y: Math.trunc(one.y), z: Math.trunc(one.z) }
      const toward = bearingOf(from, one.target)
      one.pitch = turnToward(one.pitch, toward.pitch)
      one.yaw = turnToward(one.yaw, toward.yaw)
      aim(one)
      // The fuse, then the arrival, against where it was at the frame's start.
      const arrived =
        Math.abs(from.x - Math.trunc(one.target.x)) < ARRIVE &&
        Math.abs(from.y - Math.trunc(one.target.y)) < ARRIVE &&
        Math.abs(from.z - Math.trunc(one.target.z)) < ARRIVE
      if (one.timer > one.fuse || arrived) {
        blow(one)
        return
      }
    }
    // The integrator: the position from the old velocity, then the force —
    // the move in pieces no longer than a lob's, so a frame of up to 399
    // cannot carry it through a pig or a wall (lib/game/lobs.ts, `LOB_STEP`;
    // lib/game/guided.ts does the same).
    const pieces = Math.max(1, Math.ceil(Math.hypot(one.vx, one.vy, one.vz) / LOB_STEP))
    const began = { x: one.x, y: one.y, z: one.z }
    for (let piece = 0; piece < pieces; piece++) {
      const from = { x: one.x, y: one.y, z: one.z }
      one.x += one.vx / pieces
      one.y += one.vy / pieces
      one.z += one.vz / pieces
      if (touch(one, from, { from: began, ended: piece === pieces - 1 })) return
    }
    if (!one.seeking) one.vy += ARMING_GRAVITY
  }

  const homing: Homing = {
    launch(pig, from, angle, charge, target) {
      if (missile) return false
      missile = {
        x: from.x,
        y: from.y,
        z: from.z,
        vx: 0,
        vy: 0,
        vz: 0,
        pitch: wrap(Math.round(angle)),
        yaw: yawOfHeading(pig.heading),
        speed: launchSpeed(charge),
        timer: 0,
        age: 0,
        seeking: false,
        fuse: SEEK_FRAMES + Math.floor(world.random() * (SEEK_JITTER + 1)),
        target: { x: target.x, y: target.y, z: target.z },
        by: pig.id,
        struck: false,
        sink: null
      }
      aim(missile)
      flown = 0
      stepped = 0
      world.holds?.raise(pig)
      // Its launch is heard: the fire arm's L_ROC, at pitch 90
      // (0x47AFE6, audio/battle.ts `homing`).
      emit({ kind: 'fired', skill: HOMING_SKILL })
      return true
    },
    fire(pig, angle, charge, target) {
      const born = birthOffset(HOMING_SKILL)
      const muzzle = muzzleOffset(HOMING_SKILL)
      if (born === null || muzzle === null) {
        console.warn('homing: skill 34 has no muzzle row')
        return false
      }
      const from = world.pose.boneToWorld(pig, HAND_BONE, born)
      const flash = world.pose.boneToWorld(pig, HAND_BONE, muzzle)
      if (from === null || flash === null) return false
      if (!homing.launch(pig, from, angle, charge, target)) return false
      // The last thing its shot does (0x47CD88), at the barrel's end.
      emit({ kind: 'flashed', effect: MuzzleId.Blast, muzzle: { at: flash, heading: pig.heading, aim: angle } })
      return true
    },
    blasted(sweep) {
      // Row 35's a2 of 4 sets it off in any state, the arming fall included
      // (0x438481), after the push the sweep has already added (`strike`).
      // Not one the water has put out, which is out of the physics while it
      // sinks (bit 0 of `[body+0x44]`, 0x437D57..0x437D60; the sweep's
      // candidates skip it, 0x406A3F).
      if (missile !== null && missile.sink === null && strike(sweep, missile, homingBody(missile), world.sight)) {
        missile.struck = true
        world.holds?.reached(missile.by)
      }
    },
    live: () => missile !== null,
    update(delta) {
      if (!missile) return
      flown += delta
      while (missile && stepped < framesFlown(flown)) {
        stepped++
        // Put out: nothing of the flight runs, the update's sink arm returning
        // before the state machine (0x435F8E..0x43600C), and after its 25
        // frames it is gone with no burst (lib/game/waterSink.ts).
        if (missile.sink !== null) {
          if (sinkFor(missile, missile.sink, FRAME_SECONDS)) missile = null
        } else if (missile.struck) {
          lastMove(missile, world.query)
          blow(missile)
        } else step(missile)
      }
    },
    state: () => ({
      missile: missile
        ? {
            x: missile.x,
            y: missile.y,
            z: missile.z,
            vx: missile.vx,
            vy: missile.vy,
            vz: missile.vz,
            pitch: missile.pitch,
            yaw: missile.yaw,
            seeking: missile.seeking,
            age: missile.age,
            timer: missile.timer,
            fuse: missile.fuse,
            sinking: missile.sink !== null,
            alpha: sinkAlpha(missile.sink)
          }
        : null
    }),
    reset() {
      missile = null
    }
  }
  return homing
}
