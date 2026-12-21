// The front end's share of the C runtime's random: the seed a fresh level code
// is made from, and the stream it leaves.
//
// `[exe]` `frontend/level-code.md` § A fresh code: the seed is `[0x51178C]`,
// which lies past `.data`'s raw bytes and so starts at 0; the frontend loop adds
// one to it on every pass of its frame (0x42749A..0x4274A1), and each fresh
// code `srand`s it and writes the first draw back as the next seed
// (0x41A650..0x41A664). The stream is the runtime's one global, `[0x4DB8DC]`,
// 1 in the image (`xdis.py dwords 4DB8DC`) until something `srand`s it
// (§ The random generator). So the code RANDOM makes depends on how many
// front-end frames have passed and on the codes made before it.
//
// The remake's front end rolls its own other chances (a side's random nation,
// main.ts) with `Math.random`, where the exe draws them from this stream too;
// what CUSTOM LEVEL OPTIONS draws from it (`customLevel.ts`) is the stream as
// the last fresh code left it.
//
// Pure: no clock is read here; the front end says when a frame has passed.

import { CrtRand } from './crtRand'
import { freshCode } from './levelCode'

export class FrontendRandom {
  /** `[0x51178C]`. */
  seed = 0
  /** `[0x4DB8DC]`'s stream. */
  stream = new CrtRand(1)

  /** `frames` passes of the frontend loop (0x42749A..0x4274A1). */
  tick(frames: number): void {
    this.seed = (this.seed + frames) | 0
  }

  /** 0x41A650: a fresh code from the seed, which moves on. */
  freshCode(): string {
    this.stream = new CrtRand(this.seed)
    const { code, nextSeed } = freshCode(this.stream)
    this.seed = nextSeed
    return code
  }
}
