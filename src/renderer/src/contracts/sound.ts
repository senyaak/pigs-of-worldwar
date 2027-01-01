// The only things the scene asks of SOUND, as a contract it can depend on
// without depending on the audio domain.
//
// Everything else the battle plays comes off the event bus, where the audio
// bank is a listener like any other (lib/game/events.ts). These are not
// events and cannot be: they are POLLS.
//
// `audio/battleSound.ts` implements it; nothing here imports that, or three,
// or anything at all — which is what lets `npm run boundaries` forbid
// `three/ → audio/` outright.

import type { ClockTickView } from '../../../lib/game/battle/clockTick'
import type { PigId } from '../../../lib/game/events'
import type { LocomotionState } from '../../../lib/game/locomotion'
import type { Point } from '../../../lib/game/pose'

/** Who hears: the CAMERA, in game space. */
export interface Listener {
  at: Point
  /** The way it looks, radians, `atan2(z, x)` of its look on the map — the
   * exe's yaw (0x44E8E0). */
  yaw: number
}

/** What can make a sound and go on moving. */
export enum ThingKind {
  Pig,
  /** A building or a vehicle, by its record's id. */
  Mount,
  Airship,
  /** A projectile lying or flying, by its own id (lib/game/lobs.ts). */
  Lob
}

export interface Thing {
  kind: ThingKind
  id: number
}

/**
 * The field as SOUND needs it: where the camera is, and where a thing is now.
 * The scene answers, because both are its to know; sound asks at the moment a
 * sound starts and again at every battle step for one that rides.
 */
export interface SoundWorld {
  listener(): Listener
  acting(): PigId
  /** Where it stands, or null once it is off the field. */
  where(thing: Thing): Point | null
  /** A bang has sounded this far from the camera, and shakes it (0x43AE06;
   * lib/game/cameraShake.ts says how hard). */
  shake(distance: number): void
}

/** One sound the battle asked for, as it was last placed: what a SPEC reads,
 * since nothing can hear one (`SceneSound.heard`). */
export interface HeardSound {
  sound: string
  /** The volume asked for, and the one it is played at: ducked, and cut by
   * the distance. The knobs and the curve come after (audio/mixer.ts). */
  asked: number
  volume: number
  pitch: number
  /** −100..100. */
  pan: number
  /** Which of the twenty-four it took, or null: dropped, none was free. */
  channel: number | null
  /** Whether it is placed anew each battle step. */
  riding: boolean
}

export interface SceneSound {
  /** The scene stands: whose ears these are from now on. */
  attend(world: SoundWorld): void
  /**
   * The pig's own noises, fired off the CHANGES in its locomotion state —
   * landing, splashing, scrabbling at a wall. A poll because it is a diff
   * against last frame rather than a moment anything announces.
   */
  follow(loco: LocomotionState, inWater: boolean): void
  /** A new turn: forget what the last pig was doing. */
  reset(): void
  /**
   * The turn clock's TICK as it stands, or null while none sounds
   * (audio/clockTick.ts).
   *
   * A poll, because its volume is cut while somebody speaks, and the speech is
   * the sound domain's own: the battle knows nothing of it.
   */
  clockTick(view: ClockTickView | null): void
  /**
   * The GAS canisters streaming their cloud, by id — each hisses for as long
   * as it does. A poll, because it is a running noise with no single moment to
   * fire on (audio/battleAudio.ts, `gasHissing`).
   */
  gasHissing(canisters: readonly number[]): void
  /**
   * How many steps the engine has run (`snapshot.step`): what makes a noise
   * by the battle's own clock and no event of it — the war going on somewhere
   * else (audio/ambience.ts) — and where everything that rides a moving thing
   * is placed anew (audio/ears.ts). Whatever stops the battle stepping, a
   * pause, holds both where they are.
   */
  stepped(engineSteps: number): void
  /**
   * What a SPEC listens to: the cues played, and the lines the pigs have
   * spoken. A sound is a file being decoded and nothing an assertion can hear,
   * so the debug window reads these instead (three/debug.ts).
   */
  played(): string[]
  spoken(): string[]
  /** …and how each cue was placed: its volume, its pan and its channel. */
  heard(): HeardSound[]
  /**
   * Whether the acting pig is still SAYING its firing line.
   *
   * The third poll, and the first of three the RULES read: the shot waits for the
   * line to finish (0x46DBD6, `lib/game/shot.ts`). The scene hands it to the
   * battle once a frame; nothing here knows what a battle is.
   */
  saying(): boolean
  /**
   * …and WHICH pigs have a line of their own in the air — a poll the FACES
   * read, not the rules: a speaking pig's lips flap and its clips do not roll
   * its face (three/faces.ts, lib/game/face/roll.ts).
   */
  speakers(): ReadonlySet<PigId>
  /**
   * …and whether the SERGEANT is, which is the other poll the RULES read: the
   * beat between the wait at the turn's end and the handover lasts exactly as
   * long as his line (lib/game/sergeant.ts).
   */
  sargeSaying(): boolean
  /**
   * …and whether SPEECH is switched on, the last poll the RULES read: with it
   * off the sergeant's turn-start arm says nothing (lib/game/battle/handover.ts,
   * 0x497FCE).
   */
  speechOn(): boolean
  /** Every line of his played, in order — what a spec listens to. */
  sargeSpoken(): string[]
}
