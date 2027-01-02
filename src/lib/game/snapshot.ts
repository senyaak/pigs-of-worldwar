// The battle as DATA: one flat reading of everything a picture is made of.
//
// The renderer used to walk the engine — `shots.live()`, `grenades.all()`,
// `dropIn.live()`, `battle.view()`, a pig object here, a live list there. All of
// it is free in one process and none of it survives a port: a method call is
// not a message, and an object handed over is a way to reach back in and change
// a battle you were only meant to draw.
//
// So the engine ANSWERS with this, once a step, and the renderer draws it and
// nothing else. Every field is a number, a string, a boolean or an array of
// those — structured-clone all the way down, which is what makes hosting the
// engine in its own process a transport change rather than a rewrite.
//
// What is deliberately NOT in it:
//
// - the POSE. It carries which clip and how far into it, and the renderer
//   works the bones out with the engine's own function (lib/game/clipPose.ts).
//   Sixty floats a pig a step, against four numbers — and it is the same code,
//   so there is no second implementation to drift.
// - the MAP. The ground and the map's boxes never change; whoever draws holds
//   its own copy built from the same records.
//
// Game space (Y-down) throughout.

import type { Firing } from './shot'
import type { HandRow } from './handRow'
import type { PregameItem } from './pregameCard'
import type { TargetPose } from './homingAim'
import type { Aftermath } from './aftermath'
import type { ClockTickView } from './battle/clockTick'
import type { Bearing } from './barrel'
import type { EndOfGame } from './endOfGame'
import type { LocomotionState } from './locomotion'
import type { BirthPose } from './projectilePose'
import type { Effect } from './effects'
import type { GroundMarkShot } from './groundMarks'
import type { ProjectileMark } from './projectileMark'
import type { PieceShot } from './wokenPieces'
import type { JetpackState } from './jetpack'
import type { AirshipView } from './airships'
import type { AmbientView } from './ambientAirships'
import type { AnimalView } from './animalFlock'
import type { ChargeView } from './chargeCamera'
import type { ShotView } from './shotCamera'
import type { StrikeView } from './strikeCamera'
import type { Visited } from './passCamera'
import type { PressCut } from './pressCamera'
import type { Point } from './pose'
import type { PigId } from './events'

/** One pig, as it is drawn. */
export interface PigShot {
  id: number
  name: string
  health: number
  /** Whether it has died (lib/game/health.ts, `isDead`): a living pig can be at
   * nought or under. */
  dead: boolean
  x: number
  y: number
  z: number
  heading: number
  /** The skill in hand, or null (lib/game/weapons.ts). */
  holding: number | null
  /** What it is wearing and how far into it — the pose, in four numbers
   * (lib/game/anim.ts). */
  clip: number | null
  clipOnce: boolean
  /** Seconds into it, under nought for one run backwards from its start
   * (lib/game/anim.ts, `WornClip.elapsed`). */
  clipElapsed: number
  /** Another number each time a clip is put on, the same one again included. */
  clipRevision: number
  overlay: number
  overlayPhase: number
  /** Still under a canopy (lib/game/dropIn.ts). */
  underCanopy: boolean
  /** …and one that is drawn, so the pig is watched face on. */
  canopyDrawn: boolean
  /** On the opening drop at all — cut canopy or not, it is still falling. */
  arriving: boolean
  /**
   * Standing INSIDE a building, or dead in one, and so **not drawn at all**
   * (`Indoors.holdsBody`).
   *
   * The exe's own rule rather than a choice: both of its doors clear
   * `[pig+0x30]`, which is the byte the draw loop gates every object on
   * (lib/game/indoors.ts). It travels on the snapshot because hiding a mesh is
   * the renderer's job and being in a shelter is the engine's.
   */
  sheltered: boolean
  /**
   * What its name plate needs of the mount it is in, or null on foot
   * (lib/game/plateHealth.ts): the mount's health `[+0x4C]` in 128ths, null for
   * one with none kept, and whether this pig is the first of those in it.
   */
  housing: { health: number | null; first: boolean } | null
  /** Where the body of a pig INSIDE a mount is, the mount's own (lib/game/indoors.ts,
   * `seatedAt`): `x`, `y`, `z` keep the pig's own height. Null on foot, and for one dead
   * in a mount, which is inside nothing. */
  seat: Point | null
  /**
   * DISGUISED — HIDE's own flag (lib/game/hide.ts): not drawn either, and a
   * decoy from `BattleSnapshot.decoys` stands in its place. A mirror of
   * `Pig.hidden`, the way `health` mirrors the pig's.
   */
  hidden: boolean
  /**
   * ABOARD a SPECIAL OPS airship, and so not drawn either: the airlift clears
   * `[pig+0x30]` at the press (0x469B7B) and the drop sets it again (0x471692;
   * lib/game/airships.ts, `carrying`).
   */
  aboard: boolean
  /** Carrying the gas's bite (lib/game/poison.ts) — what the face rolls off,
   * beside the health (lib/game/face/pick.ts). */
  poisoned: boolean
  /** Its madness timer up (lib/game/madness.ts) — what the face rolls wild off
   * first of all (lib/game/face/pick.ts, 0x472A23). */
  mad: boolean
}

/** Whether this pig is left out of the picture: in a shelter, under a
 * disguise, or aboard an airship — the three ways the engine clears the draw
 * byte `[pig+0x30]`. */
export const unseen = (pig: Pick<PigShot, 'sheltered' | 'hidden' | 'aboard'>): boolean =>
  pig.sheltered || pig.hidden || pig.aboard

/** One thing in the air. Bullets and grenades share a shape because what is
 * drawn of either is a place, a heading and which weapon threw it. */
export interface FlightShot {
  id: number
  skill: number
  /**
   * Seconds of fuse left, or **−1** for something with none — a rocket, which
   * goes off on touch (lib/game/grenade.ts, `Lob.contact`).
   *
   * Minus one rather than infinity because a snapshot is meant to survive a
   * JSON round trip, and `Infinity` does not.
   */
  fuse: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  /** Going under: water has doused it and it sinks — the exe's sink flag
   * `[proj+0x84]` (`weapons/fire/water-douse.md`, 0x437D34), which the draw
   * asks before it lays the shadow (lib/game/shadow.ts). */
  sinking: boolean
  /** How solid its model is drawn, 0..255: whole in flight, fading out as it
   * sinks (lib/game/sinkFade.ts). */
  alpha: number
}

/** A LOB in the air: a flight, and the pose the draw turns its model by
 * (lib/game/projectilePose.ts). */
export interface LobShot extends FlightShot {
  /** The constructor's pitch and yaw, 4096ths (0x432371) — or none, for a
   * laid charge that has come down (`lobPose`). */
  pose: BirthPose
}

/** 34 HOMING MISSILE in the air: a flight, and the way it is headed — its own
 * yaw `[+0x94]`, which camera mode 0x0A takes for a projectile subject
 * (`weapons/missiles.md` § Camera mode 0x0A, 0x4A444F), as a heading of the
 * remake's: forward `(sin h, cos h)` (lib/game/targeting.ts `headingOfYaw`). */
export interface HomingShot extends FlightShot {
  heading: number
}

/** 16 GUIDED MISSILE in the air: a flight whose velocity is the one its
 * latest frame MOVED it by — what its nose is turned to — and the way it is
 * headed, along its own angles, which the camera rides behind. While a key
 * turns it the two are a frame's turn apart: the exe moves it by the last
 * frame's velocity before it sets the new one (lib/game/guided.ts, `step`).
 * A heading of the remake's: forward `(sin h, cos h)`. */
export interface GuidedShot extends FlightShot {
  heading: number
}

/** A crate coming down under a canopy — only its height moves. */
export interface DescentShot {
  id: number
  y: number
}

/** A DISGUISE standing where a hidden pig does (lib/game/hide.ts): which
 * model out of the map's own archive, at the pig's soles and yaw — and what
 * the cover has left to take (`DECOY_HEALTH`). */
export interface DecoyShot {
  pig: number
  model: string
  x: number
  y: number
  z: number
  yaw: number
  health: number
}

/**
 * One thing a pig can get into, as it is drawn: where its box has been driven
 * or turned to, and its barrel's tilt (lib/game/indoors.ts, `Building`). The
 * record's own art and the barrel's model are the renderer's, built from the
 * same records; only what moves travels.
 */
export interface MountShot {
  id: number
  x: number
  /** Where its art is drawn, Y-down: a hull's body, half its depth over the
   * ground it is set down on, anything else its box's middle
   * (lib/game/mountCentre.ts). */
  y: number
  z: number
  /** The box's yaw, the art's own turn (lib/game/obstacles.ts). */
  turn: number
  /** The barrel's tilt in the 4096-unit circle, positive up. */
  tilt: number
  /** How the hull leans, 4096ths about its own z and x after the yaw — level
   * for anything but a hull (lib/game/hullLean.ts, `HullLean`). */
  pitch: number
  roll: number
}

export interface BattleSnapshot {
  /** How many steps the battle has run. What a lockstep peer agrees on, and
   * what tells a renderer whether anything moved since it last looked. */
  step: number
  /** Whose turn, and how much of it is left. */
  turn: number
  player: string
  timeLeft: number
  /** The turn clock's tick, or null while none sounds — what the sound domain
   * plays it by (lib/game/battle/clockTick.ts, audio/clockTick.ts). */
  clockTick: ClockTickView | null
  starting: boolean
  over: boolean
  /** The acting pig's id. */
  acting: number
  pigs: PigShot[]
  /** The acting pig's frame-by-frame state — what the walk, the fall and the
   * swim are read off (lib/game/locomotion.ts). */
  loco: LocomotionState
  /** Where the weapon in hand points, and what the view is
   * doing about it. */
  aimAngle: number
  scoped: boolean
  /** Whether the VIEW key is held — the TR cam for any hand, the scope over
   * it for a gun (`scoped`); lib/game/sights.ts, three/chase.ts. */
  sighting: boolean
  /** Where the barrel the acting pig sits behind is hung, or null while it
   * sits behind none — what the BARREL CAM stands off (lib/game/barrel.ts
   * `barrelHinge`, lib/game/barrelCam.ts). */
  hinge: Point | null
  /** Whether the acting pig has a building or a vehicle for a carrier, which the
   * exe has it from the climb's first frame (0x46A2BB, 0x469FB4) to the end of the
   * way out (0x47CB25, 0x47C8C6): longer than it is `sheltered`
   * (`objects/getting-inside.md` § The four door arms). */
  carried: boolean
  /** Which way the barrel of the acting pig's TANK or AM_TANK points, from the end of
   * the climb in to the end of the way out, or null: what the weapon-in-hand view looks
   * along (lib/game/battle/doorClip.ts `actingBarrel`, three/chase.ts). */
  barrel: Bearing['heading'] | null
  /** Whose barrel is NOT drawn — the one the barrel cam looks along — or null
   * when every barrel is (lib/game/hiddenBarrel.ts). */
  hiddenBarrel: MountShot['id'] | null
  /** How many times the scope magnifies the view, 1 at rest
   * (lib/game/zoom.ts). */
  magnify: number
  /** Where the rifle camera stands while the view is down the barrel, or
   * null (lib/game/scopeEye.ts). */
  eye: Point | null
  readying: number
  driving: boolean
  firing: Firing | null
  aftermath: Aftermath | null
  /** The mission being OVER, and which pig its camera is on — the exe's mode 2
   * (lib/game/endOfGame.ts). Null while there is a game to play. */
  ending: EndOfGame | null
  /** The pig camera mode 3 is on, as it reads it (lib/game/passCamera.ts): one
   * the turn's end left dead or badly hurt, one reacting to the sergeant, a
   * survivor of the ending's tour. Null when mode 3 has no pig. */
  visited: Visited | null
  /** The SERGEANT is making his end-of-turn remark: camera mode 3 stands, on
   * `visited` or on nobody. */
  sergeant: boolean
  /** The battle clock `[0x520878]`, whole hundredths since the battle began
   * (lib/game/battle.ts `BattleView`): what the water grid moves on. */
  clock: number
  /** …and since the turn began, where the exe's restarts (0x48F4E5): what the cross of
   * the pig on turn blinks by (lib/game/targetCross.ts). */
  turnClock: number
  /** Whether a hand-to-hand swing is running — the camera goes side-on for it. */
  swinging: boolean
  /** Whether the PRESS VIEW is up: fire pressed with a mine, a charge or a
   * hero or scout skill, and the camera low round the acting pig
   * (lib/game/pressView.ts, lib/game/pressCamera.ts). */
  pressing: boolean
  /** Where a pause's end cut the press view's camera to, and it stands still, or
   * null while it glides (lib/game/battle/cameraBack.ts). Read with
   * `pressing`, which it outlives. */
  pressCut: PressCut | null
  /** 34 HOMING MISSILE's TARGETING VIEW, camera mode 9: where its camera
   * stands and looks, or null when it is not up (lib/game/homingAim.ts). */
  target: TargetPose | null
  /** Whether the level's opening drop is still going: nothing else runs while
   * it is. */
  dropping: boolean
  bullets: FlightShot[]
  lobs: LobShot[]
  /** What of `bullets` and `lobs` the camera is on, or that it stands with
   * nothing left to look at; null when no shot has it (lib/game/shotCamera.ts). */
  shot: ShotView | null
  /** The GUIDED MISSILE the player is flying, or null — the camera rides it
   * (lib/game/guided.ts). */
  missile: GuidedShot | null
  /** …and which of mode 4's two rows it is ridden from: the one the turn
   * last left in force (lib/game/handRow.ts). */
  handRow: HandRow
  /** The PREGAME CARD's lit item while it stands, or null: the camera flies
   * under it (lib/game/pregameCard.ts). */
  pregame: PregameItem | null
  /** 34 HOMING MISSILE in the air, or null — the camera rides it in mode
   * 0x0A (lib/game/homing.ts). */
  homing: HomingShot | null
  /** The JETPACK's pack and pilot: what the camera rides and the pack and its
   * smoke are drawn from (lib/game/jetpack.ts). */
  jetpack: JetpackState
  /** Every strike AIRSHIP in the air (lib/game/airships.ts). */
  airships: AirshipView[]
  /** The AMBIENT airship the battle sent by itself, or null when none is up
   * (lib/game/ambientAirships.ts). */
  ambient: AmbientView | null
  /** Every ANIMAL drawn now: the birds, bees and butterflies, and a fish in the
   * air (lib/game/animalFlock.ts). */
  animals: AnimalView[]
  /** What a strike airship has put the camera on, or null when none has it
   * (lib/game/strikeCamera.ts). */
  strike: StrikeView | null
  /** The laid charge the clock ran out over and the camera is on, or null
   * (lib/game/chargeCamera.ts). */
  charge: ChargeView | null
  /** Where the end of a pause cut that camera to, and it stands since; null
   * while it glides. */
  chargeCut: PressCut | null
  /** Where the camera a BLAST took stands and looks, camera mode 2, or null
   * when it is not up (lib/game/blastCamera.ts). */
  blast: TargetPose | null
  crates: DescentShot[]
  /** Every disguise standing (lib/game/hide.ts). */
  decoys: DecoyShot[]
  /** Every building and vehicle, as driven, turned and tilted. */
  mounts: MountShot[]
  /** Every machine turning where it stands, and every promotion point, as it is drawn
   * (lib/game/turningPieces.ts, lib/game/medalSpins.ts). */
  turning: PieceShot[]
  /** Every breakable knocked loose and every crate thrown, where it is drawn
   * (lib/game/wokenPieces.ts, lib/game/wokenCrates.ts). */
  loose: PieceShot[]
  /** The rings, smoke and clouds a blow threw (lib/game/effects.ts) — already
   * plain numbers, so they travel as they are. */
  effects: Effect[]
  /** The marks lying on the ground, the hoofprints and the scorches
   * (lib/game/groundMarks.ts). */
  groundMarks: GroundMarkShot[]
  /** The "!" over a laid mine and the countdown over a burning fuse
   * (lib/game/projectileMark.ts). */
  marks: ProjectileMark[]
}
