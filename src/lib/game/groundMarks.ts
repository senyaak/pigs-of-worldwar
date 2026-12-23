// THE MARKS ON THE GROUND: squares of art that lie where they were laid, half
// see-through, and fade out by the battle clock.
//
// The exe has one object for them, 0x44B2B0, in one list headed at `[0x51BCE0]`,
// and three things lay one: a projectile's end its scorch (type 1), a moving vehicle the
// splodges of its tracks (type 2) and a hoof its print (type 3)
// (`effects/hoof-print.md` § The object). This file is what the three share —
// the list, the life and the fade; what each one looks like and when it is laid
// is its own module's: the scorch's lib/game/scorch.ts and the print's
// lib/game/hoofprint.ts. The splodge is not built.
//
// **There is no cap**: the count `[0x51BCE4]` is written where a mark is made
// and where one is taken off and read by nothing (0x44B38A, 0x44B3A0), so marks
// pile up until each one's own time is out.
//
// **The clock restarts with every turn, and a mark's time does not** — the
// exe's defect (docs/facts/exe-fixes.md). `Game::NextTurn` puts the battle clock
// back to 0 (0x48F4E5), and the life left is birth + life − clock (0x44B440). So
// a mark still up when the turn changes gains the whole of the turn's length. It
// dies only once some turn's clock gets to its birth plus its life, and every
// turn that changes sooner carries it on again: there is no upper limit.
//
// Pure. Game space, Y-down.

import { wholeHundredths } from './battleClock'
import type { LaidSquare } from './groundSquare'

/** A mark as it is laid: what the constructor is handed and its type's builder
 * fills. It is data and never changes. */
export interface GroundMark {
  /** The image, by its name in `EXPLTIMS.MAD` (lib/game/explTims.ts). */
  image: string
  /** Where its pieces lie, each corner carrying its share of the image. */
  laid: LaidSquare
  /** The ground at the square's centre, game space. */
  ground: number
  /** `[+0x20]`, hundredths of the battle clock. */
  life: number
  /** `[+0x2C]`, the most its alpha byte gets to. */
  top: number
}

/** A mark as it is drawn now. */
export interface GroundMarkShot extends GroundMark {
  /** Which mark it is, across frames. */
  id: number
  /** The alpha byte of every vertex, 1..`top` of 255 (0x44B440..0x44B468). */
  alpha: number
}

export interface GroundMarks {
  /** Lay one, born on the clock as it stands (0x44B2F2). */
  lay(mark: GroundMark): void
  /** Run the battle clock. First in the battle's step, as the driver moves it
   * before the world's (0x47FADC). */
  advance(seconds: number): void
  /** `Game::NextTurn` has begun: the clock is 0 again (0x48F4E5). */
  nextTurn(): void
  /** Take off every mark whose time is out, as the frame's draw walk does
   * (0x44E50E..0x44E544). Last in the step. */
  walk(): void
  /** Everything down, the oldest first. */
  all(): GroundMarkShot[]
}

export function createGroundMarks(): GroundMarks {
  let marks: { id: number; born: number; mark: GroundMark }[] = []
  let laid = 0
  /** Hundredths since the turn began. */
  let clock = 0

  const left = (one: { born: number; mark: GroundMark }): number =>
    one.born + one.mark.life - wholeHundredths(clock)

  return {
    lay: (mark) => void marks.push({ id: laid++, born: wholeHundredths(clock), mark }),
    advance(seconds) {
      clock += seconds * 100
    },
    nextTurn() {
      clock = 0
    },
    walk() {
      marks = marks.filter((one) => left(one) > 0)
    },
    all: () => marks.map((one) => ({ ...one.mark, id: one.id, alpha: Math.min(left(one), one.mark.top) }))
  }
}
