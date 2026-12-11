// THE COLD START ON THE SCREEN — InfoLogo, Sheff, `bruno1` held 3 s, FMV 01
// and FMV 02, once per launch before the frontend opens (`pigmap/films.md`
// § 1; the chain's rules are `lib/game/coldStart.ts`).
//
// Every step is on the film screen (`ui/film.ts`): the films through the
// player, the picture through its hold. ESC raises the skip-the-rest flag
// besides ending what is on the screen as a bound key: the window's look at
// the keyboard hears the key (`input/keyboard.ts`) and hands it to the
// controller as `skipRest`, the one way anything drives the game, which is
// also how a spec raises it (docs/testing.md). The flag is heard only while
// the chain plays, so no other screen ever sees the action.
//
// The chain is silent: no music and no speech is started in it (`pigmap/
// notes.md`); its films carry their own soundtracks.

import { controller } from '../input/controller'
import { onEscape } from '../input/keyboard'
import { loadLanguageSprites } from './sprites'
import type { FilmPlayer } from './film'
import { COLD_START, ColdPicture, ColdStepKind, coldStepName, nextColdStep } from '../../../lib/game/coldStart'
import type { ColdStepIndex } from '../../../lib/game/coldStart'
import type { Film } from '../../../lib/game/filmNames'
import type { FilmMs } from '../../../lib/game/filmRun'
import { reportFailure } from '../failures/report'

/** The folder of `Language/Tims` the picture is in (`language\tims\title\`,
 * 0x4CFB48). */
const PICTURE_FOLDER = 'Title'

export interface ColdStart {
  /** Play the chain; resolves when the frontend should open. */
  play(): Promise<void>
  /** The step on the screen, or null. */
  step(): Film | ColdPicture | null
  /** The steps that showed, in order: a film that opened, the picture. */
  shown(): (Film | ColdPicture)[]
  /** How long the picture stood, or −1 before it has. */
  held(): FilmMs
}

export function initColdStart(player: FilmPlayer, handlers: {
  /** The chain begins: the film screen goes up, black, before the first
   * film has opened. */
  onBegin: () => void
}): ColdStart {
  let current: Film | ColdPicture | null = null
  let showed: (Film | ColdPicture)[] = []
  let held: FilmMs = -1

  const picture = (name: ColdPicture): Promise<ImageBitmap | null> =>
    loadLanguageSprites(PICTURE_FOLDER, [name])
      .then((art) => art.get(name).image)
      .catch((error) => {
        reportFailure(`loading the picture ${name}`, error)
        return null
      })

  const film = (name: Film): Promise<boolean> =>
    new Promise((done) => player.play([name], () => done(player.shown().length > 0)))

  return {
    async play() {
      showed = []
      held = -1
      // Cleared before the first step (0x47DF25).
      let skip = false
      const unhookAction = controller.onAction((action) => {
        if (action === 'skipRest') skip = true
      })
      const unhookEscape = onEscape(() => controller.press('skipRest'))
      handlers.onBegin()
      // The pictures are read while the films before them play.
      const pictures = new Map<ColdPicture, Promise<ImageBitmap | null>>()
      for (const step of COLD_START) {
        if (step.kind === ColdStepKind.Picture) pictures.set(step.picture, picture(step.picture))
      }
      try {
        let at: ColdStepIndex | null = 0
        while (at !== null) {
          const step = COLD_START[at]
          current = coldStepName(step)
          if (step.kind === ColdStepKind.Film) {
            if (await film(step.film)) showed.push(step.film)
          } else {
            const image = await (pictures.get(step.picture) ?? Promise.resolve(null))
            if (image) {
              showed.push(step.picture)
              held = await player.hold(image, step.ms)
            }
          }
          at = nextColdStep(at, skip)
        }
      } finally {
        current = null
        unhookAction()
        unhookEscape()
      }
    },
    step: () => current,
    shown: () => [...showed],
    held: () => held
  }
}
