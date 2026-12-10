// ONE FILM PLAYING — the player 0x43EE10's loop, pass by pass, as the
// pictures and the exits see it (`pigmap/films.md` § The player, § How a
// film is left).
//
// Every pass (0x43EF70..0x43EFF8):
//
// 1. a frame is decoded only when Bink says it is time (BinkWait, 0x43EF92):
//    the film runs on its own clock, the rate its header states — 25/1 for
//    every film the install ships;
// 2. when the frame just decoded is the LAST, the film is over and that frame
//    is never drawn (`[bink+0x14] == [bink+0x10]` returns 0, 0x43F130, and
//    0x43EFA9 jumps past the blit to the close);
// 3. otherwise the surface is drawn (0x43EFB1..0x43EFDD) — the frame just
//    decoded, or the last one again when it was too early;
// 4. then one of the player's bound controls held ends it (0x480870,
//    0x43EFE6), and so does a key press the window procedure counted, which
//    clears the playing flag the pass tests last (0x47EB98..0x47EB9E,
//    0x43EFF5).
//
// The remake decodes every frame that has come due since the last pass, so a
// slow pass does not let the sound run away from the pictures; what is drawn
// is the newest of them.

/** A film's clock: its frame count and its rate, numerator over denominator
 * (`lib/formats/bink.ts`, `BinkHeader`). */
export interface FilmClock {
  frames: number
  num: number
  den: number
}

/** Milliseconds since the film began. */
export type FilmMs = number
/** A frame of a film, from 0. */
export type FrameIndex = number

/** The frame whose time has come `ms` after the film began: frame 0 at once,
 * then one every `den / num` seconds. */
export const frameDue = (clock: FilmClock, ms: FilmMs): FrameIndex =>
  Math.floor((ms * clock.num) / (clock.den * 1000))

/** Whether the film is over `ms` after it began: its last frame has come due
 * (0x43F130). */
export const filmOver = (clock: FilmClock, ms: FilmMs): boolean =>
  frameDue(clock, ms) >= clock.frames - 1

/** What one pass did. */
export interface FilmPass {
  /** The frames to decode this pass, in order — every one that came due. */
  decode: FrameIndex[]
  /** The frame to draw, or null to leave the screen as it is. */
  draw: FrameIndex | null
  /** The film has ended: by itself, or left. */
  over: boolean
}

/** What can end a film early, read once a pass after the draw. */
export interface FilmExits {
  /** One of the player's sixteen bound keys, or a bound pad button, is held
   * (0x480870 → 0x45D700). */
  controlHeld: boolean
  /** The window procedure counted a key press since the last pass
   * (0x47EB54..0x47EB9E). */
  keyCounted: boolean
}

/** One film from its first pass to its last. */
export class FilmRun {
  /** How many frames have been decoded. */
  private decoded = 0
  private ended = false

  constructor(readonly clock: FilmClock) {}

  get over(): boolean {
    return this.ended
  }

  /** The pass at `ms` since the film began. */
  pass(ms: FilmMs, exits: FilmExits): FilmPass {
    if (this.ended) return { decode: [], draw: null, over: true }
    const due = Math.min(frameDue(this.clock, ms), this.clock.frames - 1)
    const decode: FrameIndex[] = []
    while (this.decoded <= due) decode.push(this.decoded++)
    if (filmOver(this.clock, ms)) {
      this.ended = true
      return { decode, draw: null, over: true }
    }
    const draw = decode.length > 0 ? decode[decode.length - 1] : null
    this.ended = exits.controlHeld || exits.keyCounted
    return { decode, draw, over: this.ended }
  }
}
