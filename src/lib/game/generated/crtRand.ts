// The C runtime's random generator, the one the level generator draws from.
//
// `[exe]` `frontend/level-code.md` § The random generator: `srand` 0x4AE3D0
// stores its argument at 0x4DB8DC (0x4AE3D4), and `rand` 0x4AE3E0 steps that
// one global as `s·214013 + 2531011` and answers bits 16..30 (0x4AE3E0..0x4AE409).
// A generated level is that sequence run from the level code's seed, so the
// remake runs the same sequence: the battle's own stream (lib/game/random.ts)
// is another generator and would give another level.
//
// Pure: a state in, numbers out. Never `Math.random`.

/** The runtime's one stream, as `srand` leaves it and `rand` steps it. */
export class CrtRand {
  /** The 32-bit state, `[0x4DB8DC]`. */
  state: number

  constructor(seed: number) {
    this.state = seed >>> 0
  }

  /** `rand`: the next number, 0..0x7FFF. */
  next(): number {
    this.state = (Math.imul(this.state, 214013) + 2531011) >>> 0
    return (this.state >>> 16) & 0x7fff
  }

  /** `rand() % n`, the form nearly every draw of the generator takes. */
  below(n: number): number {
    return this.next() % n
  }
}
