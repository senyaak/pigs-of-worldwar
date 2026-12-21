// A MOTOR'S RAMP — `EN_TANK` looped while a key is held: it starts silent and
// low, rises for a second, and winds down the same way once the key is let go.
//
// `[exe]` `objects/buildings.md` § The motor: the building's update 0x43F970
// runs it for a turning gun, once for the turn and once for the aim
// (0x43F9A6..0x43FBCD, 0x43FBD0..0x43FDAA). `anim/engine-sound.md` § The ramp
// reads the same arithmetic in a driven vehicle's engine (0x49D80F..0x49DCCF)
// and its turret's motor (0x49DD42..0x49DF0F), lib/game/hullEngine.ts; this
// file is the ramp alone, which both use.
//
// Two word counters on the owner: frames the key has been held, and frames
// since it was let go. Each mirrors into the other where the key changes, so a
// press during the fade picks the pitch up where it is. Volume and pitch are
// the exe's percentages, 100 nominal.
//
// Pure, exe frames — the caller counts them (lib/game/gunMotor.ts).

/** Where both counters are held when they are used, and the frame of the fade
 * that stops the loop: `cmp ax, 0x19` (0x43F9C7, 0x43FA10). */
export const MOTOR_FRAMES = 0x19
/** Where the volume's counter is held: `cmp ax, 0x14` (0x43FA2D, 0x43FB3B). */
export const MOTOR_VOLUME_FRAMES = 0x14
/** The volume a frame of the counter is worth: `lea eax, [eax + eax*4]`
 * (0x43FA4E, 0x43FB4D) — so 100 at the top. */
export const MOTOR_VOLUME_STEP = 5
/** The pitch a frame of the counter is worth: `lea ecx, [eax*4]` (0x43FA71),
 * `lea eax, [eax*4 + 0x32]` (0x43FB7C). */
export const MOTOR_PITCH_STEP = 4
/** The pitch it starts at, and its floor: `push 0x32` into the play
 * (0x43FACA), and the `+ 0x32` of the held arm (0x43FB7C). */
export const MOTOR_PITCH_LOW = 0x32
/** Its top: `mov edx, 0x96` in the fading arm (0x43FA7E) — 0x32 + 4 × 25. */
export const MOTOR_PITCH_HIGH = 0x96

export interface MotorRamp {
  /** Frames the key has been held, from 0 on the first: the word at
   * `[+0x132]` for the turn, `[+0x136]` for the aim. */
  held: number
  /** Frames since it was let go: `[+0x130]`, `[+0x134]`. */
  fading: number
  /** Whether the loop is sounding — its handle `[+0x138]`, `[+0x13C]` not −1. */
  playing: boolean
  /** Whether the key was up on the frame before: the bits copied to `[+0xEE]`
   * at the update's end (0x43FDC7..0x43FDD5). */
  wasUp: boolean
  /** The volume and pitch it was last set to. */
  volume: number
  pitch: number
}

/** As the building's constructor leaves it: both counters 0, no handle
 * (0x43F251..0x43F276), and no key on the frame before (0x43F234). */
export const createMotorRamp = (): MotorRamp => ({
  held: 0,
  fading: 0,
  playing: false,
  wasUp: false,
  volume: 0,
  pitch: MOTOR_PITCH_LOW
})

/** The counters are words: `inc word ptr` (0x43F9F4, 0x43FB23). */
const word = (n: number): number => n & 0xffff

/**
 * One frame of the ramp, `up` being whether its key's bits are up this frame.
 *
 * - **Let go**: on the first frame without the key the fade counter is the
 *   held one mirrored, `25 − min(held, 25)` (0x43F9C0..0x43F9F2), and after
 *   that it counts up (0x43F9F4). With a loop sounding: at 25 it is stopped
 *   (0x43FA10, the stop 0x43AF30 at 0x43FA1D); under it the volume is
 *   `5 × (20 − min(fading, 20))` (0x43FA2D..0x43FA53) and the pitch
 *   `150 − 4 × min(fading, 25)` (0x43FA58..0x43FA8D).
 * - **Held**: held on from the frame before, the counter counts up
 *   (0x43FB23). On its first frame with nothing sounding the loop is started
 *   at volume 0 and pitch 0x32 and the counter is 0 (0x43FAA7..0x43FAE4); with
 *   a fade still sounding the counter is the fade mirrored, `25 − min(fading,
 *   25)` (0x43FAEF..0x43FB21), and the same loop goes on. Then the volume is
 *   `5 × min(held, 20)` (0x43FB34..0x43FB58) and the pitch `0x32 + 4 ×
 *   min(held, 25)` (0x43FB5D..0x43FB8B).
 */
export function stepMotorRamp(ramp: MotorRamp, up: boolean): void {
  if (!up) {
    ramp.fading = ramp.wasUp ? MOTOR_FRAMES - Math.min(ramp.held, MOTOR_FRAMES) : word(ramp.fading + 1)
    if (ramp.playing) {
      if (ramp.fading >= MOTOR_FRAMES) {
        ramp.playing = false
      } else {
        ramp.volume = MOTOR_VOLUME_STEP * (MOTOR_VOLUME_FRAMES - Math.min(ramp.fading, MOTOR_VOLUME_FRAMES))
        ramp.pitch = MOTOR_PITCH_HIGH - MOTOR_PITCH_STEP * Math.min(ramp.fading, MOTOR_FRAMES)
      }
    }
  } else {
    if (ramp.wasUp) {
      ramp.held = word(ramp.held + 1)
    } else if (!ramp.playing) {
      ramp.held = 0
      ramp.playing = true
      ramp.volume = 0
      ramp.pitch = MOTOR_PITCH_LOW
    } else {
      ramp.held = MOTOR_FRAMES - Math.min(ramp.fading, MOTOR_FRAMES)
    }
    if (ramp.playing) {
      ramp.volume = MOTOR_VOLUME_STEP * Math.min(ramp.held, MOTOR_VOLUME_FRAMES)
      ramp.pitch = MOTOR_PITCH_LOW + MOTOR_PITCH_STEP * Math.min(ramp.held, MOTOR_FRAMES)
    }
  }
  ramp.wasUp = up
}
