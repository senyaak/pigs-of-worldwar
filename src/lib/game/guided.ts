// 16 GUIDED MISSILE in the air — the one shot the player FLIES.
//
// Read whole in `weapons/missiles.md` (the disasm repo): kind 34's row at
// 0x4C2580, the powered state 4 (0x436A87), the pad's steering of the shot
// parked on the pig (0x494829) through `Projectile::Pitch` and
// `Projectile::Yaw` (0x435EB0, 0x435EF0), the hand-detonate (0x435B90), both
// contact handlers' a2 tests (0x438481, 0x437F37) and the destructor 0x433133.
// What the player sees:
//
// - it leaves the launcher along the aim (never under 45°, lib/game/aim.ts)
//   and the pig's heading at 249 a frame, and flies straight at that speed
//   for as long as nothing turns it;
// - the walk keys fly it, 0x40 of a turn (5.6°) a frame on either axis: UP
//   noses it down, DOWN noses it up, LEFT and RIGHT turn it. Its nose never
//   goes vertical (`pitchBy`);
// - its path follows the steering a frame late: a frame moves it by the
//   velocity the frame before set, and only then is the velocity set along
//   the angles this frame turned (`step`);
// - with no walk key down, a joystick's stick flies it instead, half its
//   bytes a frame — back noses it up, right turns it right (`stickTurn`);
// - it goes off on whatever it touches — the ground, a pig, a box, a crate —
//   after 750 frames and up to seven more of flight, or the moment FIRE is
//   pressed again: 75 points at the core over a field of 2048, effect 0x48.
//   The fuse runs out after a frame's move and the burst is the next frame's,
//   one more movement on (0x436AB0..0x436AC4, 0x43614C);
//   The touch itself hurts nothing; the burst does. Its own firer is no body
//   to it for the ten-frame launch hold, and one like any other after it. In
//   water it goes out without a burst: it stops where it touched and sinks,
//   32 a frame for 25 frames, then is gone (lib/game/waterSink.ts) — no FIRE
//   press, blast or other projectile reaches it while it sinks, and the keys
//   still turn its angles though nothing moves it along them (`sinkStep`);
// - it goes off on touching any other projectile, flying or lying, and that
//   one takes nothing from the touch (0x438481,
//   `weapons/projectile-contacts.md` § Meeting another projectile);
// - an explosion that has it in reach at the moment it goes off sets it off:
//   it jumps one frame along the blast's push and bursts there (§ Meeting a
//   blast, 0x438481; `weapons/fire/blast-push-projectile.md`,
//   lib/game/blastSweep.ts).
//
// Stepped in whole frames of the battle's step, `FRAME_SECONDS`, as
// the jetpack and the homing missile are and for their reason
// (lib/game/jetpack.ts): every per-frame number below is the exe's own.
// Velocities are distances a frame.
//
// Pure, game space (Y-down), like the rest of lib/game.

import { FRAME_SECONDS } from './ballistics'
import { framesFlown } from './frameClock'
import { GUIDED_EFFECT_ID, burst } from './blast'
import type { BlastWorld } from './blast'
import { burstPoint } from './burstPoint'
import { bodyMet, shellTouching } from './bodyTouch'
import type { LaunchHolds } from './launchHold'
import { lastMove, strike } from './blastSweep'
import type { Sweep } from './blastSweep'
import type { Bodies } from './bodyTouch'
import { UNTURNED, boxBodyOf, flightAxes } from './projectileBody'
import type { BoxBody, ProjectileBody } from './projectileBody'
import { birthOffset, muzzleOffset } from './bullets'
import { GAUGE_FULL } from './gauge'
import { blastReach } from './grenade'
import { LOB_STEP } from './lobs'
import { HAND_BONE } from './pose'
import type { FrameWay } from './frameWay'
import type { Point, Pose } from './pose'
import type { TerrainQuery } from './terrain'
import type { Mines } from './mines'
import { MuzzleId } from './muzzleFlash'
import { TrippedBy } from './trippedMine'
import type { Random } from './random'
import type { Pig } from './game'
import type { Intent } from './controls'
import type { Emit } from './events'
import { SKILL } from './skills'
import { STILL_STICK } from './stick'
import type { StickByte, StickBytes } from './stick'
import { ANGLE_UNITS, yawOfHeading } from './targeting'
import { sinkAlpha } from './sinkFade'
import { sinkFor, startSink } from './waterSink'
import type { Sink } from './waterSink'

/** Kind 34, id 422 — record +0x10 of skill 16, less 388. */
export const GUIDED_KIND = 34
/** Row 34 at 0x4C2580: speed 250. */
export const GUIDED_ROW_SPEED = 250
/** …+0x04, the burst's range: 2048. */
export const GUIDED_BLAST = 2048
/** …+0x08, its force: 5200. */
export const GUIDED_FORCE = 5200
/** …+0x0C, its damage: 9600, seventy-five points — the heaviest warhead a
 * pig carries by hand. */
export const GUIDED_DAMAGE = 9600
/** …+0x18, the fuse: 750 frames of flight, plus a random nought to seven
 * drawn once in the constructor — thirty seconds at the exe's frame. */
export const FUSE_FRAMES = 750
export const FUSE_JITTER = 7
/**
 * The launch speed, a distance a frame: the row's speed scaled by the charge
 * out of 4096, rounded toward zero, and the charge is the guns' full 0xFFF
 * (`weapons/fire/gauge.md`, 0x493EEC). 249.
 */
export const LAUNCH_SPEED = Math.floor((GUIDED_ROW_SPEED * GAUGE_FULL) / ANGLE_UNITS)
/** What one frame of a held key turns it: 0x40 of 4096 on either axis
 * (0x49489D, 0x4948A5, 0x4948C7, 0x4948DE). */
export const STEER = 0x40
/** The band the nose may not enter: from straight up to straight down, over
 * the top (0x435ECA..0x435ED6). */
export const PITCH_UP = 0x400
export const PITCH_DOWN = 0xc00

/**
 * The missile's BODY where it is: that box, turned to its flight — row
 * 34's +0x26 is 1, so the update turns it to each frame's movement
 * (`weapons/fire/projectile-pose.md`, 0x4361F2..0x436297;
 * lib/game/projectileBody.ts `flightAxes`), here the velocity its latest
 * frame moved it by (`mx`, `my`, `mz`). It is what touches a pig or another
 * projectile. A missile in flight always moves; one that did not is taken
 * unturned.
 */
export const guidedBody = (one: Point & { mx: number; my: number; mz: number }): BoxBody =>
  boxBodyOf(GUIDED_KIND, one, flightAxes({ x: one.mx, y: one.my, z: one.mz }) ?? UNTURNED)

/** Whole angle units, wrapped to one turn. */
const wrap = (angle: number): number => angle & (ANGLE_UNITS - 1)

/**
 * `Projectile::Pitch` (0x435EB0): the turn is taken when it leaves the nose
 * short of straight up or straight down, and refused — the pitch stays —
 * when it would carry it to either or over the top. The sum is tested before
 * it is wrapped, so the nose dips through level freely.
 */
export function pitchBy(pitch: number, turn: number): number {
  const sum = wrap(pitch) + turn
  if (sum > PITCH_DOWN || sum < PITCH_UP) return wrap(sum)
  return wrap(pitch)
}

/** `Projectile::Yaw` (0x435EF0): free, wrapped. */
export const yawBy = (yaw: number, turn: number): number => wrap(yaw + turn)

/**
 * What the walk keys do to the missile in one frame, from the axes the
 * control set hands over (lib/game/controls.ts): `walk` +1 is the pad's UP
 * (bit 1), which pitches it −0x40, nose DOWN, and −1 its DOWN (bit 2), +0x40;
 * `turn` −1 is LEFT (bit 4), +0x40 on the yaw, and +1 RIGHT (bit 8), −0x40
 * (0x494888..0x4948E9). An axis at rest — both of a pair down cancels to
 * that — turns nothing.
 */
export function padTurn(walk: number, turn: number): { pitch: number; yaw: number } {
  return {
    pitch: walk > 0 ? -STEER : walk < 0 ? STEER : 0,
    yaw: turn < 0 ? STEER : turn > 0 ? -STEER : 0
  }
}

/** One of the stick's bytes halved, rounded toward zero as the handler
 * rounds it (0x4947FB..0x494831). */
const half = (byte: StickByte): number => Math.trunc(byte / 2)

/**
 * What the stick does to the missile in one frame (`weapons/missiles.md`,
 * `frontend/analog-input.md`; 0x4948FB..0x494938): the pitch takes **+Y/2**
 * and the yaw **−X/2**, so back on the stick (Y +127) noses it up by 63 and
 * full right (X +127) turns it right by 63 — the keys' senses, in proportion,
 * as fast as a key at full push. A byte of 0 turns nothing: the exe skips the
 * call (0x4948FB, 0x49491A).
 */
export function stickTurn(stick: StickBytes): { pitch: number; yaw: number } {
  const [x, y] = stick
  return { pitch: half(y), yaw: 0 - half(x) }
}

/** What the player's hands are on, as the missile reads them each frame. */
export interface GuidedInput {
  /** The walk keys' axes, as the control set hands them over
   * (lib/game/controls.ts). */
  walk: Intent['walk']
  turn: Intent['turn']
  /** Whether any of the four walk keys is down, a pair that cancels
   * included — the input word's bits 0xF (`Intent['walkKeys']`). */
  walkKeys: Intent['walkKeys']
  /** This pass's stick bytes, `[game+0x444]` (lib/game/stick.ts). */
  stick: StickBytes
}

/** The handler's whole steer (0x494888..0x494938): the keys while any walk
 * key is down — and then the stick is not read at all, even when the keys
 * cancel (0x4948EE) — else the stick. */
export const flyTurn = (input: GuidedInput): { pitch: number; yaw: number } =>
  input.walkKeys ? padTurn(input.walk, input.turn) : stickTurn(input.stick)

/** Hands off everything: what a launch, a reset and a fresh missile start
 * from. */
const LET_GO: GuidedInput = { walk: 0, turn: 0, walkKeys: false, stick: STILL_STICK }

export interface GuidedWorld extends BlastWorld {
  query: TerrainQuery
  /** The map's boxes and its crates: touching one is a contact like any
   * other (0x438481; lib/game/bodyTouch.ts, `bodyMet`). */
  obstacles: Bodies['obstacles']
  crates: Bodies['crates']
  canopies?: Bodies['canopies']
  /** Who is out of the world while its shot leaves, and what brings it back
   * (lib/game/launchHold.ts). Optional the way `canopies` is: with none, a shot meets its
   * shooter from the first. */
  holds?: Pick<LaunchHolds, 'raise' | 'touched' | 'reached' | 'setOff' | 'passes'>
  /** Whatever is buried under a landing, set off as any projectile's landing
   * sets it off (0x437A50, lib/game/mines.ts). */
  mines: Pick<Mines, 'tread'>
  /** The battle's own stream: the fuse's jitter is drawn from it. */
  random: Random
  /** Where the hand is: the missile leaves from beside it. */
  pose: Pose
  /** Every OTHER projectile's body, flying or lying, each its own kind's
   * collider where it is (lib/game/projectileBody.ts): touching one sets it
   * off (0x438481, lib/game/bodyTouch.ts `shellTouching`). */
  shells: () => readonly ProjectileBody[]
  /** Told of one that leaves, ahead of its muzzle's effect, which stands behind it in the
   * world's list (lib/game/projectileEffects.ts). Optional the way `canopies` is. */
  made?: () => void
}

/** The missile in the air. Game space; velocities are distances a frame. */
interface Missile {
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Its own pitch (up-positive) and yaw (forward `(cos a, sin a)`), whole
   * 4096ths — `[+0x90]` and `[+0x94]`. */
  pitch: number
  yaw: number
  /** The velocity its latest frame moved it by — the one the frame before
   * set — or, before its first frame, the launch's, which that frame will
   * move it by. What its nose is turned to (lib/game/flightFacing.ts). */
  mx: number
  my: number
  mz: number
  /** The state timer, counted up first thing every frame (0x436944). */
  timer: number
  /** The frames of flight it has, `[+0xB8]`. */
  fuse: number
  /** Who fired it, for the kills it makes and its launch hold. */
  by: Pig['id']
  /** State 6: a blast's sweep has reached it (0x438481, from the next
   * frame's pump) or its fuse has run out (0x436AB0..0x436AC4). Either way
   * the next frame's physics moves it once more and the update's state 6
   * arm finishes it there (0x43614C): it bursts (`lastMove`). */
  ending: boolean
  /** Its sink, once water has put it out — null before
   * (lib/game/waterSink.ts). */
  sink: Sink | null
}

export interface GuidedState {
  missile: {
    x: number
    y: number
    z: number
    vx: number
    vy: number
    vz: number
    /** The velocity its latest frame moved it by (`Missile.mx`): while a
     * key turns it, one frame's turn behind `vx`, `vy`, `vz`. */
    mx: number
    my: number
    mz: number
    pitch: number
    yaw: number
    timer: number
    fuse: number
    /** Water has put it out and it is going down: out of the world, so
     * nothing touches it (lib/game/waterSink.ts). */
    sinking: boolean
    /** Its model's alpha, 0..255 (lib/game/sinkFade.ts). */
    alpha: number
  } | null
}

export interface Guided {
  /** Fire one from beside the pig's hand at `aim` (the sights' angle, 4096ths) along
   * its heading. False while one is still up, or when the hand cannot be
   * posed. */
  launch(pig: Pig, aim: number): boolean
  /** The walk keys and the stick as they are now — what the next frames turn
   * it by (`flyTurn`). */
  steer(input: GuidedInput): void
  /** A fresh FIRE press: it goes off where it is. True when there was one to
   * set off — state 4 is never 0 or 6, so the hand-detonate's entry lets it
   * through from its first frame (0x435BB3..0x435BCD); one a blast has
   * reached, or whose fuse has run out, is in state 6 and is turned away
   * there, to burst at the next frame anyway. */
  detonate(): boolean
  /** A blast went off: its one sweep, which reaches the missile in flight
   * (lib/game/blastSweep.ts) and sets it off. */
  blasted(sweep: Sweep): void
  /** Whether one is in the air, or going down in the water — every sinking
   * frame raises the world's wait (0x435F97, lib/game/waterSink.ts). What
   * the turn waits on. */
  live(): boolean
  update(delta: number): void
  state(): GuidedState
  /** A turn handed over, or a warp: the missile is dropped where it is. */
  reset(): void
}

export function createGuided(world: GuidedWorld, emit: Emit): Guided {
  let missile: Missile | null = null
  /** The keys and the stick, as last handed over. */
  let held: GuidedInput = LET_GO
  /** The seconds since the launch, and how many frames of them have been stepped
   * (lib/game/frameClock.ts). */
  let flown = 0
  let stepped = 0

  /** Set it going along its own angles at the launch speed — the physics'
   * set-velocity routine, every frame of state 4 (0x436AAB). The body is born
   * with gravity (row +0x24 = 1) and nothing removes it, but the integrator
   * takes the position from the velocity before the force is added, and the
   * velocity is set again the next frame: the pull never shows. */
  const aim = (one: Missile): void => {
    const pitch = (one.pitch * 2 * Math.PI) / ANGLE_UNITS
    const yaw = (one.yaw * 2 * Math.PI) / ANGLE_UNITS
    const flat = Math.cos(pitch) * LAUNCH_SPEED
    one.vx = Math.cos(yaw) * flat
    one.vy = -Math.sin(pitch) * LAUNCH_SPEED
    one.vz = Math.sin(yaw) * flat
  }

  /** The destructor, kind 34's arm (0x433133): effect 0x48 with the row's
   * range, force and damage, on its own centre made whole
   * (lib/game/burstPoint.ts, 0x432862..0x4328A8). */
  const blow = (one: Missile): void => {
    missile = null
    const at = burstPoint(one)
    burst(
      at,
      { damage: GUIDED_DAMAGE, reach: blastReach(GUIDED_BLAST), effect: GUIDED_EFFECT_ID, force: GUIDED_FORCE },
      world,
      emit,
      one.by
    )
    emit({ kind: 'detonated', at, projectile: GUIDED_KIND, damage: GUIDED_DAMAGE })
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
   * but the water turns it to state 6 — the row's a2 of 3 is the whole test,
   * in both handlers (0x437F37, 0x438481). True when it has ended.
   */
  const touch = (one: Missile, from: Point, way: FrameWay): boolean => {
    const { query } = world
    // Row +0x1C's low byte is 3, and the water arm douses 3 whatever the speed
    // (0x437CBC, lib/game/waterContact.ts): out, with no burst. The douse
    // stops it dead where it touched, on the line (0x4A9EE0), and sets the
    // sink going (0x437D3B) — every kind the arm takes sinks, the update's one
    // kind test before the sink belonging to the height clamp
    // (`weapons/jetpack-doused.md` § The pack sinks and is gone, 0x435F6E).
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
    const ground = query.height(one.x, one.z)
    if (one.y >= ground) {
      one.y = ground
      if (world.mines.tread(one.x, one.z, TrippedBy.Round)) {
        emit({ kind: 'mineTripped', at: { x: one.x, y: ground, z: one.z } })
      }
      hit(one)
      return true
    }
    // The firer is out of the world for the launch hold its fire arm sets
    // (0x47AB14, 0x47AB1E; lib/game/launchHold.ts), and a body like any other
    // after it (`weapons/missiles.md`).
    const body = guidedBody(one)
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

  /** The pad's turn of its angles, this frame (0x494888..0x494938). */
  const padTurns = (one: Missile): void => {
    const turn = flyTurn(held)
    if (turn.pitch !== 0) one.pitch = pitchBy(one.pitch, turn.pitch)
    if (turn.yaw !== 0) one.yaw = yawBy(one.yaw, turn.yaw)
  }

  /**
   * One exe frame of a missile the water has put out. The pad still turns
   * its angles: the handler steers the shot parked on the pig whenever its
   * `[+0xA2]` is 3 (0x494829, 0x494872; `weapons/missiles/pad-steering.md`),
   * and the douse leaves that byte (`weapons/fire/water-douse.md` § While it
   * sinks, the douse's writes). Nothing else of the flight runs: the update's
   * sink arm returns before the state machine (0x435F8E..0x43600C), so its
   * velocity is never set again, its nose is not turned to a movement, and
   * its timer and fuse stand. It goes down, and after its 25 frames it is
   * gone with no burst (lib/game/waterSink.ts).
   */
  const sinkStep = (one: Missile, sink: Sink): void => {
    padTurns(one)
    if (sinkFor(one, sink, FRAME_SECONDS)) missile = null
  }

  /**
   * One exe frame: the pad, the physics step and what it meets, then state 4
   * and its fuse.
   * The order is the exe's frame (`weapons/fire/projectile-pose.md` § The
   * order within a frame): the game logic first (0x47FB35), where the pad
   * turns the angles (0x494888..0x4948E9); then the world step (0x47FBD4),
   * whose physics (0x4A8945) moves it by the velocity it HAS — the one the
   * last frame's state 4 set — before the update's state 4 sets it along the
   * angles just turned (0x436AAB). So a turn first shows in the next frame's
   * movement. The fuse is state 4's last test (0x436AB0), after the move: it
   * sets state 6 and returns (0x436AC4), and the walk keeps the missile
   * (0x4A8985 deletes on `[+0x31]`, which only state 6's arm sets), so it
   * bursts on the next frame, after that frame's move (`ending`).
   */
  const step = (one: Missile): void => {
    one.timer += 1
    padTurns(one)
    // The integrator, in pieces no longer than a lob's so a frame of 249
    // cannot carry it through a pig or a wall (lib/game/lobs.ts, `LOB_STEP`).
    one.mx = one.vx
    one.my = one.vy
    one.mz = one.vz
    const pieces = Math.max(1, Math.ceil(LAUNCH_SPEED / LOB_STEP))
    const began = { x: one.x, y: one.y, z: one.z }
    for (let piece = 0; piece < pieces; piece++) {
      const from = { x: one.x, y: one.y, z: one.z }
      one.x += one.vx / pieces
      one.y += one.vy / pieces
      one.z += one.vz / pieces
      if (touch(one, from, { from: began, ended: piece === pieces - 1 })) return
    }
    aim(one)
    // The fuse (0x436AB0..0x436AC4): state 6.
    if (one.timer > one.fuse) one.ending = true
  }

  return {
    launch(pig, angle) {
      if (missile) return false
      const born = birthOffset(SKILL.GUIDED_MISSILE)
      const muzzle = muzzleOffset(SKILL.GUIDED_MISSILE)
      if (born === null || muzzle === null) {
        console.warn('guided: skill 16 has no muzzle row')
        return false
      }
      const from: Point | null = world.pose.boneToWorld(pig, HAND_BONE, born)
      const flash: Point | null = world.pose.boneToWorld(pig, HAND_BONE, muzzle)
      if (from === null || flash === null) return false
      missile = {
        x: from.x,
        y: from.y,
        z: from.z,
        vx: 0,
        vy: 0,
        vz: 0,
        mx: 0,
        my: 0,
        mz: 0,
        pitch: wrap(Math.round(angle)),
        yaw: yawOfHeading(pig.heading),
        timer: 0,
        fuse: FUSE_FRAMES + Math.floor(world.random() * (FUSE_JITTER + 1)),
        by: pig.id,
        ending: false,
        sink: null
      }
      // The constructor sets the velocity along the launch angles (0x43238E):
      // what the first frame moves it by.
      aim(missile)
      missile.mx = missile.vx
      missile.my = missile.vy
      missile.mz = missile.vz
      held = LET_GO
      flown = 0
      stepped = 0
      world.holds?.raise(pig)
      emit({ kind: 'fired', skill: SKILL.GUIDED_MISSILE })
      world.made?.()
      // The last thing its shot does (0x47CD88).
      emit({ kind: 'flashed', effect: MuzzleId.Blast, muzzle: { at: flash, heading: pig.heading, aim: angle } })
      return true
    },
    steer(input) {
      held = input
    },
    detonate() {
      // A doused one is passed by: the douse clears `[+0xA3]` (0x437D44), and
      // the press is taken only with it at 1 (0x494839;
      // `weapons/missiles/pad-steering.md`).
      if (!missile || missile.ending || missile.sink !== null) return false
      world.holds?.setOff(missile.by)
      blow(missile)
      return true
    },
    blasted(sweep) {
      // Row 34's a2 of 3 sets it off in any state (0x438481), after the push
      // the sweep has already added (`strike`). Not one the water has put out,
      // which is out of the physics while it sinks (bit 0 of `[body+0x44]`,
      // 0x437D57..0x437D60; the sweep's candidates skip it, 0x406A3F).
      if (missile !== null && missile.sink === null && strike(sweep, missile, guidedBody(missile), world.sight)) {
        missile.ending = true
        world.holds?.reached(missile.by)
      }
    },
    live: () => missile !== null,
    update(delta) {
      if (!missile) return
      flown += delta
      while (missile && stepped < framesFlown(flown)) {
        stepped++
        if (missile.sink !== null) sinkStep(missile, missile.sink)
        else if (missile.ending) {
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
            mx: missile.mx,
            my: missile.my,
            mz: missile.mz,
            pitch: missile.pitch,
            yaw: missile.yaw,
            timer: missile.timer,
            fuse: missile.fuse,
            sinking: missile.sink !== null,
            alpha: sinkAlpha(missile.sink)
          }
        : null
    }),
    reset() {
      missile = null
      held = LET_GO
    }
  }
}
