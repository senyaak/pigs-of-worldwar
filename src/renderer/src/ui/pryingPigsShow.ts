// THE PRYING PIGS SHOW ON THE SCREEN — FMV 01, FMV 02 (nothing), then FMV 03
// … FMV 09 while ESC has not asked to stop, in place of a mission
// (`pigmap/films.md` § 3, 0x4821C0; the rules are `lib/game/pryingPigs.ts`).
//
// Every film goes through the player (`ui/film.ts`) and is left the way every
// film is. ESC raises the skip-the-rest flag besides ending the film on the
// screen as a bound key: the window's look at the keyboard hears the key
// (`input/keyboard.ts`) and hands it to the controller as `skipRest`, which
// is also how a spec raises it (docs/testing.md), heard only while the show
// plays — as the cold start hears it (`ui/coldStart.ts`).

import { controller } from '../input/controller'
import { onEscape } from '../input/keyboard'
import type { FilmPlayer } from './film'
import { SHOW, afterShowFilm } from '../../../lib/game/pryingPigs'
import type { ShowIndex } from '../../../lib/game/pryingPigs'
import type { Film } from '../../../lib/game/filmNames'

export interface PryingPigsShow {
  /** Play the show; resolves when the frontend should open again. */
  play(): Promise<void>
  /** The films of the last show that opened, in order. */
  shown(): Film[]
}

export function initPryingPigsShow(player: FilmPlayer, handlers: {
  /** The show begins: the film screen goes up. */
  onBegin: () => void
}): PryingPigsShow {
  let showed: Film[] = []

  const film = (name: Film): Promise<boolean> =>
    new Promise((done) => player.play([name], () => done(player.shown().length > 0)))

  return {
    async play() {
      showed = []
      let skip = false
      const unhookAction = controller.onAction((action) => {
        if (action === 'skipRest') skip = true
      })
      const unhookEscape = onEscape(() => controller.press('skipRest'))
      handlers.onBegin()
      try {
        let at: ShowIndex | null = 0
        while (at !== null) {
          const name = SHOW[at]
          if (await film(name)) showed.push(name)
          const step = afterShowFilm(at, skip)
          skip = step.skip
          at = step.next
        }
      } finally {
        unhookAction()
        unhookEscape()
      }
    },
    shown: () => [...showed]
  }
}
