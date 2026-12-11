// A PICTURE HELD ON THE FILM SCREEN — the cold start's `bruno1`, put up by
// the briefing page in mode 4 and kept by the timed hold 0x45D540
// (`pigmap/films.md` § 1, step 3; `lib/game/timedHold.ts`).
//
// The page is the install's 640×480 `Bruno1.BMP`, blitted from
// (0,0)-(640,480) onto (0,0)-(640,480), one texel to a pixel (0x45CC18,
// 0x45CE24); its loadbar is drawn at no width, no level having loaded
// (0x45CD5C..0x45CD7F). The hold then draws nothing more and polls the same
// exits a film does each round, ending on them or on its time.

import { SCREEN } from '../barScreen'
import { holdOver } from '../../../../lib/game/timedHold'
import type { FilmMs } from '../../../../lib/game/filmRun'
import type { ExitPoll } from './exits'

/** Draw `picture` over the whole screen and hold it for at most `ms`;
 * resolves with how long it stood. */
export function holdPicture(
  canvas: HTMLCanvasElement,
  picture: ImageBitmap,
  ms: FilmMs,
  exits: ExitPoll
): Promise<FilmMs> {
  return new Promise((done) => {
    const context = canvas.getContext('2d')
    if (context) {
      context.imageSmoothingEnabled = false
      context.drawImage(picture, 0, 0, SCREEN.width, SCREEN.height)
    } else {
      console.warn('the film screen has no 2d context: the held picture is not drawn')
    }
    exits.arm()
    const began = performance.now()
    const round = (now: number): void => {
      const elapsed = now - began
      if (holdOver(ms, elapsed, exits.read())) {
        exits.disarm()
        done(elapsed)
        return
      }
      requestAnimationFrame(round)
    }
    requestAnimationFrame(round)
  })
}
