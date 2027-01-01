// The acting pig's frame-by-frame state machine — walking, swimming,
// jumping, falling, and being wedged in and thrown out of walls. Pure, like
// the rest of lib/game: the battle scene feeds it intents and draws what it
// says; the domain specs (unit/locomotion.spec.ts) drive it directly.
//
// The shape is the original's, function by function:
//
//   walking is KINEMATIC — `TryMove` (0x478ca0) pins the pig to the ground
//   however steep, wall tile or not; only the world edge refuses and only a
//   drop hands over to the physics. A pig pressed into a wall KEEPS WALKING
//   (and climbs the face, at the wall slot's 4 units a frame — `wallSlotStep`)
//   while `UpdateGroundState` (0x46fd50) counts the
//   frames; past 25 the pig update calls `EjectFromWall` (0x46fbd0), which
//   pushes the pig DOWNHILL and up — and turns only a MAD one (see `eject`); past
//   250, which only a pig in the air with its feet down can reach, it is
//   crushed (lib/game/wedge.ts). The elastic wall material only
//   ever acts on a FALLING pig — a landing where `Map::IsBlocked` says yes
//   is refused, so a body in a wall bounces until it is out or ejected.
//
// Derivations and addresses: movement/notes.md.

import {
  BOUNCE_CUTOFF,
  EJECT_CUTOFF,
  EJECT_PITCH,
  FRAME_SECONDS,
  FREE,
  JUMP_COOLDOWN_SECONDS,
  easeBounciness,
  fromExeSpeed
} from './ballistics'
import type { Bounciness, Velocity } from './ballistics'
import { beginFrame, spent } from './airStep'
import type { AirFrame } from './airStep'
import { FALL_SPEED_FACTOR, WALK_BACK_REQUEST, WALK_REQUEST, step, walkBackSpeed, walkSpeed } from './movement'
import { groundWithin } from './nothingUnder'
import { MODEL_SCALE } from './scale'
import { WORLD_LIMIT } from './terrain'
import { BODY_OVER_FEET } from './aiGround'
import type { TerrainQuery } from './terrain'
import { Effort } from './exertion'
import { KickOff, WaterArm, bounceKick, skipsOffWater, waterSkipKick } from './landing'
import { looksUp, sweepFlight } from './flightContact'
import { liftClear } from './liftClear'
import { approachOf } from './approach'
import type { Approach } from './approach'
import { NO_OBSTACLES, STANDING_ON } from './obstacles'
import type { Obstruction, Roof } from './obstacles'
import { MetKind, contactPair, respondToStill, touched } from './pigContact'
import { pigOnGround } from './pigGround'
import type { PigOnGround } from './pigGround'
import type { Point } from './pose'
import { NO_STREAM, exeRand } from './random'
import type { Rand, Random } from './random'
import { GRUNT_WALK_GRANT } from './walkGrant'
import { createStepMemory, forgetSide, keptFoot, sidestep } from './sidestep'
import type { StepMemory } from './sidestep'
import { Way, underWay } from './stride'
import type { Stride } from './stride'
import { halveSpin, spinTurn } from './spin'
import type { Spin } from './spin'
import type { WalkGrant } from './walkGrant'
import { countWedge, crushed, ejectDue, setWedge } from './wedge'
import type { WedgeCount } from './wedge'

/**
 * Swimming is a CAP, not a fraction of walking: `Pig::Walk`'s water branch
 * clamps the step to 16 units a logic frame forwards (0x46ade8) and -16
 * backwards (0x46aec8) whatever the grant scaled it to, so every pig swims
 * at one speed. The branch is taken on tile type 4 or 11 with `IsInWater`
 * agreeing — the same per-texel verdict the rest of the water reads.
 */
export const SWIM_SPEED = fromExeSpeed(16)
/**
 * What a WOUND does to the forward stride, by band (`woundBand`,
 * lib/game/health.ts): `Pig::Walk` scales the step it just computed —
 * over 25 points untouched, over 10 ×2/3, at or under 10 ×1/3 (0x46AD38,
 * exact fractions where the exe truncates integer thirds). FORWARD ONLY:
 * the health block is jumped over for a negative request (0x46AD21), and
 * it runs before the water and wall caps, so the swim is never slowed —
 * which the cap's own placement here reproduces, `speed` picking the swim
 * before it ever looks at the wound.
 */
export const WOUND_SPEED = [1, 2 / 3, 1 / 3] as const
/**
 * A held turn key's request to `Pig::Turn`, 4096ths of a circle a frame: the
 * accumulator's cap 0x20 (0x492BF5), passed negated for the left key and as
 * it is for the right (0x492C46, 0x492C8D). A turn of 1 in the remake's
 * intent is this much; the stick asks for less (lib/game/stickDrive.ts).
 */
export const TURN_REQUEST = 0x20
/**
 * Turning, radians a second. The input handler ramps an accumulator at
 * pig+0x304 by 4 a frame up to a cap of 0x20 (0x4929de sets the step,
 * 0x492bf5 the cap) and `Pig::Turn` (0x46af30) scales it by nothing, so the
 * top rate is 32/4096 of a circle a logic frame — 84 degrees a second. The
 * ramp itself is not modelled: eight frames to reach the cap is a tenth of
 * a second, and holding a key past that is the whole of turning.
 */
export const TURN_SPEED = ((TURN_REQUEST / 4096) * 2 * Math.PI) / FRAME_SECONDS
/**
 * How deep a swimming pig sits below the surface (game Y-down: +down).
 *
 * EYEWORK — nothing in the exe has been read for it — and it was set at 280
 * before the models were found to be drawn at HALF size (`MODEL_SCALE`). A pig
 * is 320 tall, so 280 put it under to the eyebrows, which is what play saw:
 * "свин начал тонуть больше чем надо". Halved with the model, it leaves the
 * top half clear — head and shoulders.
 */
export const SWIM_SINK = 140

/**
 * JUMPING, game Y-down: negative velocity is upward.
 *
 * `TryJump` only raises an intent bit; the launch is in the walking
 * dispatcher (0x46c199), and it is VERTICAL — pitch 0x400 of 0x1000, at
 * `|nDist|/2 + 0x30` a frame. So a standing hop leaves at 48 and a running
 * one at 74, and neither carries any forward speed out of the ground.
 *
 * The way along is a SECOND impulse: the pig update adds 0x30 a frame along the
 * heading the launch kept (`LocomotionState.jumpHeading`) when its count of the fall
 * comes to 3 (0x46e92f..0x46e958). That delay is what gives the original's jump its
 * shape — up first, then out. The two launches below are counted apart
 * (`PUSH_AFTER_RUNNING`, `PUSH_AFTER_STANDING`).
 *
 * **The wind-up belongs to a STANDING jump only.** The dispatcher branches on
 * the walking step it was handed (0x46c220): a pig with `nDist > 0` — moving
 * FORWARD — goes straight to `StartFalling` and is in the air on that frame,
 * and everything else (still, or backing away, so `nDist <= 0`) gets clip 8
 * with a repeat count of 1 and leaves when it runs out (0x46e8e2). So a
 * run-up does not crouch; a hop from standing does. The count is LOOPS, not
 * frames: the exe only decrements it where the clip's own cursor wraps
 * (0x46e27f..0x46e2cb).
 *
 * The branch asks the WALL SLOT too: its bit, 0x10 of the movement byte
 * `[pig+0x318]` (0x46ae2c, `movement/walk-speed.md`), makes a forward step crouch
 * (0x46c224). No jump meets it: the slot is for a pig whose own point is in a wall,
 * and there `TryJump` refuses.
 *
 * **`JUMP_RISE` was the remake's own, and play has taken it back out.** It
 * damped the launch by √½ on the argument that a model drawn at half size
 * against ground that did not shrink with it turned the same hop into twice the
 * pig's height. Play says the opposite — "прыжёк не долетел — может высота ниже
 * чем должна быть?" — and the measurement agrees with play: damped, a running
 * jump was a feeble thing to look at against a grunt 325 tall; at the exe's own
 * 0x30 it rises 262 and carries 493 (docs/facts/movement.md). The premise was wrong
 * somewhere, and an invented number loses to what the game looks like.
 *
 * It stays as a named 1 rather than being deleted, because the argument is
 * worth keeping next to the number: if a hop ever reads too big again, this is
 * the knob, and NOT the exe's 0x30 or the gravity underneath it.
 */
export const JUMP_RISE = 1
export const JUMP_SPEED = fromExeSpeed(0x30) * JUMP_RISE
export const JUMP_PUSH = fromExeSpeed(0x30)
/**
 * What a plain fall's count, the exe's `[pig+0x20C]`, stands at as it leaves the
 * ground. The count is the pig's update's, after the world's step (0x4A8945), one a
 * frame flown (0x46E92F..0x46E938).
 *
 * A STANDING jump is launched in the update's switch on the state, which it then leaves
 * (0x46E8FA, 0x46E8FF): it is counted first after its first frame.
 */
export const COUNTED_STANDING = 0
/** A RUNNING one is launched before that switch (0x46C22F, inside 0x46D55C and
 * 0x46D734), which finds it falling in the same update (0x46DCD5..0x46DCE4) and counts
 * it before it has flown; a walk off an edge starts in the same place (0x46B969). */
export const COUNTED_RUNNING = 1
/** The push goes on when the count comes to 3 (0x46E93E): how long each launch flies
 * before it. */
export const PUSH_AFTER_STANDING = (3 - COUNTED_STANDING) * FRAME_SECONDS
export const PUSH_AFTER_RUNNING = (3 - COUNTED_RUNNING) * FRAME_SECONDS
/**
 * How long the wind-up holds: one pass of clip 8, which is 14 keyframes of
 * `Chars/mcap.mad`.
 *
 * Counted at the rate the clips are DRAWN at (`three/clips.ts`, a flat 25)
 * rather than at the logic rate, because the whole point of the wind-up is
 * that the pig leaves the ground on the frame the crouch finishes on screen.
 * The exe has no such split — a clip's frames are its logic frames — so this
 * is where the remake's flat playback rate shows through.
 */
export const JUMP_WINDUP_FRAMES = 14
export const JUMP_WINDUP = JUMP_WINDUP_FRAMES / 25
/**
 * How long the get-up holds after a landing: one pass of clip 10, 11 frames.
 *
 * And it is CANCELLED the moment the pig is driven, which is the other half
 * of the same rule. `Pig::Land` sets the clip and nothing guards it; the
 * run-cycle picker (0x46c476..0x46c52e, in `Pig::UpdateMovement`) simply asks
 * for a movement clip whenever the pig has a step to take, and the request
 * starts it over. At a standstill it asks for nothing, so the get-up plays
 * out. Land running and the run cycle replaces it on the very next frame.
 */
export const GET_UP_FRAMES = 11
export const GET_UP = GET_UP_FRAMES / 25
/** The launch, for a pig whose walking step this frame is `stride`. */
export const jumpVelocity = (stride: number): number =>
  -(JUMP_SPEED + (Math.abs(stride) / 2) * JUMP_RISE)
/** The eject's launch speed: the exe's 0x20 per logic frame. */
export const EJECT_SPEED = fromExeSpeed(0x20)
/**
 * How far over its feet an OBJECT's top can be and still be stepped onto: the
 * step-up's whole allowance (exe 0x4bd33c = 128, probed downward in 32s from
 * y + 128, `movement/step.md`). The ground has no such limit, a wall tile's
 * included: the step-up is reached only by hitting an object (0x478e78).
 */
export const WALL_CLIMB = 128
/**
 * The step in the WALL SLOT, exe units a frame: `Pig::Walk` caps it at 4 and
 * zeroes a backward one (0x46acdc..0x46acf3, `movement/walls.md`), and the slot
 * skips the class scale and the wound (`test al,al / jne` at 0x46ad09) — so 4
 * for every pig the player drives, whatever its class or health, and the
 * computer's smaller request (1..64, `movement/walk-speed.md`) when it is under
 * 4. A zero step leaves `Pig::Walk` with no bit raised and no slot written
 * (`test ebx,ebx / jle` at 0x46ae14): the pig stands. The walk home goes
 * through the same branch; it cannot be wedged (0x46FF91), so the crawl is all
 * a wall ring costs it.
 */
export const wallSlotStep = (walk: Intent['walk']): number =>
  walk <= 0 ? 0 : Math.min(walk * WALK_REQUEST, WALL_SLOT_CAP)
/** The wall slot's cap: `mov ebx,4` at 0x46acee. */
export const WALL_SLOT_CAP = 4
/**
 * How far the Scramble's cursor goes for a unit walked: `cursor += step ·
 * [pig+0x84] / 4` (0x46C55F..0x46C573, `movement/clips.md`), where a frame at
 * rate 1 adds `[pig+0x84]`, one keyframe (`damage/dying-body.md`, 0x440E64..
 * 0x440E71). So the slot's step over 4 of the clip's own rate: the capped 4 is
 * the flat rate exactly, and a smaller step plays the legs slower. The exe's
 * `sar` truncates to a 4096th of the clip, which this does not.
 */
export const scrambleRate = (step: number): number => step / SCRAMBLE_STRIDE
/** The Scramble's D: `sar eax,2` at 0x46c570. */
export const SCRAMBLE_STRIDE = 4
/**
 * How near the landscape the feet are DOWN: `0x479b30` sets `[pig+0x382]` while
 * the body is under `Pig::GetGroundY` plus 0x20 (`add edi,20h` at 0x479b9f,
 * `jge` at 0x479bac) — the pig's resting height, so the feet within 32 of the
 * ground. A deck holds them off it, and so does the air.
 */
export const FEET_DOWN = 0x20
/**
 * Where the air puts the acting pig that passes the line, on either axis: 12256,
 * stilled (0x46D5B8, 0x46D5FB, 0x46D6C9, 0x46D710, each followed by 0x4A9EE0).
 */
export const AIR_HOLD = 12256

/**
 * The line's height, as the exe reads it: the body's height, `BODY_OVER_FEET`
 * over the soles and up-positive, made whole by
 * `ftol` 0x4AE390 and compared as a signed 16-bit word (`cmp ax`). Every
 * height test of the line reads it so: the air's hold (0x46D638, 0x46D67C), the
 * box's (0x46CDA0, 0x46CDCC) and the bound's (0x46CF68, 0x46CF94).
 */
export const heightWord = (soles: number): number =>
  ((Math.trunc(BODY_OVER_FEET - soles) & 0xffff) ^ 0x8000) - 0x8000

/** Under this word the air puts the acting pig at `AIR_LOW_HOLD` (`cmp ax,0xC568`,
 * 0x46D638)… */
export const AIR_LOW = -15000
/** …−14968, the float 0xC669E000 (0x46D63E). */
export const AIR_LOW_HOLD = -14968
/** Over this word it is put at `AIR_HIGH_HOLD` (`cmp ax,0x7FFE`, 0x46D67C)… */
export const AIR_HIGH = 0x7ffe
/** …32734, the float 0x46FFBC00 (0x46D682). */
export const AIR_HIGH_HOLD = 32734

/**
 * MCAP clip indices — and WHICH the exe plays where, taken from every call
 * site of its play function (0x471ef0) rather than from the names:
 * `StartFalling` (0x4707f0) plays 9, the eject path (0x470c70) plays 38, and
 * the impact handler (0x470d10) plays 39.
 *
 * The call sites are the whole authority here, and PARACHUTE is what shows
 * why: the exe's own debug name table calls clip 58 "Parachuting" and the
 * exe parachutes with 82. Run the skeleton forward and 82 is the
 * hands-above-the-shoulders hang while 58 ranks 92nd of 93 for it — the name
 * table simply stops before the clips the code reaches
 * (parachute/notes.md).
 */
export const ANIM = {
  RUN: 0,
  /**
   * The HURT run cycles — clips 1 and 2, picked by ABSOLUTE health at
   * 0x46C4A5 in `Pig::UpdateMovement`: over 25 points clip 0, over 10 clip
   * 1 ("Run cycle (wounded)"), at or under 10 clip 2 ("more wounded"). The
   * same bands scale the stride (`WOUND_SPEED`). `runCycle` picks.
   */
  RUN_WOUNDED: 1,
  RUN_HURT: 2,
  WALK_BACK: 3,
  TURN: 4,
  SWIM: 5,
  /** The jump's wind-up, played ONCE before the pig leaves the ground —
   * the exe launches on the frame it runs out (0x46c254 sets it, 0x46e8e2
   * calls `StartFalling`). 14 frames. */
  JUMP_START: 8,
  /** Falling, and what a cut parachute wears too (exe 0x4678f0). */
  JUMP_MIDDLE: 9,
  /** Getting up off a landing, played ONCE — what BOTH the ordinary landing
   * (0x470944) and the parachute's (0x4717f5) ask for, each with a repeat
   * count of 1. 11 frames. */
  LAND: 10,
  /** The walk in a wall: the run-cycle picker answers bit 0x10 of the
   * movement byte with this clip (0x46c49a..0x46c511), the bit `Pig::Walk`
   * raises with the step in the wall slot (0x46ae2c; `inWallSlot` below). It
   * is no property of the ground: `movement/clips.md`. */
  SCRAMBLE: 11,
  IDLE: 27,
  /** Thrown out of a wall — what `0x470c70` plays, and the only thing that
   * does. Ordinary falling is JUMP_MIDDLE; the impact handler plays BOUNCE. */
  EJECTED: 38,
  BOUNCE: 39,
  /**
   * What a body DEAD BUT NOT YET DYING wears — the exe's state 6: "DEAD,
   * corpse still in the world", whose arm (0x46f4ef) writes no position,
   * rides the physics body, and dresses it in clip 0x1D while it still
   * slides (`weapons/fire.md`, the `[pig+0x2EC]` read). The name table calls
   * 29 "Very Wounded", and it sits below the tail's +24 drift, so for once
   * the name is the clip. The dying clip proper starts only once the corpse
   * is marked (lib/game/corpses.ts).
   */
  WOUNDED: 29,
  /**
   * Falling over dead — SEVENTEEN of them, rolled per death
   * (lib/game/corpses.ts).
   *
   * The exe's own pick is READ now (2026-08-23, disassembled at the state
   * 6 → 7 edge): `[pig+0x36C] = rand() % 0x11 + 0x39` at 0x46f86a — a
   * random one of clips 0x39..0x49, 57 through 73. The three the name
   * table calls "Dying #1..#3" (47..49 plus the tail's +24 drift = 71..73,
   * confirmed by the skeleton survey: each starts standing and ends flat)
   * are only the TAIL of the range; the fourteen before them are unnamed
   * in the table and unsurveyed here — the exe's word is what puts them
   * in. NOT 47/48/49 raw: forward kinematics says those never leave a
   * standing pose.
   */
  DEATHS: [57, 58, 59, 60, 61, 62, 63, 64, 65, 66, 67, 68, 69, 70, 71, 72, 73] as const,
  /** Going under — 74: "Drowning" is named 50, and 50 + the same +24 drift
   * is 74, the ONE clip in the archive that starts lying down and carries
   * the root 648 units straight DOWN over ~2.8 s. The measurement and the
   * name agree from both ends. Play rules a death in the water wears it and
   * bursts at the bottom (lib/game/corpses.ts). */
  DROWNING: 74,
  /** Hanging under a canopy — the level's opening drop (lib/game/parachute). */
  PARACHUTE: 82,
  /** Let go by a SPECIAL OPS airship: `Pig::DropFromAirship` puts clip 80 on
   * (0x471680) and the pig wears it until it first touches something, where
   * the flying state takes over (0x477287..0x477299,
   * `objects/airship.md`). */
  AIRLIFT_DROP: 80
} as const

/** The clips 0x470160 answers swimming for: 5, 6 and 0x4A (0x470171..0x470185;
 * `ai/fire.md` § 1. Swimming). */
const SWIM_CLIPS: ReadonlySet<number> = new Set([5, 6, 0x4a])
/** Whether a worn clip is one of them; the bind pose (null) is not. */
export const swimClip = (index: number | null): boolean => index !== null && SWIM_CLIPS.has(index)

export interface Airborne {
  vx: number
  vy: number
  vz: number
  /** Riding out an impact rather than jumping. */
  bouncing: boolean
  /** Seconds of flight until the jump's push along (`PUSH_AFTER_RUNNING`,
   * `PUSH_AFTER_STANDING`), or null when there is none left to spend. Only a jump
   * sets it; a fall off a ledge keeps its walking speed instead and an eject was
   * already launched outward. */
  pushIn: number | null
  /** Thrown out of a wall — wears the EJECTED clip until it lands. */
  ejected?: boolean
  /**
   * Whether this flight has already HIT something. It is what tells the two
   * impact clips apart: 38 is the body FLYING (the exe puts a struck pig
   * through 0x470c70 and that arm asks for it, 0x470cf5) and 39 is "Bouncing
   * on B-Hind", which the IMPACT handler plays (0x478AC4) — so a pig is
   * flying until the ground says otherwise and bouncing after.
   *
   * Play, 2026-08-25: "в полёте нет анимации полёта — как стояли, так и
   * летят." The bounce clip was worn for the whole arc, launch included, and
   * a body rolling on its behind through the air reads as no animation at
   * all.
   */
  touched?: boolean
  /**
   * The exe's count of a plain fall, `[pig+0x20C]`: it starts by the launch
   * (`COUNTED_STANDING`, `COUNTED_RUNNING`; absent, it is an edge's) and goes up
   * by one at the end of every frame flown. Past `FLY_PAST` the fall has become
   * FLYING, which is the exe's own conversion (0x46e95d: `+0x1fd` turned into
   * `+0x21c`, the yelp, clip 38) — and only a FLYING body is hurt by the
   * ground (lib/game/falling.ts).
   */
  counted?: number
  /**
   * Born from a THROW — a blast's, a melee's, a bullet's knockdown — so
   * FLYING from its first frame: every fling path in the exe enters through
   * 0x470c70, which is the flying state's own door. A jump or a step-off
   * leaves it unset and stays harmless until the 25 frames are up.
   */
  hurled?: boolean
  /**
   * Sent off out of something it stood in (0x47DCB9, 0x47DDBC) with its own update of the
   * world update already behind it, and not yet moved: the first frame moves a pig still
   * STANDING, and only the update after it makes it FLYING (0x4A8945, 0x46D1C6..0x46D1EE,
   * `turns/shove-out.md`). So what that frame meets answers its speed and asks no handler:
   * no thud, no kick, no settle, and its own pair stays (0x476D51..0x477373, 0x477898).
   * Gone when the frame is over. A pig whose update is still to come flies from its first
   * frame, and has none of this (lib/game/battle/dropAndShove.ts, `ShovedFrom`).
   */
  shoved?: boolean
  /**
   * Let go by a SPECIAL OPS airship (`Pig::DropFromAirship`, 0x471640): the
   * exe's `[pig+0x224]`, which the landscape callback sends down the FLYING
   * branch like a throw (0x477179) — so it is `hurled` too — and which wears
   * clip 80 until that first contact turns it into the flying state proper
   * (0x477287..0x477299).
   */
  dropped?: boolean
  /**
   * Launched while still getting up from an earlier flight (`afterFlight`): the
   * exe's `[pig+0x21D]`, which the settle raises (0x471517), the end of the
   * get-up clears (0x46EB27) and a throw leaves as it is (0x470C88..0x470CEE).
   * Such a pig is thrown off the first head it meets, however fast it meets it
   * (0x4777F3, lib/game/battle/pigMeeting.ts).
   */
  gettingUp?: boolean
  /**
   * The exe's frame this flight is in (lib/game/airStep.ts), absent between two of
   * them: the velocity above is then the one the next begins with. While it is there
   * the pig moves along its line, and the velocity is what the frame ends on.
   */
  frame?: AirFrame
}

/** Set the velocity of a flight under way from outside it: the frame it was in is
 * over, and the next begins with this. For a throw. A touch, which comes again every
 * frame, is `knock`: the ground is asked at a frame's end, and a flight whose every
 * frame is cut short never lands on it. */
export function redirect(flight: Airborne, { vx, vy, vz }: Pick<Airborne, 'vx' | 'vy' | 'vz'>): void {
  Object.assign(flight, { vx, vy, vz, frame: undefined })
}

/** …and what a TOUCH leaves it with: the frame goes on to its end, the rest of its line
 * turned by as much as the velocity is. */
export function knock(flight: Airborne, { x, y, z }: Velocity): void {
  const { frame } = flight
  if (frame !== undefined) {
    frame.x += x - flight.vx
    frame.y += y - flight.vy
    frame.z += z - flight.vz
  }
  Object.assign(flight, { vx: x, vy: y, vz: z })
}

export interface Intent {
  /** -1 back, 0 stop, 1 forward. */
  walk: number
  /** -1 left, 0 stop, 1 right — a held key's `TURN_REQUEST`, or a share of
   * it from the stick (lib/game/stickDrive.ts). */
  turn: number
  jump: boolean
}

/** One contact of a flight: `LocomotionState.impact`. */
interface Impact {
  speed: number
  flying: boolean
  onObject: boolean
  surface: number
}

export interface LocomotionState extends WedgeCount {
  x: number
  z: number
  /** The FEET's game-space height: the ground when settled (plus the swim
   * sink in water), integrated freely while airborne. */
  y: number
  heading: number
  /**
   * The SPIN a blast gave it, the exe's `[pig+0x220]` (lib/game/spin.ts): added
   * to `heading` every frame the flight is FLYING (0x46EACA), halved by every
   * contact in flight (0x47725C, 0x4776DF), zeroed by the settle (0x471600).
   * It lives on the state rather than on `airborne` because it outlasts a
   * flight's velocity: a second throw replaces that and keeps this, and the
   * wall's eject throws the pig on without settling it.
   */
  spin: Spin
  airborne: Airborne | null
  /**
   * What the pig remembers of its steps into objects (lib/game/sidestep.ts): the
   * PIG's own (`Pig.steps`), handed in by whoever steps it, for it outlasts a turn.
   * A state nobody hands one starts with a new pig's.
   */
  steps: StepMemory
  /** Seconds before the pig may jump again (exe: 15 frames of recharge). */
  jumpReadyIn: number
  /** Seconds before a landing may be heard or raise dust again: the exe's
   * `[pig+0x1b2]` gate, kept as a countdown (lib/game/landing.ts). */
  thudQuiet: number
  /**
   * Seconds left of the jump's wind-up, or 0 when there is none. A pig in
   * the crouch is committed: it neither walks nor turns, and it leaves the
   * ground on the frame this runs out — which is what the exe does, calling
   * `StartFalling` when the clip's repeat count is spent (0x46e8e2).
   */
  windUp: number
  /**
   * The way of the step a jump was asked on, -1 back or 1 forward, while the pig takes
   * that step; null otherwise, and for a jump from a stand, which has none. The walk
   * comes before the launch in the exe's frame (0x46B6B9, 0x46C199), so the pig is
   * driven the whole frame by this, whatever is held, and launched behind it.
   */
  jumpBehind: Intent['walk'] | null
  /** The walking step the wind-up was entered on: the launch is faster the
   * faster the pig was going, and by then it is no longer moving. */
  windUpStride: number
  /** The way the last jump's push goes, the exe's `[pig+0x204]`: the facing at the end
   * of the step it was asked on, turned by half a circle when the pig was backing (0x46C1FE..0x46C21A). Kept from
   * there to the push (0x46E94B), whatever the pig faces by then. */
  jumpHeading: number
  /** Seconds left of the landing's get-up. Driving cancels it outright. */
  getUp: number
  /** Whether that get-up is a FLIGHT's, the settle's `[pig+0x21D]` (0x471517),
   * and not a plain landing's, `[pig+0x1FE]` (0x47094E). Read only while `getUp`
   * runs (`caughtGettingUp`). */
  afterFlight: boolean
  /**
   * Whether `clip` is an EVENT rather than a state — the wind-up or the
   * get-up — so a renderer plays it through once instead of looping it.
   * Everything else here is a state the pig is in for as long as it is in it.
   */
  commit: boolean
  /** Eases toward slippery-and-bouncy while wedged (lib/game/ballistics). */
  bounciness: Bounciness
  /** Which clip this frame wants on the pig. */
  clip: number
  /** How fast that clip's cursor runs this frame, against the clip's own rate:
   * the Scramble's goes by the distance (`scrambleRate`), every other clip is
   * played at 1. */
  clipRate: number
  /**
   * Whether the pig is IN the water, which is not the same question as whether
   * there is water under it: a pig on a bridge is over the ditch and not in it.
   *
   * It lives here because two other domains were asking the LANDSCAPE instead
   * and both got it wrong at the edge of CAMP's bridge — the sound played a
   * splash the moment the deck crossed the water line, and the camera dropped
   * its subject by SWIM_SINK and lurched. One number, and the picture and the
   * bank read the same one.
   */
  swimming: boolean
  /**
   * The wound band — 0 sound, 1 hobbled, 2 crippled (`woundBand`,
   * lib/game/health.ts) — WRITTEN BY THE DRIVER each frame, because this
   * state knows no pig. It scales the forward stride (`WOUND_SPEED`), picks
   * the hurt run cycles, and at 2 stands an UNARMED pig in the wounded
   * stance; what madness skips of it is `loose`'s. All read out of the exe
   * 2026-08-24 (0x46AD38 / 0x46C4A5 / 0x472040 test 8).
   */
  wounded: 0 | 1 | 2
  /**
   * The pig's WALK GRANT — the sixteenths of the request its legs cover, its
   * record's (`walkGrantFor`, lib/game/walkGrant.ts; the exe's `[pig+0x3BC]`,
   * copied in by the pig constructor at 0x466AE8 / 0x466AFF). Written by the
   * driver beside `wounded`, because this state knows no pig; a state nobody
   * drives carries a grunt's. It scales the walk both ways (`walkSpeed`,
   * `walkBackSpeed`) and, through the stride, the running jump and the fall
   * off an edge; the swim's cap swallows it.
   */
  walkGrant: WalkGrant
  /**
   * Whether a weapon is DRAWN — the idle picker's test 3 precedes its
   * health test 8, so an armed pig stands its ordinary stand at any health.
   * Written by the driver beside `wounded`.
   */
  armed: boolean
  /**
   * Whether the pig is WINDED, 250 and up on its exertion counter — the idle
   * picker's test 9, which stands it in clip 29 like test 8 (0x472210,
   * `anim/idle.md`). Test 3 precedes both, so `armed` still wins. Written by
   * the driver beside `wounded` (lib/game/exertion.ts, `winded`).
   */
  winded: boolean
  /**
   * The step this state's legs took, as the bit `Pig::Walk` raises in the
   * movement byte (0x46adfe..0x46af18): the water or the wall slot, forward,
   * back, or none; forward tells the wounded run cycles apart. Written by every
   * grounded walk; whoever owns the PIG spends it on the exertion counter and
   * lowers it again, as the pig update spends the byte (lib/game/exertion.ts) —
   * this state knows no pig.
   */
  effort: Effort
  /**
   * The GROUND CONTACT this frame made, or null — the full arrival speed
   * (the exe's `[hit+0x14]`, the length of the relative velocity), whether
   * the body was FLYING when it hit, whether what it hit was an OBJECT's top
   * rather than the landscape, and the tile under it, in the tile's own alphabet.
   * The exe's handler takes that second question as its first argument: 1 from
   * the landscape (0x4772b7), 0 from an object (0x4777de). `fly` writes one per
   * non-water contact, `updateLocomotion` clears it at the top of every frame,
   * and whoever owns the PIG turns it into damage and the landing's ladder
   * (lib/game/falling.ts, lib/game/landing.ts): this state knows no pig, the same
   * split as `wounded`.
   */
  impact: Impact | null
  /**
   * The second contact of a frame that met an object's top AND the landscape, or null:
   * the object's own call, after the landscape has answered and left the pig FLYING
   * (0x4776C5..0x4777E2). Its speed is the same arrival, `approach` the class the
   * object's damage is behind (0x4776EA). Written, read and cleared as `impact` is.
   */
  topImpact: (Impact & { approach: Approach }) | null
  /**
   * The WATER ARM a flying contact took this frame, or null: the impact
   * handler's arm for the landscape on a wet tile (0x470d8a..0x470fc7), which
   * leaves before every rung of the ladder and so makes no `impact`. `fly`
   * writes it, `updateLocomotion` clears it at the top of every frame, and
   * whoever owns the PIG answers it with the sound and the spray
   * (lib/game/landing.ts `answerWater`).
   */
  waterArm: WaterArm | null
  /**
   * Where the flight met the LANDSCAPE this step, or null: the end of the exe's frame,
   * whose tile the contact is judged by (0x476D62, 0x47103C). The pig may have flown the
   * rest of the step already. Cleared with `impact`.
   */
  touchedGround: { x: number; z: number } | null
  /**
   * The step `TryMove` was asked for this update, or null: where its one sweep that tells
   * what it meets is made, the whole step on at the feet's height (0x478DEE, 0x478E73;
   * `movement/walk-contacts.md`), and whether the pig was refused it (the answer 1,
   * 0x46B8B9). None while a frame's step is under way, and none for a step with the way
   * free, which meets nothing (0x46B3E3..0x46B52C). Cleared with `impact`; whoever owns
   * the PIG tells what stands there (lib/game/battle/homeThrow.ts).
   */
  tried: (Point & { refused: boolean }) | null
  /**
   * Whether the line holds this pig: the exe's one gate on every ±0x3000 test of
   * a pig's own move, "the acting pig, and the mode is not 13"
   * (`terrain/boundary.md`). True for the pig being driven; a blow on it ends its
   * turn at once, so the battle writes false there (lib/game/battle/listeners.ts)
   * and at the end of any turn, and a state built for anybody else carries false.
   */
  heldAtLimit: boolean
  /**
   * The exe's state 2, the walk home (lib/game/walkHome.ts). It cannot be wedged
   * (0x46FF91), so it crawls through a wall to the other side. An object is
   * `TryMove`'s as it is for anybody: step up, sidestep, and only then refused,
   * which is what ends the walk (0x46B8CC).
   */
  goingHome: boolean
  /**
   * Whether the pig is mad AND released: the madness timer up and the canister
   * that set it finished (`[pig+0x3AE] > 0` and `[pig+0x3B0] == 1`,
   * `weapons/gas.md`; lib/game/madness.ts `loose`). Three places ask it:
   *
   * - the stride, which skips the wound's cut (0x46AD25, `forwardSpeed`);
   * - the run cycle's PICK, which takes the healthy one (0x46C4AF, `runCycle`);
   * - a throw out of a wall, which turns the pig to face it: the eject's one
   *   write of the facing (0x46FC85..0x46FCAB, `movement/flight-spin.md`); a
   *   sane pig keeps its own.
   *
   * Written by whoever owns the PIG before each step — the madness's run for its
   * legs and the acting pig's (lib/game/madRun.ts), the walk home for its own
   * (lib/game/walkHome.ts), the tumbles for every other flight
   * (lib/game/tumble.ts) — because this state knows no pig.
   */
  loose: boolean
}

/**
 * Where the feet rest at (x, z). On land, the ground. In water, the pig
 * FLOATS: the swim sink hangs off the water SURFACE (`TerrainQuery.surface`,
 * the remake's per-region level), not off the seabed — a dip in the
 * seabed must not drag a swimming pig down with it. The exe stands it on the
 * bed instead: #793.
 */
export const restingY = (query: TerrainQuery, x: number, z: number): number =>
  query.isWater(x, z) ? query.surface(x, z) + SWIM_SINK : query.height(x, z)

/**
 * Whether a pig with its FEET here is in the water — asked of a pig that is not
 * being driven, and every bit as careful as `swimming` above.
 *
 * There is water under CAMP's bridge and under every one of ISLAND's spans, and
 * a pig on the deck is not in it. The driven pig settles that by asking the
 * obstacles (`standing`); anything else has only its own position, and that is
 * enough: a swimming pig's feet are AT the waterline by `restingY`, and a deck
 * holds them above it (game space is Y-DOWN, so above is a smaller y).
 *
 * Play found the missing half of this the hard way — "кончился ход, я провалился
 * на мосту в текстуры", which is what happens when a pig standing on a bridge is
 * taken for one that needs swimming to shore (lib/game/walkHome.ts).
 */
export const inWater = (query: TerrainQuery, x: number, z: number, footY: number): boolean =>
  query.isWater(x, z) && footY >= query.surface(x, z)

/**
 * What a pig is ALREADY standing on, for the state that is about to be built
 * around it: where its feet are, and the world to ask about them.
 *
 * Optional because most of what builds a locomotion state has no such
 * knowledge — a warp names a spot and nothing else — and the answer without it
 * is the landscape's, which is what it always was.
 */
export interface Footing {
  /** The feet, game Y-DOWN — the pig's own current height. */
  y: number
  obstruction: Obstruction
  /** What it remembers of its steps, for a pig that may be off the ground on a height it
   * keeps (lib/game/sidestep.ts): with none it is on something. */
  steps?: StepMemory
}

/**
 * Where the feet rest when the pig is ALREADY somewhere: the surface it is
 * standing on where that is an object, and `restingY` otherwise.
 *
 * `standOn` with no reach answers about tops at or below the feet, so the one
 * that comes back LEVEL with them is what is holding the pig up — the same test
 * `standing` makes once a frame. Anything else (a deck far below, an object the
 * pig is falling past) is not what it is on, and the landscape answers.
 */
const footingY = (
  query: TerrainQuery,
  x: number,
  z: number,
  footing: Footing | undefined
): number | null => {
  if (!footing) return null
  const on = footing.obstruction.standOn(x, z, footing.y, 0)
  return on !== null && Math.abs(on - footing.y) < STANDING_ON ? on : null
}

export function createLocomotion(
  query: TerrainQuery,
  x: number,
  z: number,
  heading: number,
  footing?: Footing
): LocomotionState {
  // **A TURN STARTING ON A BRIDGE used to begin by falling off it.** This state
  // is built fresh for every turn (lib/game/battle.ts `focus`), and it asked the
  // LANDSCAPE where the pig's feet were — which under CAMP's deck is the ditch
  // floor 650 units down. The beat at the top of the turn hid it, because the
  // scene draws the pig out of its own position while "press any key" is up and
  // out of THIS while the turn is played; the first frame the player drove, the
  // pig was written back to the ground under the bridge. Play: "если начинаю ход
  // на мосту — нажимаю любую кнопку и он проваливается."
  //
  // The frame-by-frame walk had the rule already (`ground` measures its step-up
  // from the feet and finds the deck within the envelope); it was only ever the
  // FIRST frame that had nothing to measure from.
  //
  // …and one a slide beside a slope left off the ground is still at that height.
  const steps = footing?.steps ?? createStepMemory()
  const foot = footing === undefined ? null : keptFoot(steps, { x, y: footing.y, z })
  const y =
    foot === null ? (footingY(query, x, z, footing) ?? restingY(query, x, z)) : keptY(query, x, z, foot)
  return {
    x,
    z,
    y,
    heading,
    spin: 0,
    airborne: null,
    // The wedge count (lib/game/wedge.ts): frames in blocked ground
    // (`Map::IsBlocked` at its own feet) with its feet down, the exe's
    // `[pig+0x388]`.
    wedgedFrames: 0,
    wedgeCarry: 0,
    steps,
    jumpReadyIn: 0,
    thudQuiet: 0,
    windUp: 0,
    jumpBehind: null,
    windUpStride: 0,
    jumpHeading: heading,
    getUp: 0,
    afterFlight: false,
    commit: false,
    bounciness: FREE,
    clip: ANIM.IDLE,
    clipRate: 1,
    // …and a pig on a deck over water is not in the water, on the frame the
    // turn starts as much as on any other (`inWater`, and the whole of the bug
    // above is this question asked in a second place).
    swimming: foot === null ? inWater(query, x, z, y) : wades(query, x, z, foot),
    wounded: 0,
    walkGrant: GRUNT_WALK_GRANT,
    armed: false,
    winded: false,
    effort: Effort.Still,
    impact: null,
    topImpact: null,
    waterArm: null,
    touchedGround: null,
    tried: null,
    heldAtLimit: true,
    goingHome: false,
    loose: false
  }
}

/**
 * A state that can be put back later, with nothing shared with the original.
 *
 * There is one thing in the game that has to remember a footing rather than
 * work one out again — a pig going into a building (lib/game/indoors.ts).
 * Rebuilding one is not the same answer as keeping one: `createLocomotion`
 * runs `standOn` from the y it is handed, and a pig that walked in from
 * anything RAISED gets whatever that spot resolves to now. Measured on CAMP's
 * shelter: from the ground the rebuild gives the ground back, but from the
 * box's own top it gives the box top back — so the answer depends on a number
 * the door has, and it should use the one it has.
 *
 * The nested pieces are copied too, or the stored footing would follow
 * whatever the live one did next.
 */
export const copyLocomotion = (state: LocomotionState): LocomotionState => ({
  ...state,
  airborne: state.airborne
    ? { ...state.airborne, frame: state.airborne.frame ? { ...state.airborne.frame } : undefined }
    : null,
  bounciness: { ...state.bounciness },
  steps: { ...state.steps },
  impact: state.impact ? { ...state.impact } : null,
  topImpact: state.topImpact ? { ...state.topImpact } : null
})

/**
 * One frame. Mutates `state`; `delta` is the frame's seconds.
 *
 * `obstruction` is everything that is not the landscape — the map's objects
 * and the other pigs. It defaults to nothing in the way, which is what the
 * domain specs about terrain want and what a map whose objects failed to
 * load falls back to.
 *
 * `look` is what a walk's look ahead meets (`wayIsFree`), where that is more than stops
 * its step: the pigs it already stands in, which `withPigs` leaves out of the step's.
 *
 * `random` is the battle's stream: a flying pig's contact with a wall tile draws off
 * it (`bounceKick`, lib/game/landing.ts), and nothing else here does. Legs that only
 * walk, and hand a flight on in the step it begins, need none (lib/game/walkHome.ts,
 * lib/game/madRun.ts).
 */
export function updateLocomotion(
  state: LocomotionState,
  query: TerrainQuery,
  intent: Intent,
  delta: number,
  obstruction: Obstruction = NO_OBSTACLES,
  random: Random = NO_STREAM,
  look: Obstruction = obstruction
): void {
  // Last frame's contact has been read by now or never will be
  // (lib/game/falling.ts runs off it each frame).
  state.impact = null
  state.topImpact = null
  state.waterArm = null
  state.touchedGround = null
  state.tried = null
  // Every clip plays at its own rate unless this frame's walk says otherwise.
  state.clipRate = 1
  // Turning on the spot works in every grounded state; the air steers
  // nothing (`UpdateMovement` returns at once on state 5), and neither does
  // a pig already crouched to jump.
  if (intent.turn !== 0 && state.airborne === null && state.windUp <= 0) {
    state.heading += intent.turn * TURN_SPEED * delta
  }

  if (state.airborne) {
    // Thrown off its step, it has no jump behind it.
    state.jumpBehind = null
    fly(state, query, obstruction, delta, exeRand(random))
  } else {
    ground(state, query, { step: obstruction, look }, intent, delta)
  }

  state.jumpReadyIn = Math.max(0, state.jumpReadyIn - delta)
  state.thudQuiet = Math.max(0, state.thudQuiet - delta)

  // Wedged is about where the pig IS — the original asks `Map::IsBlocked`
  // once a frame at its own feet — and nothing else. Nothing refuses the
  // step in the first place, so there is no shoving to detect.
  //
  // Except that a pig on a WALKWAY is not in the ground it happens to be
  // over. CAMP's second bridge crosses tiles the map flags as wall — the
  // plateau's own edge — so a pig standing on the deck was wedged from the
  // moment it got there, and the counter threw it off after 25 frames. What
  // it is standing on decides (lib/game/obstacles.ts).
  // …and the walk home is never wedged: `UpdateGroundState` sends state 2 to
  // 0x46FF91, which zeroes the counter (the test at 0x46FE24).
  // …and the clock runs only with the FEET DOWN: the routine asks
  // `Map::IsBlocked` only while `[pig+0x382]` is 1 (0x46fe0b) and zeroes the
  // count otherwise (0x470149). A pig high in the air is off the clock; one
  // skimming a wall tile is on it.
  const wedged = !state.goingHome && wedgedAt(query, obstruction, state.x, state.y, state.z)
  countWedge(state, wedged, delta)
  if (wedged) {
    // The pig update's ladder, in its own order (0x46d79e..0x46d8b9): past 250
    // frames the pig is CRUSHED (`crushed`, lib/game/wedge.ts; whoever owns the pig kills
    // it, lib/game/crush.ts), and only under that is it thrown out past 25 —
    // and never in the air: the eject is skipped in state 5 (`cmp [esi+2ech],5`
    // at 0x46d8ae), which every flight is. That gate is the one way the count
    // climbs past 25 at all.
    if (!crushed(state) && state.airborne === null && ejectDue(state)) {
      eject(state, query)
    }
  }
  state.bounciness = easeBounciness(state.bounciness, wedged, state.airborne === null, delta)
}

/** Whether the feet at (x, y, z) are DOWN (`FEET_DOWN`): the landscape's,
 * game Y-down, so how far they are above it is the ground's height less theirs. */
export const feetDownAt = (query: TerrainQuery, x: number, y: number, z: number): boolean =>
  query.height(x, z) - y < FEET_DOWN

/** Whether a pig at `at` has its feet UP because a slide beside a slope left it 32 or
 * more over the ground (`StepMemory.keptAt`, lib/game/sidestep.ts). */
export const heldOffGround = (query: TerrainQuery, steps: StepMemory, at: Point): boolean => {
  const foot = keptFoot(steps, at)
  return foot !== null && !feetDownAt(query, at.x, foot, at.z)
}

/** Whether a pig that keeps its feet at `foot` is in the water: feet DOWN on a wet tile
 * (0x46AD7A, 0x46C39B; `anim/standing-arm.md`). */
const wades = (query: TerrainQuery, x: number, z: number, foot: number): boolean =>
  query.isWater(x, z) && feetDownAt(query, x, foot, z)

/** The game's height for it: floating like any swimmer in the water, at its own else. */
const keptY = (query: TerrainQuery, x: number, z: number, foot: number): number =>
  wades(query, x, z, foot) ? restingY(query, x, z) : foot

/**
 * Whether a pig whose feet are at (x, y, z) is WEDGED: its own point in blocked
 * ground (`Map::IsBlocked`, 0x46fe8a) with its feet down (`[pig+0x382]`,
 * 0x46fe0b), and not standing on a walkway or an object over it
 * (lib/game/obstacles.ts). What the wedge count counts (lib/game/wedge.ts).
 */
export const wedgedAt = (query: TerrainQuery, obstruction: Obstruction, x: number, y: number, z: number): boolean =>
  feetDownAt(query, x, y, z) && !query.walkable(x, z) && !standsOn(obstruction, x, y, z)

/**
 * How long a plain fall stays harmless: the exe's conversion counter — past a
 * count of 25 (`cmp [esi+0x20c],0x19` at 0x46e95d) the fall becomes FLYING,
 * yelp, clip 38, damage-eligible. That is 25 frames flown off a run or an edge and
 * 26 from a standing jump, whose counts start apart (`COUNTED_RUNNING`).
 */
export const FLY_PAST = 25

/** The count up to which the ground lands no plain fall: `Pig::Land` is left out while it
 * is 2 or less (0x4770DD), so a pig is lifted off a hillside it goes up but keeps its
 * jump. */
const LANDS_PAST = 2

/**
 * Whether this flight is in the exe's FLYING state, the one the ground answers
 * through the impact handler (0x470d10) and can hurt (lib/game/falling.ts):
 * thrown, ejected, or a plain fall past the conversion (0x46e95d).
 */
export const isFlying = (a: Airborne): boolean =>
  a.hurled === true || a.ejected === true || (a.counted ?? COUNTED_RUNNING) > FLY_PAST

/** Whether a throw now catches this pig getting up from an earlier flight, or in a
 * flight that began so (`Airborne.gettingUp`). */
export const caughtGettingUp = ({ airborne, getUp, afterFlight }: LocomotionState): boolean =>
  airborne !== null ? airborne.gettingUp === true : getUp > 0 && afterFlight

/** A body stilled in the air (0x4A9EE0): it falls from rest, from the next frame on. */
function stillInAir(a: Airborne, frame: AirFrame): void {
  Object.assign(a, { vx: 0, vy: 0, vz: 0 })
  Object.assign(frame, { x: 0, y: 0, z: 0 })
}

/**
 * Where this stretch of a flight ends, the world line's half of it.
 *
 * **HELD** (the acting pig, not in mode 13): past ±0x3000 on either axis it is put
 * at ±12256 and stilled, and falls from there (0x46D5B2..0x46D721).
 *
 * **NOT HELD**: nothing stops it. No pig but the acting one is ever held, and the
 * blow that throws the acting one has ended its turn (`terrain/boundary.md`).
 * What happens past ±0x3DFF is the pig's per-frame update's, not the flight's
 * (0x46CF10, lib/game/walkHome.ts).
 */
function flightStep(state: LocomotionState, a: Airborne, frame: AirFrame, delta: number): { x: number; z: number } {
  const x = state.x + frame.x * delta
  const z = state.z + frame.z * delta
  if (!state.heldAtLimit) return { x, z }
  if (Math.abs(x) <= WORLD_LIMIT && Math.abs(z) <= WORLD_LIMIT) return { x, z }
  const hold = (at: number): number => (Math.abs(at) > WORLD_LIMIT ? Math.sign(at) * AIR_HOLD : at)
  stillInAir(a, frame)
  return { x: hold(x), z: hold(z) }
}

/**
 * …and its height half (0x46D638..0x46D693): the body's height read as the word
 * the exe compares (`heightWord`), under −15000 is put at −14968 and over 0x7FFE
 * at 32734, stilled the same way (0x4A9EE0). Being a word, a body that climbs
 * past 32767 reads under −15000 and is put at −14968, under the map
 * (docs/facts/exe-fixes.md).
 */
function heightHold(state: LocomotionState, a: Airborne, frame: AirFrame, y: number): number {
  if (!state.heldAtLimit) return y
  const word = heightWord(y)
  const put = word < AIR_LOW ? AIR_LOW_HOLD : word > AIR_HIGH ? AIR_HIGH_HOLD : null
  if (put === null) return y
  stillInAir(a, frame)
  // The soles under a body put at that height.
  return BODY_OVER_FEET - put
}

/**
 * A flight off the sides it has met (lib/game/flightContact.ts), each answered
 * by the pig body's own response with the pair of what it belongs to: a
 * building's, or the pig's own squared for anything at rest (slots 8, 9 and 10,
 * 0x411CC2..0x411D1F, 0x412070, 0x411652..0x4116AF). The object does not move.
 *
 * A side is not a landing: the gate 0x479AD0 refuses a face that does not look
 * up (0x479B04..0x479B1A), so the impact handler never hears of it — no clip 39,
 * no thud, and no settle however slow it was.
 *
 * Every contact halves the spin (0x4776D2..0x4776DF) and, of a FLYING pig, steps
 * its own pair as an object does, with no test of the map (`Pig::OnHit`'s FLYING
 * arm, 0x477718..0x47777A).
 *
 * The rest of the frame's line goes on along the face and not into it: in the exe the
 * new velocity moves the body from its next frame on.
 */
function bounceOff(state: LocomotionState, a: Airborne, frame: AirFrame, sides: readonly Roof[], flying: boolean): void {
  for (const { normal, building } of sides) {
    const pair = contactPair(state.bounciness, { kind: building ? MetKind.Building : MetKind.Resting })
    const hit = respondToStill({ x: a.vx, y: a.vy, z: a.vz }, normal, pair)
    a.vx = hit.x
    a.vy = hit.y
    a.vz = hit.z
    const into = Math.min(0, frame.x * normal.x + frame.y * normal.y + frame.z * normal.z)
    frame.x -= normal.x * into
    frame.y -= normal.y * into
    frame.z -= normal.z * into
    state.spin = halveSpin(state.spin)
    if (flying) state.bounciness = touched(state.bounciness, false)
  }
}

/**
 * A whole frame flown: the pig's update counts it, and that follows the world's step
 * (0x46E92F..0x46E958, 0x4A8945). The jump's push goes on then, at the running one's
 * second frame and the standing one's third, so it moves the pig in the next.
 */
function countFrame(state: LocomotionState, a: Airborne): void {
  a.counted = (a.counted ?? COUNTED_RUNNING) + 1
  if (a.pushIn === null) return
  a.pushIn -= FRAME_SECONDS
  if (!spent(a.pushIn)) return
  a.vx += Math.sin(state.jumpHeading) * JUMP_PUSH
  a.vz += Math.cos(state.jumpHeading) * JUMP_PUSH
  a.pushIn = null
}

/** Momentum carries; gravity does the rest. */
function fly(
  state: LocomotionState,
  query: TerrainQuery,
  obstruction: Obstruction,
  delta: number,
  rand: Rand
): void {
  const a = state.airborne as Airborne
  // Nothing in the air is in the water, whatever is under it.
  state.swimming = false
  const flying = isFlying(a)
  // FLYING until it has hit something, BOUNCING after (`Airborne.touched`);
  // an eject is FLYING too, until the ground's bounce arm puts on 39 like any
  // other's (0x471320, `movement/flight-clip.md`) — and a long plain fall
  // wears the same clip 38 from the conversion on, which is the exe's own
  // dressing for it (0x470cf5).
  state.clip =
    a.dropped === true && !a.touched
      ? ANIM.AIRLIFT_DROP
      : (flying && !a.touched) || (a.bouncing && !a.touched)
        ? ANIM.EJECTED
        : a.bouncing
          ? ANIM.BOUNCE
          : ANIM.JUMP_MIDDLE
  // Flight clips cycle; only the landing below commits to one.
  state.commit = false
  // …and a FLYING pig turns by its spin, every frame of the flight
  // (`movement/flight-spin.md`, 0x46EA9F..0x46EADC). Only the flying arm reads
  // it: a plain fall is another arm and leaves past it (0x46E9AD), and the
  // airship's drop is not flying until its first touch (0x477287..0x477299).
  if (flying && !(a.dropped === true && !a.touched)) state.heading += spinTurn(state.spin, delta)
  // The exe's frames inside this step, a stretch of each. A step has one `impact`, so
  // after a contact it goes on only as far as no other can come.
  let left = delta
  let answered = false
  while (!spent(left) && state.airborne !== null && !(answered && spent(FRAME_SECONDS - left))) {
    const now: Airborne = state.airborne
    // Asked a frame at a time: the count turns a plain fall into FLYING between two.
    const flies = isFlying(now) && now.shoved !== true
    const frame = (now.frame ??= beginFrame(now))
    const stretch = Math.min(left, frame.seconds)
    left -= stretch
    frame.seconds -= stretch
    const under = flyStretch(state, query, obstruction, now, frame, stretch, flies)
    if (!spent(frame.seconds)) continue
    now.frame = undefined
    if (now.shoved === true) {
      now.shoved = false
      if (under !== null && under.ground !== null) state.touchedGround = { x: state.x, z: state.z }
      if (under !== null) knock(now, offUnder(state, now, under))
      countFrame(state, now)
      continue
    }
    // The contact comes before the pig's update (0x4A8955, 0x4A8982), and one that is
    // down is not counted.
    if (under !== null && under.ground !== null && !flies && justOff(now)) {
      state.touchedGround = { x: state.x, z: state.z }
      knock(now, offUnder(state, now, under))
      under.ground = null
    }
    if (under === null || (under.roof === null && under.ground === null)) {
      countFrame(state, now)
      continue
    }
    touchDown(state, query, now, under, flies, rand)
    if (under.roof !== null && under.ground !== null && flies) thenOnTop(state, query, now, under.roof, under.onTop)
    answered = true
  }
}

/** Whether a plain fall has only just begun, so that the ground does not land it. */
const justOff = (a: Airborne): boolean => (a.counted ?? COUNTED_RUNNING) <= LANDS_PAST

/**
 * The pig body's own responses off what is under it, a top and then the ground, as the
 * sweep has them (slots 8 to 10; 0x410CAF..0x410D2A, the landscape last, 0x4076C5): each
 * writes nothing to a pig already on its way out of what it met.
 *
 * What the contact met, and its pair (`movement/pig-contact.md`): the landscape with the
 * tile's own, or 0.01 / 0.99 on a wall's, both at the contact (lib/game/pigGround.ts); a
 * building's top with the building's 0.6 / 0.4; anything else in this world is at rest and
 * met with the pig's own pair, squared.
 */
function offUnder(state: LocomotionState, a: Airborne, { roof, ground }: Under): Velocity {
  const arrived = { x: a.vx, y: a.vy, z: a.vz }
  const kind = roof !== null && roof.building ? MetKind.Building : MetKind.Resting
  const left = roof === null ? arrived : respondToStill(arrived, roof.normal, contactPair(state.bounciness, { kind }))
  if (ground === null) return left
  return respondToStill(left, ground.normal, contactPair(state.bounciness, { kind: MetKind.Ground, material: ground.material }))
}

/** The flight thrown back off the ground, or off a top: the new velocity is the next
 * frame's. */
const offGround = (a: Airborne, { x, y, z }: Velocity): Airborne => ({
  ...a,
  vx: x,
  vy: y,
  vz: z,
  bouncing: true,
  touched: true
})

/** What a pig in the air has met under it: an object's top, the ground, or both at once,
 * never neither. */
interface Under {
  roof: Roof | null
  ground: PigOnGround | null
  /** Where the feet are put if it is the top's contact that stops the pig. */
  onTop: number
}

/**
 * A stretch of one frame's line, and what it runs into on the way. What it is down on
 * comes back, or null in the clear: the exe asks that at the frame's end alone, after
 * the whole move (0x4167E8, 0x416896), so what comes back earlier is not answered and
 * the pig is only held up on it. A line that is over the ground again by then has
 * touched nothing.
 *
 * An object's top is met coming down; the ground with the box's corners, whichever way the
 * pig is going (lib/game/pigGround.ts), and under a deck's end too.
 */
function flyStretch(
  state: LocomotionState,
  query: TerrainQuery,
  obstruction: Obstruction,
  a: Airborne,
  frame: AirFrame,
  seconds: number,
  flying: boolean
): Under | null {
  const to = flightStep(state, a, frame, seconds)
  // A body in the air is STILL A BODY: the world step sweeps it where the
  // integration left it and answers what it met (0x416896, 0x4168B6), so the
  // velocity an object is met with is the frame's last. Across first, then up: what
  // only the way up closes on is left to it, or a pig thrown off the ground inside a tall
  // thing would close on its underside where it stood (0x402610 looks where the step
  // ended). A slope it is leaving is closed on by the way across alone, and is not met.
  const along = a.vy < 0 ? { ...a, vy: 0 } : a
  const across = sweepFlight({ x: state.x, y: state.y, z: state.z }, { x: to.x, y: state.y, z: to.z }, a, obstruction, along)
  state.x = across.at.x
  state.z = across.at.z
  bounceOff(state, a, frame, across.sides, flying)
  let y = state.y + frame.y * seconds
  const held = heightHold(state, a, frame, y)
  if (held !== y) {
    // The hold is the pig's own update's, past the frame's contacts (0x4A8945, 0x4A8982):
    // it may leave a pig under the map, for the next frame to lift.
    state.y = held
    frame.under = 0
    return null
  }
  if (y < state.y) {
    const up = sweepFlight({ x: state.x, y: state.y, z: state.z }, { x: state.x, y, z: state.z }, a, obstruction)
    y = up.at.y
    bounceOff(state, a, frame, up.sides, flying)
  }
  // A roof to land on: the highest object top still BELOW the falling pig.
  // `standOn`'s reach is what makes it that — nothing above the feet counts.
  const ground = restingY(query, state.x, state.z)
  // …or the top the step across ran into from under its edge.
  const met = across.top ?? obstruction.roof(state.x, state.z, state.y)
  const roof = met !== null && met.top < ground ? met : null
  if (roof !== null && roof === across.top) frame.onto = true
  const line = y + frame.under
  const sunk = pigOnGround(query, { x: state.x, y: line, z: state.z }, (atX, atZ) => restingY(query, atX, atZ))
  const on = roof !== null && (frame.onto || (a.vy > 0 && line >= roof.top)) ? roof : null
  const lifted = line - (sunk === null ? 0 : sunk.lift)
  state.y = on === null ? lifted : Math.min(lifted, on.top)
  frame.under = Math.max(0, line - state.y)
  if (on === null && sunk === null) return null
  // A pig a top has stopped is lifted clear of all its box is in, from where the step left
  // it, sunk in the top and in the ground both (0x4709E1, 0x4715C2, 0x4798B0). Out of the
  // ground it is put on the top itself.
  const { x, z } = state
  const touching = (footY: number): boolean =>
    obstruction.blocks(x, z, footY, 0) || pigOnGround(query, { x, y: footY, z }, (atX, atZ) => restingY(query, atX, atZ)) !== null
  const onTop = on === null ? state.y : sunk === null ? on.top : liftClear(touching, lifted)
  return { roof: on, ground: sunk, onTop }
}

/**
 * The end of a frame that is down on something: the contact, answered with the speed
 * the frame ends on. A pig thrown back off the ground goes on from where the lift left it;
 * one that stops is put on the ground under its centre, however high its corners held it
 * (0x4709BF, 0x4715A0..0x4715BB).
 *
 * **Down on a top and on the ground at once, the ground is answered first**: the contacts
 * are kept as a stack and the landscape's is the last put on it (0x409D24..0x409D37,
 * 0x4076C5). So a pig that stops at a deck's end with a corner on the bank is put on the
 * ground under the deck, an exe defect (docs/facts/exe-fixes.md). A plain fall the ground
 * does not land yet (`justOff`) comes here with the top alone, and is landed on it.
 */
function touchDown(
  state: LocomotionState,
  query: TerrainQuery,
  a: Airborne,
  under: Under,
  flying: boolean,
  rand: Rand
): void {
  const onObject = under.ground === null
  const rest = onObject ? under.onTop : restingY(query, state.x, state.z)
  if (!onObject) state.touchedGround = { x: state.x, z: state.z }
  // Landing: the pig body's own response against the surface actually hit
  // (lib/game/pigContact.ts) — the normal part comes back at `e` of itself and
  // the friction takes its share off the slide, so a hillside landing keeps
  // most of its speed and goes on down. Wedged pigs come down bouncier than
  // free ones, which is what makes coming off a wall read as a bounce and not
  // a step.
  //
  // Which way down the ladder is the tile under the pig's own centre, whatever tile its
  // corners are in (0x47103C, 0x476D62).
  const blocked = !query.walkable(state.x, state.z)
  // Into the WATER there is no bounce and no getting up: the floor the fall
  // met is the waterline (`restingY`), and a body that has splashed down is
  // swimming from its first frame — play, mission 2: "когда свина сбрасывают
  // в воду - он сначала стоит долю секунды - затем плывёт; позу сразу в
  // плаванье надо", and again 2026-08-26: "когда свин падает в воду - он
  // должен в воде сразу включать анимацию плавания. щас ждётся
  // секунду-две." The wait was the bounce loop below: the arrival test is
  // the FULL speed, the reflection off the BOTTOM's slope (`query.normal`
  // reads the bed, not the sheet) keeps feeding it horizontal, and a
  // blast-thrown pig skimmed the waterline in BOUNCE for 1–1.5 s before the
  // settle ever reached the swim. Water is not a surface to BOUNCE off — the
  // ladder's 25 is never asked there — and the one way off it is the water
  // arm's own skip below, at 120 and coming in flat, which a few contacts
  // wear down under; everything else ends the flight where it touches. The
  // bed the exe's contact meets is the landscape's own (no water line is kept,
  // `weapons/fire/water-one-handler-no-depth.md`), so the skip's response has
  // the bed's normal like any landing. A roof under the feet is not
  // water, whatever the tile says — that is the bridge rule (`inWater`
  // above) — and BLOCKED ground keeps its wall arm whole.
  if (!blocked && !onObject && query.isWater(state.x, state.z)) {
    // A FLYING contact is the impact handler's, and its water arm asks the
    // approach and the speed (0x470ecd..0x470ee1, lib/game/landing.ts): a fast
    // contact that is not plunging SKIPS. A plain fall is `Pig::Land`'s, which
    // has no such arm, and settles like the slow one.
    const arrival = Math.hypot(a.vx, a.vy, a.vz)
    if (flying && skipsOffWater({ x: a.vx, y: a.vy, z: a.vz }, arrival)) {
      // The step's own response off the landscape comes first, the tile's
      // pair with the pig's own (`movement/pig-contact.md`), and the skip's
      // kick, a fifth of the arrival, is ADDED to what it left, straight up
      // (0x470f62..0x470f86, through the add primitive 0x4a9260).
      const hit = offUnder(state, a, under)
      // The landscape callback halves the spin before it asks anything
      // (0x47725c), and steps the pig's pair after the handler whatever the
      // handler did (0x4772c0..0x47736e).
      state.spin = halveSpin(state.spin)
      state.bounciness = touched(state.bounciness, false)
      state.airborne = offGround(a, { ...hit, y: hit.y - waterSkipKick(arrival) })
      // Clip 39, "Bouncing on B-Hind", unless it is on already (0x470f47..0x470f5d).
      state.clip = ANIM.BOUNCE
      state.waterArm = WaterArm.Skip
      return
    }
    state.y = rest
    state.airborne = null
    // The water arm ends in the settle (0x470FC2), whose tail zeroes the spin
    // (0x471600).
    state.spin = 0
    state.swimming = true
    state.getUp = 0
    state.clip = ANIM.SWIM
    state.commit = false
    // …and squeals first, a flying contact only (0x470f90..0x470fb9).
    if (flying) state.waterArm = WaterArm.Settle
    return
  }
  // An object's top alone asks no tile under it (0x470FEE, 0x4711DE).
  const hit = offUnder(state, a, under)
  // The pig's own pair before this touch steps it: the kick reads it, and the
  // step after the handler is the landscape callback's, forked on the wall at
  // the pig's own position (0x4772C0..0x47736E), or the object arm's, which
  // tests no map (0x477718..0x47777A). Every FLYING contact steps it, the
  // settle's and the eject's included: the landscape's step follows the handler
  // whatever the handler did. A settle's is then put back by the snap
  // `easeBounciness` makes. A plain fall's contact is `Pig::Land`'s, which
  // writes the pair back to 0.25 / 0.65 (0x4709E6..0x470A14) — the same snap.
  const own = state.bounciness
  if (flying) state.bounciness = touched(own, !onObject && blocked)
  // The ARRIVAL: the full magnitude, not its vertical part. The exe's impact
  // handler reads `[hit+0x14]`, which the sweep fills with the LENGTH of the
  // relative velocity (0x407a44 -> 0x418310). Every threshold below and in
  // lib/game/landing.ts asks this one number.
  const arrival = Math.hypot(a.vx, a.vy, a.vz)
  // Every contact with the ground in flight HALVES the spin, before the hit is
  // classed — soft or hard, roof or landscape, eject or bounce
  // (0x47724B..0x47725C, 0x4776D2..0x4776DF). A settle below zeroes what is
  // left.
  state.spin = halveSpin(state.spin)
  // THE CONTACT, recorded for whoever owns the pig. Every non-water ground
  // contact makes one, the bounce arm's included: the exe charges a hard bounce
  // per contact (lib/game/falling.ts). Wet water made none above: the exe's
  // water arm returns before the ladder (0x470d8a..0x470fc7) — what it does
  // instead is `waterArm`. A dry point of a water type does make one, and
  // `surface` is what spares it the fall damage (0x47726c..0x477274).
  state.impact = {
    speed: arrival,
    flying,
    onObject,
    surface: query.tileType(state.x, state.z)
  }
  /**
   * A landing is binary in the original, and the test is the ARRIVAL SPEED.
   * The impact handler compares it with 25 a frame (0x4711d8), sends anything
   * at or over that to the bounce at 0x471247 and anything under it to
   * `0x471350`, which zeroes the velocity. So a pig skimming the ground fast and
   * flat keeps bouncing — the solver leaves its slope-parallel speed and the
   * bounce arm only ADDS its upward kick (`0x4a9260` at 0x471305, the add
   * primitive, not the set) — and that chain of low skips IS the roll along
   * the ground play remembers ("ещё и по земле откатывает"). Settling on the
   * NORMAL arrival alone was the bug that ate it: the first touch of a 45°
   * toss reflects the vertical away, the next frame's normal arrival is a
   * crawl, and the settle discarded 700+ units a second of horizontal in one
   * frame — "катится на месте".
   *
   * **BLOCKED ground is never rested on, and its test is the same arrival
   * against a higher bar**: under 50 a frame the handler throws the pig out on
   * the landing frame (0x471045..0x47104d, `movement/landing.md`). Waiting for
   * the wedge counter instead was the hang play saw ("свин висит на склоне"):
   * a knocked-back pig that is not the acting one has its flight record dropped
   * the frame it settles (`tumble.ts`), and the counter never runs for it again.
   * Over the bar it bounces off `WALL_MATERIAL`, keeping its slope-parallel speed
   * until drag has it under, which is what ends the slide play found on CAMP's
   * tile 43,17 ("туда сюда скользит на 1м месте", e2e/002/wedge.spec.ts).
   *
   * **The landscape's contact only**: the eject's test opens by asking the
   * handler's first argument (0x470fee), so a pig coming down on a roof over a
   * blocked tile is on the roof, and takes the fork like any other.
   *
   * **And the FLYING pig's only.** A plain fall or jump comes down through
   * `Pig::Land` (0x470910), which asks no `IsBlocked`: it rests on the wall tile
   * like anywhere else, and the wedge counter throws it out 25 frames later
   * (`movement/landing.md` § A plain landing is another routine).
   */
  if (flying && blocked && !onObject && arrival < EJECT_CUTOFF) {
    const thrown = eject(state, query)
    // The eject does not return out of the handler, and under 50 on blocked
    // ground every way down the ladder ends in the bounce arm: 25 or more at the
    // fork, under it through the second `IsBlocked` (0x4711d8, 0x471231 ->
    // 0x471247). So the kick, at most 6 units a frame, is ADDED to the eject's
    // launch (0x471305), leaning as any off blocked ground, and clip 39 replaces the
    // eject's 38 (0x471320), worn from here on (`Airborne.touched`).
    const kick = bounceKick(arrival, own.restitution, KickOff.Blocked, rand)
    thrown.vx += kick.x
    thrown.vy += kick.y
    thrown.vz += kick.z
    thrown.touched = true
    state.clip = ANIM.BOUNCE
    return
  }
  // A PLAIN fall or jump never bounces: it comes down through `Pig::Land`, which
  // zeroes the velocity whatever the arrival (0x47095c, `movement/landing.md`
  // § A plain landing is another routine). Only a FLYING pig climbs the
  // handler's fork. What `Pig::Land` raises besides — the ring, I_PICKUP and the
  // scuff — is the pig owner's, off `impact` (lib/game/landing.ts `answerPlain`).
  if (flying && arrival >= BOUNCE_CUTOFF) {
    // The kick is the landscape's alone, and leans on a blocked tile
    // (lib/game/landing.ts).
    const off = onObject ? KickOff.Object : blocked ? KickOff.Blocked : KickOff.Free
    const kick = bounceKick(arrival, own.restitution, off, rand)
    state.airborne = offGround(a, { x: hit.x + kick.x, y: hit.y + kick.y, z: hit.z + kick.z })
    return
  }
  comeToRest(state, rest, flying)
}

/** …and then on the top it touched as well, if the ground has left it FLYING: the object's
 * own call of the same handler (0x4776C5..0x4777E2), which charges the arrival again
 * (`topImpact`), kicks nothing, throws nobody out and stops it under 25 whatever the tile,
 * its feet at `onTop`. A face that does not look up charges it and does no more
 * (0x477783). */
function thenOnTop(state: LocomotionState, query: TerrainQuery, a: Airborne, roof: Roof, onTop: number): void {
  if (state.airborne === null) return
  const speed = Math.hypot(a.vx, a.vy, a.vz)
  state.topImpact = {
    speed,
    flying: true,
    onObject: true,
    surface: query.tileType(state.x, state.z),
    approach: approachOf({ x: a.vx, y: a.vy, z: a.vz })
  }
  state.spin = halveSpin(state.spin)
  state.bounciness = touched(state.bounciness, false)
  if (speed < BOUNCE_CUTOFF && looksUp(roof)) comeToRest(state, onTop, true)
}

/** The get-up cut short: another clip has its legs, and nothing waits for it. */
export function dropGetUp(state: LocomotionState): void {
  state.getUp = 0
  state.commit = false
}

/** Down for good, its feet at `y`. */
function comeToRest(state: LocomotionState, y: number, flying: boolean): void {
  state.y = y
  state.airborne = null
  // The settle's tail zeroes the spin (0x471600): the pig stops turning the
  // moment it comes to rest.
  state.spin = 0
  // Down for good, so the pig gets up: clip 10, which is what the landing
  // handler asks for (0x470944) whatever the fall was. It runs down in
  // `ground` and any input throws it away, so a pig that lands running
  // never shows it.
  state.getUp = GET_UP
  state.afterFlight = flying
  state.clip = ANIM.LAND
  state.commit = true
}

/** How fast it goes forward, units a second: the wound's share of its walk — the
 * whole of it for a mad pig released, which skips the cut (0x46AD25) — or the
 * swim's own. */
const forwardSpeed = (state: LocomotionState, swimming: boolean): number =>
  swimming ? SWIM_SPEED : walkSpeed(state.walkGrant) * (state.loose ? 1 : WOUND_SPEED[state.wounded])

/** The run cycle each wound band picks (0x46C4A5..0x46C4FB). */
const RUN_CYCLES = [ANIM.RUN, ANIM.RUN_WOUNDED, ANIM.RUN_HURT] as const

/**
 * The run cycle a forward step wears (0x46C429..0x46C4FB, `movement/walk-speed.md`).
 * The clip already worn is kept while it fits the wound's band, and that test asks
 * no madness of clips 1 and 2 (0x46C452..0x46C474); any other clip is picked anew,
 * and there a mad pig takes the healthy one at any health (0x46C4AF). So a pig that
 * goes mad in a wounded run keeps its limp until it stands, falls or crosses a band.
 */
const runCycle = (state: LocomotionState): number => {
  const byBand = RUN_CYCLES[state.wounded]
  return state.loose && state.clip !== byBand ? ANIM.RUN : byBand
}

/** How fast a walk key moves it, units a second. Backwards is half as fast on
 * land and the same in water, because the exe's clamp lands differently either
 * side of it: -32 scaled by the grant is 26 to 30 walking, and the water cap of
 * 16 swallows both directions whatever the grant. Forward alone carries the
 * wound (`WOUND_SPEED` — backwards and the swim are the exe's own exemptions). */
const stepSpeed = (state: LocomotionState, swimming: boolean, walk: Intent['walk']): number =>
  walk < 0 && !swimming ? walkBackSpeed(state.walkGrant) : forwardSpeed(state, swimming)

/** What is in a walking pig's way: `step` what stops its step, `look` what its look ahead
 * meets. */
interface InTheWay {
  step: Obstruction
  look: Obstruction
}

/** Off the ground by a jump: straight up, faster the faster the pig was going, and along
 * only once `pushIn` is up. */
function leaveGround(state: LocomotionState, pushIn: number, counted: number): void {
  state.airborne = { vy: jumpVelocity(state.windUpStride), vx: 0, vz: 0, bouncing: false, pushIn, counted }
  state.jumpReadyIn = JUMP_COOLDOWN_SECONDS
  state.clip = ANIM.JUMP_MIDDLE
  state.commit = false
}

/**
 * The launch (0x46C199), behind the step the jump was asked on: `walk` is that step's
 * way, 0 for a stand.
 *
 * A pig with forward speed leaves there and then; anything else, standing or backing
 * away, crouches through clip 8 first and leaves when it runs out (the branch at
 * 0x46c220).
 */
function launch(state: LocomotionState, walk: number): void {
  state.jumpBehind = null
  // The way of the push is settled here: backwards for a step below 0, forwards for any
  // other, a stand's included (0x46C1F6..0x46C21A).
  state.jumpHeading = walk < 0 ? state.heading + Math.PI : state.heading
  if (walk > 0) {
    leaveGround(state, PUSH_AFTER_RUNNING, COUNTED_RUNNING)
    return
  }
  state.windUp = JUMP_WINDUP
  state.clip = ANIM.JUMP_START
  state.commit = true
}

/** The jump is off, and `TryJump` has spent its cooldown all the same (0x46AFC0). */
function forgetJump(state: LocomotionState): void {
  state.jumpReadyIn = JUMP_COOLDOWN_SECONDS
  state.jumpBehind = null
}

/** What comes behind the step a jump was asked on: the launch, or the water. A step that
 * ends in it makes the splash and leaves the frame there, from dry ground (0x46BCCA,
 * 0x46BCCF) and off something over it alike (0x46BC87, 0x46BC8C). */
function endJumpStep(state: LocomotionState, query: TerrainQuery, obstruction: Obstruction, walk: number): void {
  if (query.isWater(state.x, state.z) && !feetUpAt(state, query, obstruction)) forgetJump(state)
  else launch(state, walk)
}

/** Walking, swimming, jumping off — the kinematic, pinned-to-ground state. */
function ground(
  state: LocomotionState,
  query: TerrainQuery,
  inTheWay: InTheWay,
  asked: Intent,
  delta: number
): void {
  const obstruction = inTheWay.step
  // A pig asked to jump as it walks takes that frame's step whole, whatever is held since.
  const intent: Intent = state.jumpBehind === null ? asked : { ...asked, walk: state.jumpBehind, jump: false }
  // Whatever keeps the pig from walking below ends the step it was in.
  let ongoing = underWay(state.steps.stride, state, intent.walk)
  state.steps.stride = null
  // The wind-up owns the pig: crouched, going nowhere, and leaving the
  // ground on the frame the crouch is done. Everything below is skipped.
  if (state.windUp > 0) {
    state.windUp -= delta
    state.clip = ANIM.JUMP_START
    state.commit = true
    if (state.windUp > 0) return
    state.windUp = 0
    leaveGround(state, PUSH_AFTER_STANDING, COUNTED_STANDING)
    return
  }
  // Something else moved the pig in the middle of its step: that ends the step, not the
  // jump behind it.
  if (state.jumpBehind !== null && ongoing === null) {
    endJumpStep(state, query, obstruction, state.jumpBehind)
    return
  }

  // The get-up runs down while the pig is left alone and is thrown away the
  // moment it is driven — the picker's clip request simply overwrites the
  // landing's (0x472320), and at a standstill there is no request to make.
  if (state.getUp > 0) {
    state.getUp =
      intent.walk !== 0 || intent.turn !== 0 ? 0 : Math.max(0, state.getUp - delta)
  }
  state.commit = state.getUp > 0

  /** Whether the pig's footing is a WALKWAY rather than the ground, which is
   * what stops the tiles under a bridge counting against the pig. */
  const onWalkway = standing(state, obstruction)
  /** …and whether the feet are UP, `[pig+0x382]` at 0. */
  const feetUp = feetUpAt(state, query, obstruction)
  // A pig on a bridge is not in the water it crosses. ISLAND's spans are all
  // over water, and without this the pig swims along the deck — the swim clip,
  // the 16-a-frame cap and the waterline for a resting height, forty feet up.
  // Nor is one a slide left over it: the swim asks for the feet down (0x46AD7A).
  const swimming = !feetUp && query.isWater(state.x, state.z)
  state.swimming = swimming
  const footY = footOf(state, query, swimming)
  const speed = stepSpeed(state, swimming, intent.walk)

  if (intent.jump && !swimming && state.jumpReadyIn <= 0 && (onWalkway || query.walkable(state.x, state.z))) {
    // A jump is committed, not steered: it goes the way of the step it is asked on, and
    // it lands where that put it. `TryJump` also refuses it from inside a wall — the
    // jump-ladder up a cliff face is the original's own rule, not an invention. And it
    // costs a cooldown.
    //
    // The stride is taken now, because after a crouch the pig is no longer moving.
    state.windUpStride = intent.walk === 0 ? 0 : speed
    if (intent.walk === 0) {
      launch(state, 0)
      return
    }
    // The walk's step comes before the launch in the frame (0x46B6B9, 0x46C199): a whole
    // one, begun here as the frame the jump is asked on is.
    state.jumpBehind = intent.walk
    ongoing = null
  }

  // `Pig::Walk` decides before the step is taken, from where the pig is then.
  const wallSlot =
    intent.walk !== 0 && (ongoing?.slot ?? (!swimming && inWallSlot(state, query, inTheWay.look, feetUp, intent.walk)))
  // The step the slot holds: capped at 4, and 0 backward — and a zero step
  // raises no bit and moves nothing (0x46ae14), so a pig backing into the slot
  // stands, as if nothing drove it.
  const slotStep = wallSlotStep(intent.walk)
  if (intent.walk !== 0 && !(wallSlot && slotStep === 0)) {
    const run = runCycle(state)
    // …and raises one bit for it: the water, then the wall slot, then the
    // direction (0x46adfe, 0x46ae2c, 0x46ae44, 0x46af18). Forward in a wounded
    // cycle costs more, whether or not the step is taken: a refused one goes on to
    // the clip all the same (0x46B8B9..0x46B8CF, 0x46C35C).
    state.effort =
      swimming || wallSlot
        ? Effort.Hard
        : intent.walk < 0
          ? Effort.Back
          : run === ANIM.RUN
            ? Effort.Forward
            : Effort.Limping
    // Straight ahead, as the original walks, a frame's step at a time, each in the pieces
    // the engine's own step cuts it into (lib/game/stride.ts).
    let stride = ongoing
    let left = delta
    while (!spent(left)) {
      stride ??= beginStride(state, query, inTheWay, intent.walk)
      const piece = Math.min(left, stride.seconds)
      left -= piece
      const taken = takePiece(state, query, obstruction, stride, piece)
      if (taken === Taken.Fell) {
        state.clip = ANIM.JUMP_MIDDLE
        // The fall leaves the frame before the launch is come to (0x46B969, 0x46B974).
        if (state.jumpBehind !== null) forgetJump(state)
        return
      }
      const seconds = stride.seconds - piece
      state.steps.stride = spent(seconds) ? null : { ...stride, seconds, at: { x: state.x, z: state.z } }
      stride = state.steps.stride
      state.clip = swimming
        ? ANIM.SWIM
        : intent.walk > 0
          ? run
          : ANIM.WALK_BACK
      // The wall bit wins over the run cycle (0x46c49a jumps past the health
      // bands, and 0x46c507 turns the bit into clip 11).
      // Its legs go by the slot's step (0x46C55F..0x46C573).
      if (wallSlot) {
        state.clip = ANIM.SCRAMBLE
        state.clipRate = scrambleRate(slotStep)
      }
      // The frame's step is done, taken or refused, and the jump asked on it comes
      // (0x46BAC8, 0x46C199).
      if (state.jumpBehind !== null && stride === null) {
        endJumpStep(state, query, obstruction, state.jumpBehind)
        return
      }
    }
  } else {
    // A CRIPPLED pig stands in the wounded stance — the idle picker's test 8
    // (0x472040, health at or under ten points) — and so does a WINDED one,
    // test 9 (exertion 250 and up), unless a weapon is drawn: test 3 precedes
    // both, so an armed pig stands its ordinary stand at any health and any
    // exertion.
    const stand = (state.wounded === 2 || state.winded) && !state.armed ? ANIM.WOUNDED : ANIM.IDLE
    state.clip = swimming ? ANIM.SWIM : intent.turn !== 0 ? ANIM.TURN : stand
    putDown(state, query, obstruction, footY)
  }

  // The get-up outlasts whatever standing about would have picked — and it
  // only ever gets this far because nothing is driving the pig, which is the
  // one case where the original's picker asks for no clip at all.
  if (state.getUp > 0) state.clip = ANIM.LAND
}

/** The frame's step settled, from where the pig is now: `Pig::Walk`'s look ahead, and
 * `TryMove` where that is not clear or the feet are up. */
function beginStride(
  state: LocomotionState,
  query: TerrainQuery,
  { step: obstruction, look }: InTheWay,
  walk: Intent['walk']
): Stride {
  const feetUp = feetUpAt(state, query, obstruction)
  const swimming = !feetUp && query.isWater(state.x, state.z)
  const slot = !swimming && inWallSlot(state, query, look, feetUp, walk)
  // The slot's step is what `UpdateMovement` hands `TryMove` (0x46b26b), unscaled.
  const speed = slot ? fromExeSpeed(wallSlotStep(walk)) : stepSpeed(state, swimming, walk) * walk
  const { heading, steps } = state
  const settled = (way: Way, aside = { x: 0, z: 0 }): Stride => ({
    way,
    back: walk < 0,
    heading,
    speed,
    aside,
    slot,
    seconds: FRAME_SECONDS,
    at: { x: state.x, z: state.z }
  })
  if (!feetUp && wayIsFree(state, query, look, walk)) return settled(Way.Free)
  const footY = footOf(state, query, swimming)
  const dist = speed * FRAME_SECONDS
  // What the world's limit leaves of it is what is asked about (0x478D40..0x478E73).
  const { outcome, ...to } = step(state.x, state.z, heading, dist, state.heldAtLimit)
  // A step it takes whole is swept for nothing (0x478DCB), and so is one of nothing.
  if (outcome === 'limit' || dist === 0) return settled(Way.Clear)
  state.tried = { ...to, y: state.y, refused: false }
  if (!obstruction.blocks(to.x, to.z, footY, 0)) return settled(Way.Clear)
  if (stepsUp(steps, obstruction, footY, to.x, to.z)) return settled(Way.Up)
  const aside = steps.cameRound ? null : roundObject(state, obstruction, footY, dist)
  if (aside !== null) return settled(Way.Aside, { x: aside.x / FRAME_SECONDS, z: aside.z / FRAME_SECONDS })
  state.tried.refused = true
  return settled(Way.Held)
}

/** What a piece of a stride came to. */
enum Taken {
  Whole,
  /** Walked off an object, into the air. */
  Fell
}

/** `seconds` of a stride. */
function takePiece(
  state: LocomotionState,
  query: TerrainQuery,
  obstruction: Obstruction,
  { way, heading, speed, aside }: Stride,
  seconds: number
): Taken {
  const feetUp = feetUpAt(state, query, obstruction)
  const footY = footOf(state, query, !feetUp && query.isWater(state.x, state.z))
  if (way === Way.Aside || way === Way.Held) {
    state.x += aside.x * seconds
    state.z += aside.z * seconds
    keepHeight(state, query, obstruction, footY)
    return Taken.Whole
  }
  // Only the world edge and an object refuse; the GROUND never does, up or down, wall
  // tile or not — the pig is put on the ground under it in the same frame
  // (`movement/walk-off.md`, 0x478B80, 0x46B3E3..0x46B52C). What keeps it from climbing
  // a wall is the slot's 4 a frame while the wedge counter runs toward the throw.
  const move = step(state.x, state.z, heading, speed * seconds, state.heldAtLimit)
  forgetSide(state.steps)
  if (move.outcome === 'limit') {
    // Nothing left of it past the world's limit. The step forgets the side all the same
    // (0x46B535, 0x478DCB). With the way free the feet go on the ground (0x46B499..0x46B52C);
    // else `TryMove` has answered before it sweeps, and they stay where they are (0x478DD2).
    if (way === Way.Free) keepOnGround(state, query, obstruction)
    else keepHeight(state, query, obstruction, footY)
    return Taken.Whole
  }
  const { x, z } = move
  // **The walk's one fall is walking OFF an object**: `TryMove` returning 2
  // (0x4795B2), which a pig standing on something reaches with its feet up.
  // The box moved to the candidate and put 32 lower meets nothing — no ground
  // under any of its four bottom corners within 32 (0x47956F), and no object
  // (lib/game/nothingUnder.ts). Over the far end of CAMP's bridge the ground
  // below reads level all the way, so without this the pig snapped 650 units
  // down into the water without ever leaving its feet.
  const falling =
    way === Way.Clear &&
    feetUp &&
    !obstruction.blocks(x, z, footY, 0) &&
    obstruction.standOn(x, z, footY, WALL_CLIMB) === null &&
    !groundWithin((atX, atZ) => query.height(atX, atZ), x, z, footY)
  state.x = x
  state.z = z
  state.steps.keptAt = null
  if (falling) {
    state.airborne = {
      vy: 0,
      vx: Math.sin(heading) * speed * FALL_SPEED_FACTOR,
      vz: Math.cos(heading) * speed * FALL_SPEED_FACTOR,
      bouncing: false,
      pushIn: null,
      counted: COUNTED_RUNNING
    }
    return Taken.Fell
  }
  if (way === Way.Free) keepOnGround(state, query, obstruction)
  else putDown(state, query, obstruction, footY)
  return Taken.Whole
}

/** The feet go down where the pig is, unless a slide, a refused step or a free one left
 * them a height of their own, which only a plain step takes away (0x4793BC;
 * lib/game/sidestep.ts). */
function putDown(state: LocomotionState, query: TerrainQuery, obstruction: Obstruction, footY: number): void {
  if (keptFoot(state.steps, state) !== null) return
  state.steps.keptAt = null
  state.y = steppedY(query, obstruction, state.x, state.z, footY)
}

/** A step taken with the way free puts the feet on the ground, whatever stands there
 * (`GetGroundY`, 0x46B499..0x46B52C), and they stay on it while the pig does. */
function keepOnGround(state: LocomotionState, query: TerrainQuery, obstruction: Obstruction): void {
  const { x, z } = state
  const foot = query.height(x, z)
  state.y = restingY(query, x, z)
  if (steppedOnto(query, obstruction, x, z, foot) !== null) state.steps.keptAt = { x, y: state.y, z, foot }
}

/** The object's top a step from `footY` puts the feet on, or null for the ground: one
 * close enough under the pig to be stepped onto, the same envelope that decides whether
 * the object was a step or a wall in the first place. */
function steppedOnto(query: TerrainQuery, obstruction: Obstruction, x: number, z: number, footY: number): number | null {
  const on = obstruction.standOn(x, z, footY, WALL_CLIMB)
  return on !== null && on < query.height(x, z) ? on : null
}

/** Where a step puts the pig: on that top, or where it rests on the ground. */
const steppedY = (query: TerrainQuery, obstruction: Obstruction, x: number, z: number, footY: number): number =>
  steppedOnto(query, obstruction, x, z, footY) ?? restingY(query, x, z)

/**
 * Whether an OBJECT is what the pig's feet are on, rather than the ground.
 *
 * `standOn` with no reach answers about tops at or below the feet and takes
 * the highest, so the one that comes back level with them is the surface the
 * pig is standing on.
 */
function standing(state: LocomotionState, obstruction: Obstruction): boolean {
  return standsOn(obstruction, state.x, state.y, state.z)
}

/** The footing every reach is measured from — where the feet are NOW. A swimmer's are
 * on the bed (0x479860, 0x46B511), not where the picture sinks it to. */
const footOf = (state: LocomotionState, query: TerrainQuery, swimming: boolean): number =>
  keptFoot(state.steps, state) ?? (swimming ? query.height(state.x, state.z) : state.y)

/** Whether the feet are UP, `[pig+0x382]` at 0: on an object, or 32 and more over the
 * ground where a slide beside a slope left them (`StepMemory.keptAt`). */
const feetUpAt = (state: LocomotionState, query: TerrainQuery, obstruction: Obstruction): boolean =>
  standing(state, obstruction) || heldOffGround(query, state.steps, state)

/** Whether feet at (x, y, z) stand on something of `obstruction`'s. */
function standsOn(obstruction: Obstruction, x: number, y: number, z: number): boolean {
  const on = obstruction.standOn(x, z, y, 0)
  return on !== null && Math.abs(on - y) < STANDING_ON
}

/**
 * Does this frame's walk go in the WALL SLOT? `Pig::Walk`'s branch read to its
 * end (0x46abfd..0x46acf3, `movement/walls.md`), all of it asked before the
 * step is taken:
 *
 * - the feet are down (`[pig+0x382]`, 0x46abfd), which a deck or a height kept
 *   beside a slope holds them off;
 * - the spot one request away — the request as asked, after the clamp at -32
 *   (0x46aa1a), so behind a pig backing — is clear of everything but the
 *   landscape (`0x44e620(request, heading)` at 0x46ab37; 0x478b80, 0x46ac0e);
 * - the ground there is HIGHER than the ground here (0x46ac83) — so a pig
 *   walking out of a wall downhill, or across flat wall, runs;
 * - and the pig's own point is in a wall (`Map::IsBlocked`, 0x46acd3).
 *
 * Both ways: a backward step in that branch is zeroed (0x46ace5), and the
 * caller makes that zero step the stand it is (`wallSlotStep`). The water's arm
 * comes first when the pig is wet, which is the caller's `swimming`.
 */
function inWallSlot(
  state: LocomotionState,
  query: TerrainQuery,
  obstruction: Obstruction,
  feetUp: boolean,
  walk: number
): boolean {
  if (walk === 0 || feetUp || query.walkable(state.x, state.z)) return false
  const { x, z } = requestedSpot(state, walk)
  const ahead = query.height(x, z)
  // Game space is Y-down: higher ground is a SMALLER height value.
  return ahead < query.height(state.x, state.z) && !obstruction.blocks(x, z, ahead, 0)
}

/** The spot one whole request away, before anything cuts the step (0x46AB36). */
const requestedSpot = (state: LocomotionState, walk: Intent['walk']): { x: number; z: number } => {
  const request = Math.max(walk * WALK_REQUEST, -WALK_BACK_REQUEST)
  return { x: state.x + Math.sin(state.heading) * request, z: state.z + Math.cos(state.heading) * request }
}

/**
 * Whether `Pig::Walk` finds the way free (0x46ABFD..0x46AC1B, `movement/pig-ground-step.md`
 * § In the walk), its feet down: the pig's box, on the ground a whole request away, clear
 * of everything but the landscape. The step is then taken whatever stands where it
 * ends, and no contact is queued with it (0x46B3E3..0x46B52C).
 */
function wayIsFree(state: LocomotionState, query: TerrainQuery, look: Obstruction, walk: Intent['walk']): boolean {
  const { x, z } = requestedSpot(state, walk)
  return !look.blocks(x, z, query.height(x, z), 0)
}

/**
 * Does the pig step UP onto the object its step to (x, z) meets? The first probe,
 * 128 over the feet it has, has to be clear (0x478F6C, 0x479053). It is not asked
 * at all, and the pig stands, on the one frame in 256 the count has come round to 0
 * (0x478F02); asked, it starts the count over (0x478F81).
 */
function stepsUp(steps: StepMemory, obstruction: Obstruction, footY: number, x: number, z: number): boolean {
  if (steps.cameRound) return false
  steps.sinceStepUp = 0
  return !obstruction.blocks(x, z, footY, WALL_CLIMB)
}

/** A pig in front of an object it does not step up onto: how far to the side this frame
 * takes it, or null where it stands (lib/game/sidestep.ts). */
function roundObject(
  state: LocomotionState,
  obstruction: Obstruction,
  footY: number,
  dist: number
): { x: number; z: number } | null {
  // A side's probe past the edge of the world is refused, for the pig the line holds
  // alone (0x4791A9, 0x4792EC).
  const inTheWorld = (at: number): boolean => !state.heldAtLimit || Math.abs(at) <= WORLD_LIMIT
  return sidestep(state.steps, state.heading, dist, (offset) => {
    const x = state.x + offset.x
    const z = state.z + offset.z
    return inTheWorld(x) && inTheWorld(z) && !obstruction.blocks(x, z, footY, 0)
  })
}

/** Slid, refused or stopped by the world's limit, the pig is on its height either way. */
function keepHeight(state: LocomotionState, query: TerrainQuery, obstruction: Obstruction, footY: number): void {
  const { x, z, steps } = state
  steps.keptAt = null
  const under = steppedOnto(query, obstruction, x, z, footY) ?? query.height(x, z)
  if (under === footY) {
    state.y = steppedY(query, obstruction, x, z, footY)
    return
  }
  state.y = keptY(query, x, z, footY)
  steps.keptAt = { x, y: state.y, z, foot: footY }
}

/**
 * `EjectFromWall` (0x46fbd0): pushed OUT and UP, and **a sane pig is not
 * turned** — a mad one faces the throw (`loose`).
 *
 * Read to its last instruction after play stood on CAMP 18,12 — a wall tile
 * whose floor is 128 BELOW the open ground beside it — and reported "прыгает по
 * полу будто соскальзывает, но на месте". Both halves of that were this
 * function's, and both were the remake's own invention:
 *
 * - **it wrote the HEADING.** The exe takes the same gradient bearing
 *   (`0x40c090` off the pig's own x/z, then an inline `fpatan`) and spends it on
 *   an IMPULSE — `0x4A9100(0x20, 0, bearing, 0)` — and a sane pig keeps its
 *   facing (`movement/flight-spin.md`: the turn at 0x46FCAB is a mad pig's
 *   alone). Turning him round meant that with FORWARD held he walked back
 *   into the wall, was thrown again 25 frames later, and ping-ponged. The
 *   spin play saw a thrown pig take is a blast's (lib/game/spin.ts), and an
 *   eject off a landing carries what the contact left of it.
 * - **there are TWO impulses, not one pitched one.** The level push above, then
 *   `0x4A9260(0x20, 0x3B6, 0, 0)`, which is 0x3B6 = **83.5°**, all but straight
 *   up. Collapsing them into a single 0x20 at 83.5° kept the vertical (31.8) and
 *   threw the horizontal away (3.6) — so the pig went UP and came down where it
 *   started, which is the hop play was looking at.
 *
 * The second call's own horizontal is along bearing ZERO rather than the
 * gradient; three and a half units at a fixed world angle is noise, so it is
 * folded into `out` here. And on a FLAT triangle the bearing is a fixed world
 * one, +x or −x by where on the tile the pig stands, whatever way it faced
 * (`movement/walls.md` § The hop out; lib/game/terrain.ts `ejectBearing`).
 *
 * **A MAD pig is turned to the bearing** — the eject's one write of the facing,
 * `vtbl+0x48(0, bearing, 0)` at 0x46FCAB, behind the madness's test
 * (0x46FC85..0x46FC9A, `movement/flight-spin.md`, `weapons/gas.md`). It is the
 * bearing the pig is thrown along, flat ground's included, so it faces the way
 * it flies.
 */
function eject(state: LocomotionState, query: TerrainQuery): Airborne {
  const bearing = query.ejectBearing(state.x, state.z)
  const out = EJECT_SPEED + Math.cos(EJECT_PITCH) * EJECT_SPEED
  const thrown: Airborne = {
    vx: Math.sin(bearing) * out,
    vz: Math.cos(bearing) * out,
    vy: -Math.sin(EJECT_PITCH) * EJECT_SPEED,
    bouncing: true,
    pushIn: null,
    ejected: true,
    gettingUp: caughtGettingUp(state)
  }
  state.airborne = thrown
  state.clip = ANIM.EJECTED
  // The exe sets framesInWall back to 1, not 0 — the clock keeps running
  // while the pig is still inside (0x46fc92).
  setWedge(state, 1)
  // …and a mad pig, the madness's timer up and released, faces the throw
  // (0x46FC85..0x46FCAB).
  if (state.loose) state.heading = bearing
  return thrown
}
