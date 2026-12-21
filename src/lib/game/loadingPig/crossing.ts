// THE LOAD SCREEN'S PIG, frame by frame: where the grunt stands, which way it
// faces, what it plays and what lies under it, for each frame the routine
// draws (`[exe]` pigmap/load-screen.md § The two branches, 0x47FCD0).
//
// The routine is a run of loops, one per phase, and every loop has the same
// order: draw the frame with the values it holds, THEN work out the next
// values from the milliseconds the phase has run, THEN add the time the frame
// took, THEN test whether the phase is over. So a frame always shows what the
// previous one worked out, and a phase's end is decided on values that are
// never drawn. `Crossing` keeps that order: `draw()` is the frame, `advance`
// the rest of the loop.
//
// Pure: no clock of its own. The caller hands in the milliseconds each frame
// took, which is the exe's own clock `0x4AE530` read once a loop.

/** Bearings, of a 4096 turn (pigmap/load-screen.md § The overlay call):
 * 0x800 shows the pig's back, 0 its face, 0x400 faces +x (screen right),
 * 0xC00 −x. */
export enum Bearing {
  Toward = 0,
  Right = 0x400,
  Away = 0x800,
  Left = 0xc00
}

/** The three clips it plays (`animations/notes.md`). */
export enum CrossingClip {
  Run = 0,
  Standing = 27,
  LookingAround = 31
}

/** Which branch: a picture comes in behind the pig (`bigmap`, `pigbkpc1`),
 * or the screen as it stood stays under it (the argument 0). */
export enum CrossingBranch {
  Picture = 'picture',
  Over = 'over'
}

/** What lies under the pig on a frame: the copy of the screen as it stood, or
 * the picture the branch brought. */
export enum Under {
  Copy = 'copy',
  Picture = 'picture'
}

/** One frame: the overlay's arguments (0x4808C0: x, y, z, bearing, clip,
 * phase), the model's alpha, the black veil over it all, and what is under. */
export interface CrossingDraw {
  x: number
  y: number
  z: number
  bearing: Bearing
  clip: CrossingClip
  /** 0..0xFFF of the clip (a phase over 0xFFF is drawn as the exe draws it). */
  phase: number
  /** The model's alpha, 0..255 (`[obj+0x35C]`). */
  alpha: number
  /** The black rectangle over the whole screen, alpha 0..255; 0 is none. */
  veil: number
  under: Under
}

/** `[0x4D1A7C]`..`[0x4D1A8C]`, the routine's five constants: 1, 6, 7, 2, 2. */
const ALPHA_PER_MS = 1
const RUN_PHASE_PER_MS = 6
const LOOK_PHASE_PER_MS = 7
const X_MS_PER_UNIT = 2
const Z_MS_PER_UNIT = 2

/** The last phase step of a clip; one past it ends the look-around. */
const PHASE_END = 0xfff
const FULL_ALPHA = 255

/** The pig's depths: close (0x70), far (0x3E8), and the first frame's −100,
 * behind the camera (0x47FEEA, 0x47FF4A, 0x480331). */
const CLOSE = 112
const FAR = 1000
const BEHIND = -100
/** Its height: −20 to start, one lower a frame down to −60 (0x47FF25,
 * 0x480051..0x480057). */
const START_Y = -20
const LOWEST_Y = -60
/** How far past the screen's side it starts or leaves: W + 200 (0x48017C,
 * 0x480253, 0x4803B3, 0x48047D). */
const BEYOND = 200
/** Under this depth the veil rises, alpha 367 − z (0x480652..0x480666). */
const VEIL_FROM = 367

type Phase =
  | 'appear'
  | 'walkAway'
  | 'lookAway'
  | 'leave'
  | 'arrive'
  | 'lookHere'
  | 'comeAtUs'
  | 'done'

export interface Crossing {
  /** The frame to draw now; null once the routine has returned. */
  draw(): CrossingDraw | null
  /** The rest of the loop: `ms` is what this frame took, `key` whether the
   * key latch `[0x520840]` is set. */
  advance(ms: number, key: boolean): void
  /** Which phase it stands in — the debug read. */
  phase(): Phase
}

/**
 * Start a crossing on a screen `width` wide. `odd` is `rand() % 2` — the side
 * it leaves by (the picture branch) or comes in from (the other).
 */
export function startCrossing(branch: CrossingBranch, width: number, odd: boolean): Crossing {
  let phase: Phase = branch === CrossingBranch.Picture ? 'appear' : 'arrive'
  // The routine's locals: the pig's place and phase, the phase's elapsed
  // milliseconds, the model's alpha and the veil.
  let x = 0
  let y = START_Y
  let z = branch === CrossingBranch.Picture ? BEHIND : FAR
  let clipPhase = 0
  let elapsed = 0
  // A new object's alpha (display-overlay.md, 0x480982); the first frame is
  // behind the camera, so it is never seen at it.
  let alpha = FULL_ALPHA
  let veil = 0
  let bearing = Bearing.Away
  const edge = width + BEYOND

  // The zero branch comes in from its side (0x480391..0x4803A7, 0x480479).
  if (branch === CrossingBranch.Over) {
    x = odd ? edge : -edge
    bearing = odd ? Bearing.Left : Bearing.Right
  }

  const frame = (clip: CrossingClip, under: Under): CrossingDraw => ({
    x,
    y,
    z,
    bearing,
    clip,
    phase: clipPhase,
    alpha,
    veil,
    under
  })

  /** Into a new phase: its clock and the clip's phase start again. */
  const enter = (next: Phase): void => {
    phase = next
    elapsed = 0
    if (next === 'lookAway' || next === 'leave' || next === 'lookHere') clipPhase = 0
    if (next === 'leave') {
      // 0x48015B..0x48018E: x from 0, facing the way it goes.
      x = 0
      bearing = odd ? Bearing.Right : Bearing.Left
    }
    if (next === 'comeAtUs') {
      // 0x4805F9..0x480603: the veil's own count from 0, facing the camera,
      // the look-around's last phase left as it was (it is drawn once).
      veil = 0
      bearing = Bearing.Toward
    }
  }

  return {
    phase: () => phase,
    draw() {
      switch (phase) {
        case 'appear':
          // 0x47FEF9..0x47FF2E: over the copy, standing (clip 27) at frame 0.
          return { ...frame(CrossingClip.Standing, Under.Copy), x: 0, y: START_Y, phase: 0 }
        case 'walkAway':
          return frame(CrossingClip.Run, Under.Picture)
        case 'lookAway':
          return frame(CrossingClip.LookingAround, Under.Picture)
        case 'leave':
          return frame(CrossingClip.Run, Under.Picture)
        case 'arrive':
          return frame(CrossingClip.Run, Under.Copy)
        case 'lookHere':
          return frame(CrossingClip.LookingAround, Under.Copy)
        case 'comeAtUs':
          // The veil is drawn only on a frame whose depth is under 367
          // (0x480652..0x4806B5); its alpha is worked out on that frame.
          veil = z < VEIL_FROM ? Math.min(FULL_ALPHA, VEIL_FROM - z) : 0
          return frame(CrossingClip.Run, Under.Copy)
        case 'done':
          return null
      }
    },
    advance(ms, key) {
      switch (phase) {
        case 'appear': {
          // 0x47FF46..0x47FFB6: the first frame's −100 becomes 112, the alpha
          // is the elapsed ms so far, capped; the loop ends at 255.
          if (z < 0) z = CLOSE
          const next = Math.min(FULL_ALPHA, elapsed * ALPHA_PER_MS)
          alpha = next
          elapsed += ms
          if (next >= FULL_ALPHA) {
            alpha = FULL_ALPHA
            y = START_Y
            enter(z >= FAR ? (key ? 'leave' : 'lookAway') : 'walkAway')
          }
          return
        }
        case 'walkAway':
          // 0x480029..0x480096: z = 112 + t/2, the run's phase t·6, y one
          // lower a frame to −60; over at z 1000.
          clipPhase = (elapsed * RUN_PHASE_PER_MS) & PHASE_END
          z = Math.trunc(elapsed / Z_MS_PER_UNIT) + CLOSE
          if (y > LOWEST_Y) y--
          elapsed += ms
          // 0x48009C..0x4800A9: a key already latched skips the look-around.
          if (z >= FAR) enter(key ? 'leave' : 'lookAway')
          return
        case 'lookAway': {
          // 0x4800FB..0x480155: phase t·7, over past 0xFFF or on a key.
          const next = elapsed * LOOK_PHASE_PER_MS
          clipPhase = next
          if (next > PHASE_END) {
            enter('leave')
            return
          }
          elapsed += ms
          if (key) enter('leave')
          return
        }
        case 'leave':
          // 0x4801DC..0x480244 (odd) and 0x4802B2..0x48031C (even): x = ±t/2,
          // off the screen at ±(W + 200).
          x = (odd ? 1 : -1) * Math.trunc(elapsed / X_MS_PER_UNIT)
          clipPhase = (elapsed * RUN_PHASE_PER_MS) & PHASE_END
          elapsed += ms
          if (odd ? x >= edge : x <= -edge) phase = 'done'
          return
        case 'arrive':
          // 0x48040C..0x48046E (odd) and 0x4804E5..0x480549 (even): from its
          // side, x = W − t/2 or t/2 − W, until it crosses 0.
          x = odd
            ? width - Math.trunc(elapsed / X_MS_PER_UNIT)
            : Math.trunc(elapsed / X_MS_PER_UNIT) - width
          clipPhase = (elapsed * RUN_PHASE_PER_MS) & PHASE_END
          elapsed += ms
          if (odd ? x <= 0 : x >= 0) enter('lookHere')
          return
        case 'lookHere': {
          // 0x4805A1..0x4805F4: phase t·7, over past 0xFFF; no key ends it.
          const next = elapsed * LOOK_PHASE_PER_MS
          clipPhase = next
          if (next > PHASE_END) {
            enter('comeAtUs')
            return
          }
          elapsed += ms
          return
        }
        case 'comeAtUs':
          // 0x4806CA..0x480734: z = 1000 − t/2, phase t·6; over at z 112 or
          // once a whole veil has been drawn (0x480603).
          z = FAR - Math.trunc(elapsed / Z_MS_PER_UNIT)
          clipPhase = (elapsed * RUN_PHASE_PER_MS) & PHASE_END
          elapsed += ms
          if (z <= CLOSE || veil >= FULL_ALPHA) phase = 'done'
          return
        case 'done':
          return
      }
    }
  }
}

/** The dim (0x4820E0) before the training ground's crossing and after a
 * battle: 20 frames of black over the copy, alpha 4, 8 … 80 (0x48213C..
 * 0x482198) — counted in frames, one per picture shown, which no clock paces
 * but the flip, one a display refresh (pigmap/load-screen.md § Where it is
 * called, scale/frontend-frame-rate.md § The picture holds the pace). */
export const DIM_FRAMES = 20
export const DIM_STEP = 4
export const dimAlpha = (frame: number): number => DIM_STEP * Math.min(DIM_FRAMES, Math.max(1, frame))
