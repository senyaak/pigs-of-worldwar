// A BLAST'S SHAKE: how hard it throws the camera, and the throws themselves, one a
// battle step.
//
// Read in `weapons/fire/shake-and-tremor.md` and `weapons/fire/shake-by-view.md`
// (the disasm repo), 0x49FEA0..0x4A0022:
//
// - once a step, after the view's own handler has placed and turned the camera
//   (0x49FEAA), each axis of the camera's own place gets a whole random amount
//   below the strength, one way or the other (0x49FF28..0x49FFB9), and is written
//   back (0x49FFFA..0x49FFFF); then the strength falls by two (0x4A0002..0x4A0018);
// - nothing takes a throw off again. The next handler starts from the thrown place:
//   one that glides glides on from there, one that writes no place leaves the
//   camera there, and only one that writes the place anew puts it back.
//
// Which views do which is the rig's (three/chase.ts). The camera is turned before
// the throw, so the picture slides with it and the subject does not stay centred.
//
// **It rolls off a stream of its own**, handed in, and never the battle's. The exe
// has the one stream for everything (`rand`, 0x4AE3E0). Here a camera is a screen's: a
// battle with no window has none, and two screens draw at their own rates.
//
// **It is a bang's SOUND that asks for it**, the one caller (0x43AE06): `E_1` or
// `E_1000P` as it is placed (audio/ears.ts), and no blast by itself.
//
// **A network battle shakes nothing** (0x4A0520..0x4A0527): its scene hands no bang
// here (three/battle/soundWorld.ts).
//
// **A picture falls between two steps**, so what is drawn is a throw partway: it
// grows over the step after it, as everything that moves in steps is drawn
// (three/tween.ts). By the next step it is whole, and the view takes it.
//
// Pure, like the rest of lib/game; an axis is the caller's own, either way round.

import type { Rand } from './random'

const SHAKE_FALL = 26844
const SHAKE_TOP = 10000
/** What the half handed over is raised to, however far the blast (0x43ADF9..0x43ADFE). */
const SHAKE_LEAST = 1
/** What the strength loses a step (0x43AE03, 0x4A0002..0x4A0018). */
export const SHAKE_STEP = 2

/** A throw, or a part of one, on the three axes. */
export interface Throw {
  x: number
  y: number
  z: number
}

const NOWHERE: Readonly<Throw> = { x: 0, y: 0, z: 0 }

/**
 * How hard a blast `distance` from the camera shakes it (0x43ADA5..0x43AE06,
 * 0x4A0520): 100 beside it, falling with the square of the distance, and never under 2,
 * at any distance. Whole and even: half of it is handed over, cut to a whole number and
 * at least `SHAKE_LEAST`, and the setter doubles that.
 */
export const shakeStrength = (distance: number): number => {
  const fall = Math.min((distance * distance) / SHAKE_FALL, SHAKE_TOP)
  return 2 * Math.max(SHAKE_LEAST, Math.trunc((SHAKE_TOP - fall) / 200))
}

export interface CameraShake {
  /** A blast went off `distance` from the camera. Its strength is written over
   * whatever is left of the one before, a stronger one included (0x4A0529..0x4A0534). */
  bang(distance: number): void
  /** `frames` of the exe's go by, which may be a part of one. Answers what the view
   * takes into its own place: the throws that are whole by now. */
  pass(frames: number): Throw
  /** The camera is put somewhere else: what was being drawn has no place there. The
   * strength stays. */
  cut(): void
  /** What is drawn of the last throw, off the place the view has. */
  growing(): Throw
  /** …and what is left to draw of the one before. A view has taken that one whole:
   * where the picture is turned from lags by this much, and on an axis the view wrote
   * anew it is still seen leaving. */
  leaving(): Throw
}

export function createCameraShake(rand: Rand): CameraShake {
  let strength = 0
  let last: Readonly<Throw> = NOWHERE
  let before: Readonly<Throw> = NOWHERE
  /** How far into the next step the picture is, 0 to 1. */
  let clock = 0

  /** One axis: a toss for the way, then how far (0x49FF28..0x49FF57). */
  const axis = (): number => {
    const way = (rand() & 1) === 1 ? 1 : -1
    return way * (rand() % strength)
  }
  const part = (of: Readonly<Throw>, share: number): Throw => ({
    x: of.x * share,
    y: of.y * share,
    z: of.z * share
  })

  return {
    bang(distance) {
      strength = shakeStrength(distance)
    },
    pass(frames) {
      const taken: Throw = { ...NOWHERE }
      clock += frames
      // A step's worth of time cut in pictures adds up to a hair under one.
      while (clock >= 1 - 1e-9) {
        clock = Math.max(0, clock - 1)
        taken.x += last.x
        taken.y += last.y
        taken.z += last.z
        before = last
        last = strength > 0 ? { x: axis(), y: axis(), z: axis() } : NOWHERE
        strength = Math.max(0, strength - SHAKE_STEP)
      }
      return taken
    },
    cut() {
      last = NOWHERE
      before = NOWHERE
    },
    growing: () => part(last, clock),
    leaving: () => part(before, 1 - clock)
  }
}
